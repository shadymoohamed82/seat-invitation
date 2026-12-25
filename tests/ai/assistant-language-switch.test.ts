/**
 * Language-switch regression (V44/W2, verify2 step 6 — BLOCKING).
 *
 * A host on the dashboard flips EN→AR with the language button:
 * `pageName` is `dict.dashboard`, so it changes, the registration
 * effect re-runs, and its cleanup calls `setPanelContext(null)`.
 * The panel-context fetch effect used to depend on `[eventId]`
 * only, so it never re-ran — `panelContext` stayed null and the
 * shell (icon renders only when `panelContext?.visible`) lost the
 * icon until a reload or a navigation remounted the registration.
 *
 * WHAT THIS FILE PROVES (jsdom, mocked hostFetch — the in-file
 * jsdom install follows the door-camera.test.ts precedent; no
 * testing-library, no new dependency):
 * - T-LANG.1: re-rendering with a new pageName (the language
 *   switch) re-fetches panel context and the context returns
 *   visible — the icon comes back without a reload.
 * - T-LANG.2: re-rendering with the SAME pageName does not
 *   refetch (no spurious fetch on every render).
 * - T-LANG.3: unmount still clears panelContext (last call null)
 *   — the cleanup must keep clearing, which is why the fix is
 *   "fetch re-runs on pageName" and NOT "stop clearing in the
 *   cleanup": the shell gates the icon on `panelContext?.visible`
 *   alone, so without the cleanup the icon would survive onto
 *   guest / door / check-in pages after navigation.
 *
 * WHAT IT CANNOT PROVE: the pixel position of the icon after the
 * switch (mirrored corner, 390 px dark / 1280 px light) — that is
 * the browser check in the fix report.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import type { ComponentType } from "react";
import type { AiAssistantContextValue } from "@/lib/ai-panel-context";
import type { AiPanelContext } from "@/lib/ai-panel-types";

// Vitest/esbuild compiles JSX with the classic runtime
// (React.createElement) while Next uses the automatic one — the
// components intentionally import no React. Expose it globally for
// this render test only; production is unaffected.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({ hostFetch: hostFetchMock }));

// The feature's public index pulls the provider + panel, which
// import next/navigation — stubbed here exactly as
// loading-creative.test.ts does; the registration under test never
// calls the router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};

// Computed specifier (not a literal) so tsc does not demand bundled
// jsdom types — jsdom ships none and @types/jsdom is not installed.
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
const HAS_JSDOM = jsdomMod !== null;

/**
 * Trimmed mirror of vitest's own populateGlobal (door-camera
 * precedent): copy every jsdom window key Node does not already
 * define. Node's own globals (fetch, crypto, timers, URL, ...) are
 * KEPT — jsdom has no fetch and its timers must not replace the
 * worker's.
 */
function installJsdomGlobals(win: JsdomWindow) {
  const g = globalThis as unknown as Record<string, unknown>;
  const keys = new Set<string>();
  let obj: unknown = win;
  while (obj && obj !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(obj)) keys.add(key);
    obj = Object.getPrototypeOf(obj);
  }
  const overrides = new Map<string, unknown>();
  for (const key of keys) {
    if (key === "window" || key === "self" || key === "top" || key === "parent") {
      continue;
    }
    if (key in g) continue;
    Object.defineProperty(g, key, {
      configurable: true,
      enumerable: true,
      get() {
        if (overrides.has(key)) return overrides.get(key);
        const value: unknown = (win as unknown as Record<string, unknown>)[key];
        return typeof value === "function" && /^[a-z]/.test(key)
          ? (value as (...args: unknown[]) => unknown).bind(win)
          : value;
      },
      set(value: unknown) {
        overrides.set(key, value);
      },
    });
  }
  g.window = g;
  g.self = g;
  g.top = g;
  g.parent = g;
  try {
    Object.defineProperty(g.document as Document, "defaultView", {
      get: () => g,
      configurable: true,
    });
  } catch {
    // jsdom's defaultView already works — non-fatal either way.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let createRootFn: ((container: Element) => Root) | null = null;
let Registration: ComponentType<{
  pageKind: "dashboard";
  pageName: string;
  eventId?: string | null;
}> | null = null;
let AiAssistantContextObj: React.Context<AiAssistantContextValue | null> | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/events/evt-1", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  // Imported only AFTER the globals exist (and only when jsdom
  // exists at all): the component touches document/window on render.
  createRootFn = (await import("react-dom/client")).createRoot;
  Registration = (await import("@/features/ai-assistant"))
    .AiAssistantRegistration as ComponentType<{
    pageKind: "dashboard";
    pageName: string;
    eventId?: string | null;
  }>;
  AiAssistantContextObj = (await import("@/lib/ai-panel-context")).AiAssistantContext;
}

afterAll(() => {
  jsdomWindow?.close();
});

const VISIBLE_CONTEXT: AiPanelContext = {
  visible: true,
  scopeKind: "event",
  eventName: "Verify Dinner",
  // Real panel-context contract: visible always carries the
  // capabilities object; a visible answer without it is a
  // malformed 200 and the icon must stay hidden (fail closed).
  capabilities: { writing: true, query: true, create: true, producer: true, design: true },
};

describe.skipIf(!HAS_JSDOM)("assistant survives a language switch (V44/W2)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let currentContext: AiPanelContext | null = null;
  let contextCalls: Array<AiPanelContext | null> = [];

  function stubValue(): AiAssistantContextValue {
    return {
      // Live getter: the registration reads panelContext for the
      // movedTo divider; it must see what setPanelContext last set.
      get panelContext() {
        return currentContext;
      },
      setRegistration: vi.fn(),
      setPanelContext: vi.fn((c: AiPanelContext | null) => {
        currentContext = c;
        contextCalls.push(c);
      }),
      noteMovedTo: vi.fn(),
    } as unknown as AiAssistantContextValue;
  }

  function element(pageName: string) {
    return React.createElement(
      AiAssistantContextObj!.Provider,
      { value: stubValue() },
      React.createElement(Registration!, {
        pageKind: "dashboard",
        pageName,
        eventId: "evt-1",
      }),
    );
  }

  async function flush(): Promise<void> {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 0));
    });
  }

  async function renderRegistration(pageName: string): Promise<void> {
    await act(async () => {
      root!.render(element(pageName));
    });
    await flush();
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    currentContext = null;
    contextCalls = [];
    hostFetchMock.mockReset();
    hostFetchMock.mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...VISIBLE_CONTEXT }),
    }));
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
  });

  it("T-LANG.1 language switch re-fetches panel context and the icon context returns", async () => {
    await renderRegistration("Dashboard");
    expect(hostFetchMock).toHaveBeenCalledTimes(1);
    expect(String(hostFetchMock.mock.calls[0]?.[0] ?? "")).toContain("eventId=evt-1");
    expect(contextCalls.at(-1)).toEqual(VISIBLE_CONTEXT);

    // The language button: dict.dashboard changes EN→AR, so the
    // page re-renders the registration with a new pageName. The
    // registration cleanup nulls the context first (that is the
    // bug's first half); the fetch must re-run and restore it.
    await renderRegistration("لوحة التحكم");
    expect(hostFetchMock).toHaveBeenCalledTimes(2);
    expect(contextCalls).toContain(null);
    expect(contextCalls.at(-1)).toEqual(VISIBLE_CONTEXT);
    expect(currentContext?.visible).toBe(true);
  });

  it("T-LANG.2 same pageName re-render does not refetch", async () => {
    await renderRegistration("Dashboard");
    expect(hostFetchMock).toHaveBeenCalledTimes(1);
    await renderRegistration("Dashboard");
    expect(hostFetchMock).toHaveBeenCalledTimes(1);
    expect(contextCalls.at(-1)).toEqual(VISIBLE_CONTEXT);
  });

  it("T-LANG.3 unmount still clears panelContext (the icon must hide on guest/door pages)", async () => {
    await renderRegistration("Dashboard");
    expect(contextCalls.at(-1)).toEqual(VISIBLE_CONTEXT);
    await act(async () => {
      root!.unmount();
    });
    root = null;
    await flush();
    expect(contextCalls.at(-1)).toBeNull();
  });
});
