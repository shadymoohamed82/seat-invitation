/**
 * PreparedRoom children siblings (Lane C).
 *
 * Verified defects in tree:
 *  - Four duplicate GET /api/auth/me on one room mount: the
 *    Watching AgentSurface, its ProposePanel, the Done
 *    AgentSurface and its AnalyticsLoader each fetched the same
 *    own-events list. The room (parent) owns the one load and
 *    passes it down.
 *  - Occasion selection diverged between regions: the Watching
 *    request form, the rename panel, the Done checks (no visible
 *    selector, silently the first occasion) and analytics each
 *    held their own eventId, so a suggestion could be prepared
 *    for one occasion while checks/counts read another. One
 *    selection owner in the parent; every selector shows and
 *    moves the same occasion, checks/analytics follow it.
 *    The Watching instance also fetched checks it never renders.
 *  - ApprovalsPanel cleared the waiting list on any refresh
 *    failure (setApprovals([])) with only "Reload…" advice and
 *    no in-place retry: known requests vanished and failure
 *    read as nothing waiting. Stale honesty: keep the list,
 *    name the failure, retry in place (existing dict keys).
 *
 * jsdom pattern as tests/prepared-room-retry-stale.test.ts.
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
  url: "http://localhost:3107/prepared",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const PreparedRoom = (await import("@/app/prepared/PreparedRoom")).default;
const ApprovalsPanel = (await import(
  "@/app/agent/approvals/ApprovalsPanel")).default;
const { LanguageProvider } = await import("@/components/LanguageProvider");

const en = getDict("en");
type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const okJson = (body: unknown): Resp => ({
  ok: true, status: 200, json: async () => body,
});
const failStatus = (status: number): Resp => ({
  ok: false, status, json: async () => ({}),
});

const EVENTS = {
  events: [
    { id: "ev-a", name: "Alpha Wedding" },
    { id: "ev-b", name: "Beta Dinner" },
  ],
};
const CHECKS = {
  checks: {
    quality: { issues: [], summary: {} },
    readiness: { verdict: "ready", daysUntilEvent: 10, summary: {} },
  },
};
const APPROVAL = {
  taskId: "t1", toolName: "events.rename", expiresAt: null,
  expired: false, bindingHash: "h1",
  summary: {
    kind: "events.rename", eventId: "ev-a",
    eventName: "Alpha Wedding", newName: "Alpha Celebration",
  },
};

/** URL router; every call recorded. Overrides replace a route. */
function stubFetch(overrides: {
  auth?: () => Promise<Resp>;
  approvals?: () => Promise<Resp>;
} = {}) {
  const calls: string[] = [];
  const fetchFn = vi.fn(async (url: unknown) => {
    const path = String(url);
    calls.push(path);
    if (path === "/api/auth/me") {
      return overrides.auth ? overrides.auth() : okJson(EVENTS);
    }
    if (path === "/api/agent/approvals") {
      return overrides.approvals
        ? overrides.approvals() : okJson({ approvals: [] });
    }
    if (path.startsWith("/api/agent/checks/")) return okJson(CHECKS);
    if (path.startsWith("/api/agent/analytics/")) return failStatus(500);
    throw new Error(`unexpected fetch ${path}`);
  });
  vi.stubGlobal("fetch", fetchFn);
  return { calls };
}
afterEach(() => { vi.unstubAllGlobals(); });

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
}
function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const paint = (n: React.ReactNode) => act(() => {
    root.render(React.createElement(
      LanguageProvider,
      { initialLang: "en", initialDict: en },
      n,
    ));
  });
  paint(node);
  return {
    container, rerender: paint,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}
const room = () => React.createElement(PreparedRoom, {
  dict: en, lang: "en" as const, agentOn: true, automationOn: false,
});
const buttonByText = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text);
const select = (c: HTMLElement, id: string) =>
  c.querySelector<HTMLSelectElement>(`#${id}`)!;
function setSelectValue(el: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    (dom.window as unknown as {
      HTMLSelectElement: typeof HTMLSelectElement;
    }).HTMLSelectElement.prototype, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new (dom.window as unknown as {
    Event: typeof Event;
  }).Event("change", { bubbles: true }));
}

describe("one own-events load for the whole room", () => {
  it("mount fetches /api/auth/me once and checks once, not per region", async () => {
    const { calls } = stubFetch();
    const view = render(room());
    try {
      await flush();
      expect(calls.filter((p) => p === "/api/auth/me")).toHaveLength(1);
      // Watching renders no checks; only Done reads them.
      expect(calls.filter((p) => p.startsWith("/api/agent/checks/")))
        .toEqual(["/api/agent/checks/ev-a"]);
      expect(select(view.container, "agent-request-event").value)
        .toBe("ev-a");
    } finally { view.cleanup(); }
  });

  it("auth load failure: one honest notice + in-place retry, never 'no events'", async () => {
    let authDown = true;
    const { calls } = stubFetch({
      auth: async () => authDown ? failStatus(500) : okJson(EVENTS),
    });
    const view = render(room());
    try {
      await flush();
      expect(calls.filter((p) => p === "/api/auth/me")).toHaveLength(1);
      expect(view.container.textContent).toContain(en.loadFailedTitle);
      expect(view.container.textContent)
        .not.toContain(en.agentProposeNoEvents);
      const retries = [...view.container.querySelectorAll("button")]
        .filter((b) => b.textContent?.trim() === en.tryAgain);
      expect(retries).toHaveLength(1);
      authDown = false;
      await act(async () => retries[0].click());
      await flush();
      expect(calls.filter((p) => p === "/api/auth/me")).toHaveLength(2);
      // The auth notice is gone. Exactly one load-failure notice
      // remains: analytics (stubbed 500 above), which since
      // Design44 names its failure with its own in-place retry
      // instead of a dead-end error line.
      expect(view.container.textContent!.split(en.loadFailedTitle))
        .toHaveLength(2);
      expect([...view.container.querySelectorAll("button")]
        .filter((b) => b.textContent?.trim() === en.tryAgain))
        .toHaveLength(1);
      expect(select(view.container, "agent-request-event").value)
        .toBe("ev-a");
    } finally { view.cleanup(); }
  });
});

describe("one occasion selection across regions", () => {
  it("moving any selector moves request, rename, checks and analytics together", async () => {
    const { calls } = stubFetch();
    const view = render(room());
    try {
      await flush();
      await act(async () => setSelectValue(
        select(view.container, "agent-request-event"), "ev-b"));
      await flush();
      expect(select(view.container, "agent-propose-event").value)
        .toBe("ev-b");
      expect(select(view.container, "agent-analytics-event").value)
        .toBe("ev-b");
      expect(calls.filter((p) => p.startsWith("/api/agent/checks/")).at(-1))
        .toBe("/api/agent/checks/ev-b");
      expect(calls.filter((p) => p.startsWith("/api/agent/analytics/")).at(-1))
        .toBe("/api/agent/analytics/ev-b");

      // And back from the Done region: Watching follows.
      await act(async () => setSelectValue(
        select(view.container, "agent-analytics-event"), "ev-a"));
      await flush();
      expect(select(view.container, "agent-request-event").value)
        .toBe("ev-a");
      expect(select(view.container, "agent-propose-event").value)
        .toBe("ev-a");
      expect(calls.filter((p) => p.startsWith("/api/agent/checks/")).at(-1))
        .toBe("/api/agent/checks/ev-a");
    } finally { view.cleanup(); }
  });
});

describe("approvals refresh failure keeps the known list", () => {
  const panel = (refreshKey: number) => React.createElement(
    ApprovalsPanel, { dict: en, lang: "en" as const, refreshKey });

  it("refresh fails: card stays, failure named, retry in place recovers", async () => {
    const queue: Array<() => Promise<Resp>> = [
      async () => okJson({ approvals: [APPROVAL] }),
      async () => failStatus(500),
      async () => okJson({ approvals: [APPROVAL] }),
    ];
    stubFetch({ approvals: () => queue.shift()!() });
    const view = render(panel(0));
    try {
      await flush();
      expect(view.container.textContent).toContain("Alpha Celebration");
      // Parent signals a new proposal: the panel refreshes and fails.
      view.rerender(panel(1));
      await flush();
      // Known request retained, never cleared into "nothing waiting".
      expect(view.container.textContent).toContain("Alpha Celebration");
      expect(view.container.textContent)
        .not.toContain(en.agentApprovalsEmpty);
      expect(view.container.textContent).toContain(en.loadFailedWhy);
      const retry = buttonByText(view.container, en.tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(view.container.textContent).toContain("Alpha Celebration");
      expect(view.container.textContent).not.toContain(en.loadFailedWhy);
      expect(buttonByText(view.container, en.tryAgain)).toBeUndefined();
    } finally { view.cleanup(); }
  });

  it("first load fails: load-failed notice + retry, no empty claim", async () => {
    const queue: Array<() => Promise<Resp>> = [
      async () => { throw new Error("network down"); },
      async () => okJson({ approvals: [] }),
    ];
    stubFetch({ approvals: () => queue.shift()!() });
    const view = render(panel(0));
    try {
      await flush();
      expect(view.container.textContent).toContain(en.loadFailedTitle);
      expect(view.container.textContent)
        .not.toContain(en.agentApprovalsEmpty);
      expect(view.container.textContent).not.toContain(en.loading);
      const retry = buttonByText(view.container, en.tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(view.container.textContent).toContain(en.agentApprovalsEmpty);
      expect(view.container.textContent).not.toContain(en.loadFailedTitle);
    } finally { view.cleanup(); }
  });
});
