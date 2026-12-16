/**
 * Template picker 401 (final verification, 2026-12-06; Step 5
 * contract update, 2026-12-09).
 *
 * THE ORIGINAL BUG: /events/new mounts TemplatePicker, which
 * fetched bare GET /api/templates on mount. For an anonymous
 * visitor that can only 401 — and the failed request logs a
 * browser console error, which the screens harness counts as a
 * failure (4 failures: EN+AR x 390+1280, light+dark). The API's
 * 401 is deliberate; the defect was the pointless fetch.
 *
 * THE ORIGINAL FIX (TemplatePicker + NewEventForm + events/new
 * page): the page resolves the session server-side (the session
 * cookie is httpOnly, so the client cannot read it) and passes
 * `signedIn` down; when false the picker skips the list fetch
 * entirely and shows the sign-in line.
 *
 * STEP 5 (integration round, D3) REVERSES the anonymous half of
 * that fix ON PURPOSE: the list fetch now carries the public
 * starter templates (`GET /api/templates?builtins=1`), which
 * answers 200 with an empty private list instead of a 401 — so
 * the fetch is no longer pointless for anonymous visitors, it is
 * how the gallery loads. The 401 itself is unchanged for the
 * private list without the flag.
 *
 * WHAT THIS FILE PROVES (jsdom, mocked fetch):
 * - signedIn={false}: the list fetch fires once, to
 *   `/api/templates?builtins=1`; with no starters it shows the
 *   sign-in line (the old "never fetches" assertion is retired
 *   with the Step 5 contract — see above).
 * - signedIn={false} with starters: the gallery renders ("Starter
 *   templates" + the starter names) above the sign-in line.
 * - signedIn={true}: the list fetch fires once; an empty owned
 *   list renders "No templates yet."
 * - signedIn={true} with starters: starters render above the
 *   owned section.
 * - no prop (unknown) + a 401 response: the old fallback still works
 *   (fetch fired, sign-in line shown).
 * - signedIn={false} + ?template=<id>&fromEvent=<event>: the list
 *   fetch AND the pre-select fetch both fire, and onSelect receives
 *   the snapshot — the secret-link host flow survives the guard.
 *
 * ENVIRONMENT: the repo has no DOM test setup (node env, no
 * testing-library), so this file installs jsdom itself, in-file:
 * the same pattern as tests/checkin-camera.test.ts. jsdom is
 * installed `--no-save` on this machine only (NOT a declared
 * devDependency), so on a fresh `npm ci` (CI included) the import
 * resolves to null and every test in this file SKIPS instead of
 * failing the suite.
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import React, { act, type ComponentType } from "react";
import type { Root } from "react-dom/client";

// S-16: this file renders TemplatePicker bare (no <LanguageProvider>);
// useLang falls back to the REGISTERED English dict, and this
// side-effect import is what registers it (the server module
// registers both languages at import). Test-only: production renders
// always go through the provider in layout.tsx.
import "@/lib/i18n";
import type { TemplateSnapshot } from "@/features/templates";

// Vitest/esbuild compiles JSX with the classic runtime
// (React.createElement) while Next uses the automatic one — the
// components intentionally import no React. Expose it globally for
// this render test only; production is unaffected.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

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
 * Trimmed mirror of vitest's own populateGlobal: copy every jsdom
 * window key Node does not already define (document, HTMLElement,
 * localStorage, ...). Node's own globals (fetch, crypto, timers,
 * URL, ...) are KEPT — jsdom has no fetch and its timers must not
 * replace the worker's. navigator is replaced explicitly below:
 * Node 24 has one, but the component reads jsdom's.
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
    Object.defineProperty(g, "navigator", {
      value: win.navigator,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  } catch {
    // Keep Node's navigator — non-fatal either way.
  }
  // React reads document.defaultView; point it at the global like
  // vitest's own jsdom environment does.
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
let TemplatePicker: ComponentType<{
  onSelect: (snapshot: TemplateSnapshot, id: string) => void;
  selectedId: string | null;
  onClear: () => void;
  signedIn?: boolean;
}> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    {
      url: "http://localhost:3000/events/new",
      pretendToBeVisual: true,
    },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  // Imported only AFTER the globals exist (and only when jsdom
  // exists at all): the component touches document/window on render.
  createRootFn = (await import("react-dom/client")).createRoot;
  TemplatePicker = (await import("@/components/TemplatePicker")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("TemplatePicker anonymous 401 guard", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: Mock<(url: string | URL) => Promise<Response>>;
  let onSelect: Mock<(snapshot: TemplateSnapshot, id: string) => void>;

  // The picker passes the snapshot straight through to onSelect, so
  // the stub payload's shape does not matter — only its identity.
  const SNAPSHOT = { hall: { kind: "stub" } } as unknown as TemplateSnapshot;

  // One starter summary, as GET /api/templates?builtins=1 returns
  // it. The picker renders the localized name + description from
  // the dictionary for a builtin id, so the summary's own name is
  // only the fallback.
  const STARTER = {
    id: "builtin-annual-dinner",
    name: "Annual dinner for 120",
    sourceEventId: null,
    createdAt: "",
    updatedAt: "",
    venueName: "The Grand Hall",
    venueId: "grand-hall",
    tables: 10,
    seats: 120,
    meals: ["Meat dish", "Vegetarian dish"],
    linkMode: "private",
    pickMode: "instant",
    seatCap: null,
    doorMode: "qr",
    rulesCarried: 0,
    rulesNotCarried: 0,
    builtinKey: "annual-dinner",
  };

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/events/new");
    onSelect = vi.fn();
    fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === "/api/templates?builtins=1") {
        return jsonResponse({ templates: [], builtins: [] });
      }
      if (u.startsWith("/api/templates/t1")) {
        return jsonResponse({ template: { snapshot: SNAPSHOT } });
      }
      return jsonResponse({}, false, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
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
    window.history.replaceState(null, "", "/events/new");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // The fetch resolves on microtasks, so draining the microtask
  // queue inside act() is enough to settle every render — no real
  // sleeps needed.
  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderPicker(props: {
    signedIn?: boolean;
  }): Promise<HTMLDivElement> {
    const Picker = TemplatePicker;
    const createRoot = createRootFn;
    if (!Picker || !createRoot) throw new Error("picker test ran without jsdom");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      // No JSX in a .ts file (esbuild parses .ts as TS only) — the
      // repo's other render pins use createElement the same way.
      root!.render(
        React.createElement(Picker, {
          onSelect,
          selectedId: null,
          onClear: () => {},
          ...props,
        }),
      );
    });
    await flushMicrotasks();
    return container;
  }

  it("signedIn={false}: fires the starters list fetch once, shows the sign-in line", async () => {
    const el = await renderPicker({ signedIn: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/templates?builtins=1");
    expect(el.textContent).toContain("Sign in to use your templates.");
    expect(el.textContent).not.toContain("Ready-made templates");
  });

  it("signedIn={false} with starters: the gallery renders above the sign-in line", async () => {
    fetchMock.mockImplementation(async (url: string | URL) => {
      const u = String(url);
      if (u === "/api/templates?builtins=1") {
        return jsonResponse({ templates: [], builtins: [STARTER] });
      }
      return jsonResponse({}, false, 404);
    });
    const el = await renderPicker({ signedIn: false });
    expect(el.textContent).toContain("Ready-made templates");
    expect(el.textContent).toContain("Annual dinner for 120");
    expect(el.textContent).toContain("The Grand Hall");
    expect(el.textContent).toContain("Sign in to use your templates.");
    expect(el.textContent).not.toContain("My templates");
    expect(
      (el.textContent ?? "").indexOf("Ready-made templates") <
        (el.textContent ?? "").indexOf("Sign in to use your templates."),
    ).toBe(true);
  });

  it("signedIn={true}: fires the list fetch once, shows the empty list", async () => {
    const el = await renderPicker({ signedIn: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/templates?builtins=1");
    expect(el.textContent).toContain("No templates yet.");
  });

  it("signedIn={true} with starters: starters render above the owned section", async () => {
    fetchMock.mockImplementation(async (url: string | URL) => {
      const u = String(url);
      if (u === "/api/templates?builtins=1") {
        return jsonResponse({ templates: [], builtins: [STARTER] });
      }
      return jsonResponse({}, false, 404);
    });
    const el = await renderPicker({ signedIn: true });
    expect(el.textContent).toContain("Ready-made templates");
    expect(el.textContent).toContain("Annual dinner for 120");
    expect(el.textContent).toContain("My templates");
    expect(el.textContent).toContain("No templates yet.");
    expect(
      (el.textContent ?? "").indexOf("Ready-made templates") <
        (el.textContent ?? "").indexOf("My templates"),
    ).toBe(true);
  });

  it("no prop + 401: the old fallback still works", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}, false, 401));
    const el = await renderPicker({});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/templates?builtins=1");
    expect(el.textContent).toContain("Sign in to use your templates.");
  });

  it("signedIn={false} + ?template= pre-select: list AND pre-select both fire, snapshot still loads", async () => {
    window.history.replaceState(null, "", "/events/new?template=t1&fromEvent=e1");
    const el = await renderPicker({ signedIn: false });
    // Two fetches now: the starters list, then the single-template
    // pre-select — the secret-link host flow survives the guard.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain(
      "/api/templates?builtins=1",
    );
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain(
      "/api/templates/t1?eventId=e1",
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(SNAPSHOT, "t1");
    expect(el.textContent).toContain("Sign in to use your templates.");
  });
});
