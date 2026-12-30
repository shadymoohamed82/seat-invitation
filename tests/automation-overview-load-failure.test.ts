/**
 * Automation overview load / reload honesty (secret-loss sibling of
 * tests/webhook-section-silent-failure.test.ts).
 *
 * Defects pinned here, in useAutomationOverview + IntegrationsClient:
 *  - initial load() had no try/catch: a network rejection never set
 *    `error`, so Integrations showed "Loading…" forever, no retry;
 *  - act(): the POST could succeed (a shown-once webhook secret
 *    issued server-side) and the follow-up reload reject — the catch
 *    returned null, the secret never reached the screen, and the
 *    alert said "Reload and try again" (automationError), the one
 *    action guaranteed to lose it for good;
 *  - a refresh failure must keep the known data and say so
 *    non-destructively (stale notice + in-place retry), never
 *    blank the surface or advise a page reload beside a secret;
 *  - act() had no in-flight guard: a double submit posted twice.
 *
 * Contract kept: act() resolving null means the parent already
 * alerted (WebhookSection adds no second alert); a POST failure
 * keeps the known data. jsdom render pattern as the webhook test.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

import { getDict } from "@/lib/i18n";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (html?: string, options?: Record<string, unknown>) => { window: JsdomWindow };
};
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
if (!jsdomMod) throw new Error("jsdom is required for this test file");
const dom = new jsdomMod.JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3107/settings/integrations",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const IntegrationsClient = (
  await import("@/app/settings/integrations/IntegrationsClient")
).default;
const { LanguageProvider } = await import("@/components/LanguageProvider");
const { useAutomationOverview } = await import(
  "@/app/automation/automation-overview"
);

const SECRET = "test-secret-value";
const ENDPOINT_URL = "https://example.com/hook";
const overview = () => ({
  enabled: true, rules: [], runs: [], inbox: [],
  webhooks: {
    configured: true,
    endpoints: [{
      id: "e1", url: ENDPOINT_URL, enabled: true,
      secretVersion: 1, createdAt: "2026-12-23T00:00:00.000Z",
    }],
    deliveries: [], deadLetters: 0,
  },
  counts: {
    enabledRules: 0, waitingApproval: 0, openInbox: 0, deadLetters: 0,
  },
});

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const okJson = (body: unknown): Resp => ({
  ok: true, status: 200, json: async () => body,
});
const failStatus = (status: number): Resp => ({
  ok: false, status, json: async () => ({}),
});
type Handler = () => Promise<Resp>;

/** Stub fetch with a handler queue; records methods in call order. */
function stubFetch(handlers: Handler[]) {
  const calls: string[] = [];
  const queue = [...handlers];
  const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
    calls.push(init?.method ?? "GET");
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra fetch");
    return next();
  });
  vi.stubGlobal("fetch", fetchFn);
  return { calls, fetchFn };
}
afterEach(() => { vi.unstubAllGlobals(); });

async function flush() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
}
function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => { root.render(node); });
  return {
    container,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}
function renderClient(lang: "en" | "ar" = "en") {
  return render(React.createElement(
    LanguageProvider,
    { initialLang: lang, initialDict: getDict(lang) },
    React.createElement(IntegrationsClient, { dict: getDict(lang), lang }),
  ));
}
const buttonByText = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );

/** Hook probe: captures the live hook value for act()-level pins. */
type Hook = ReturnType<typeof useAutomationOverview>;
function renderProbe() {
  const box: { current: Hook | null } = { current: null };
  function Probe() {
    box.current = useAutomationOverview();
    return null;
  }
  const view = render(React.createElement(Probe));
  return { box, ...view };
}

describe("initial load failure is honest and retryable", () => {
  it("network rejection: load-failed notice + Try again, never stuck loading; retry lands the data (EN)", async () => {
    stubFetch([
      async () => { throw new Error("network down"); },
      async () => okJson(overview()),
    ]);
    const { container, cleanup } = renderClient("en");
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).not.toContain(getDict("en").loading);
      const retry = buttonByText(container, getDict("en").tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(container.textContent).toContain(ENDPOINT_URL);
      expect(container.textContent)
        .not.toContain(getDict("en").loadFailedTitle);
    } finally { cleanup(); }
  });

  it("non-ok response: same retry affordance, retry succeeds", async () => {
    stubFetch([
      async () => failStatus(500),
      async () => okJson(overview()),
    ]);
    const { container, cleanup } = renderClient("en");
    try {
      await flush();
      const retry = buttonByText(container, getDict("en").tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(container.textContent).toContain(ENDPOINT_URL);
    } finally { cleanup(); }
  });

  it("network rejection speaks Arabic in AR, with its own retry", async () => {
    stubFetch([async () => { throw new Error("network down"); }]);
    const { container, cleanup } = renderClient("ar");
    try {
      await flush();
      expect(container.textContent).toContain(getDict("ar").loadFailedTitle);
      expect(buttonByText(container, getDict("ar").tryAgain)).toBeTruthy();
      expect(container.textContent).not.toContain(getDict("ar").loading);
    } finally { cleanup(); }
  });
});

describe("POST success + reload failure never loses the secret", () => {
  it("rotate: secret stays on screen, data kept, stale notice with in-place retry, no reload advice", async () => {
    const { calls } = stubFetch([
      async () => okJson(overview()),               // initial load
      async () => okJson({ secret: SECRET }),        // rotate POST
      async () => { throw new Error("network down"); }, // reload
      async () => okJson(overview()),               // retry load
    ]);
    const { container, cleanup } = renderClient("en");
    try {
      await flush();
      expect(container.textContent).toContain(ENDPOINT_URL);
      const rotate = buttonByText(
        container, getDict("en").automationWebhookRotate,
      );
      await act(async () => rotate!.click());
      await flush();
      // The shown-once secret reached the screen despite the reload
      // failure, the known endpoint list is still there, and the
      // failure is named without ever advising a page reload.
      expect(container.textContent).toContain(SECRET);
      expect(container.textContent).toContain(ENDPOINT_URL);
      // Detail30 (Lane E S2-6): action failures speak the
      // what/why/next triple, never the generic dict.error.
      expect(container.textContent).toContain(getDict("en").errorTitle);
      expect(container.textContent).toContain(getDict("en").loadFailedWhy);
      expect(container.textContent).toContain(getDict("en").tryAgain);
      expect(container.textContent).not.toContain(getDict("en").error);
      expect(container.textContent)
        .not.toContain(getDict("en").automationError);
      // Busy cleared: the rotate action is usable again.
      expect(buttonByText(
        container, getDict("en").automationWebhookRotate,
      )!.disabled).toBe(false);
      // In-place retry refreshes the list and the secret survives it.
      const retry = buttonByText(container, getDict("en").tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(calls).toEqual(["GET", "POST", "GET", "GET"]);
      expect(container.textContent).toContain(SECRET);
      expect(container.textContent).toContain(ENDPOINT_URL);
      expect(container.textContent).not.toContain(getDict("en").error);
    } finally { cleanup(); }
  });

  it("act() resolves the POST payload (not null), error stays false, stale is set, busy cleared", async () => {
    stubFetch([
      async () => okJson(overview()),
      async () => okJson({ secret: SECRET }),
      async () => { throw new Error("network down"); },
    ]);
    const { box, cleanup } = renderProbe();
    try {
      await flush();
      expect(box.current!.data).toBeTruthy();
      let result: unknown;
      await act(async () => {
        result = await box.current!.act("rotate", { action: "rotate" });
      });
      await flush();
      expect(result).toEqual({ secret: SECRET });
      expect(box.current!.error).toBe(false);
      expect(box.current!.stale).toBe(true);
      expect(box.current!.busy).toBeNull();
      // Known data is kept, not blanked by the failed refresh.
      expect(box.current!.data?.webhooks.endpoints[0]?.url)
        .toBe(ENDPOINT_URL);
    } finally { cleanup(); }
  });
});

describe("act() guards", () => {
  it("double submit while in flight posts once; the second call resolves null", async () => {
    let releasePost: (r: Resp) => void = () => {};
    const { calls } = stubFetch([
      async () => okJson(overview()),
      () => new Promise<Resp>((resolve) => { releasePost = resolve; }),
      async () => okJson(overview()),
    ]);
    const { box, cleanup } = renderProbe();
    try {
      await flush();
      let first: Promise<unknown>;
      let second: Promise<unknown>;
      act(() => {
        first = box.current!.act("rotate", { action: "rotate" });
        second = box.current!.act("rotate", { action: "rotate" });
      });
      await flush();
      expect(calls.filter((m) => m === "POST")).toHaveLength(1);
      await act(async () => {
        releasePost(okJson({ secret: SECRET }));
        await first!;
      });
      await flush();
      await expect(second!).resolves.toBeNull();
      await expect(first!).resolves.toEqual({ secret: SECRET });
      expect(box.current!.busy).toBeNull();
    } finally { cleanup(); }
  });

  it("POST failure keeps the contract: resolves null, error set, known data kept, busy cleared", async () => {
    stubFetch([
      async () => okJson(overview()),
      async () => failStatus(500),
    ]);
    const { box, cleanup } = renderProbe();
    try {
      await flush();
      let result: unknown = "unset";
      await act(async () => {
        result = await box.current!.act("rotate", { action: "rotate" });
      });
      await flush();
      expect(result).toBeNull();
      expect(box.current!.error).toBe(true);
      expect(box.current!.busy).toBeNull();
      expect(box.current!.data?.webhooks.endpoints[0]?.url)
        .toBe(ENDPOINT_URL);
    } finally { cleanup(); }
  });
});
