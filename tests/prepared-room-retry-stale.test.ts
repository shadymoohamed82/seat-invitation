/**
 * PreparedRoom load / retry / stale honesty (lane A).
 *
 * useAutomationOverview already distinguishes `error` (nothing
 * trustworthy / action failed) from `stale` (refresh failed, known
 * data kept) and exposes `retry`/`loading`; IntegrationsClient
 * renders that contract. PreparedRoom was left behind: it read
 * only data/busy/act/error/notice, so
 *  - a first load that failed showed dict.automationError
 *    ("Reload and try again") with no in-place retry — a dead end
 *    beside three empty zones that read as "nothing waiting";
 *  - a refresh that failed after a successful action set `stale`,
 *    which the room never rendered — old lists (and the
 *    "nothing prepared yet" empty claim) presented as fresh, with
 *    no way to re-check in place.
 *
 * Pins: first-load failure is the load-failed notice + Try again
 * re-running the same load (EN + AR, existing dict keys only);
 * stale keeps the known data, names the failure and offers the
 * same in-place retry; an action failure keeps the data and uses
 * dict.error, never the reload advice. jsdom pattern as
 * tests/automation-overview-load-failure.test.ts.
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
const { LanguageProvider } = await import("@/components/LanguageProvider");

const overview = () => ({
  enabled: true, rules: [], runs: [], inbox: [],
  webhooks: { configured: false, endpoints: [], deliveries: [], deadLetters: 0 },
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
function renderRoom(lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(React.createElement(
      LanguageProvider,
      { initialLang: lang, initialDict: getDict(lang) },
      React.createElement(PreparedRoom, {
        dict: getDict(lang), lang, agentOn: false, automationOn: true,
      }),
    ));
  });
  return {
    container,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}
const buttonByText = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );

describe("first load failure is honest and retryable in place", () => {
  it("EN: load-failed notice + Try again, no reload advice, no empty claim; retry lands the data", async () => {
    const { calls } = stubFetch([
      async () => { throw new Error("network down"); },
      async () => okJson(overview()),
    ]);
    const { container, cleanup } = renderRoom("en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.automationError);
      expect(container.textContent).not.toContain(en.loading);
      // Nothing loaded, so the room must not claim nothing is waiting.
      expect(container.textContent).not.toContain(en.automationInboxEmpty);
      const retry = buttonByText(container, en.tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(calls).toEqual(["GET", "GET"]);
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      expect(container.textContent).toContain(en.automationInboxEmpty);
    } finally { cleanup(); }
  });

  it("AR: same failure speaks Arabic with its own retry", async () => {
    stubFetch([async () => failStatus(500)]);
    const { container, cleanup } = renderRoom("ar");
    try {
      await flush();
      const ar = getDict("ar");
      expect(container.textContent).toContain(ar.loadFailedTitle);
      expect(buttonByText(container, ar.tryAgain)).toBeTruthy();
      expect(container.textContent).not.toContain(ar.automationError);
      expect(container.textContent).not.toContain(ar.loading);
    } finally { cleanup(); }
  });

  it("retry is disabled while the re-load is in flight (no double load)", async () => {
    let release: (r: Resp) => void = () => {};
    const { calls } = stubFetch([
      async () => { throw new Error("network down"); },
      () => new Promise<Resp>((resolve) => { release = resolve; }),
    ]);
    const { container, cleanup } = renderRoom("en");
    try {
      await flush();
      const retry = buttonByText(container, getDict("en").tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(buttonByText(container, getDict("en").tryAgain)!.disabled)
        .toBe(true);
      await act(async () => release(okJson(overview())));
      await flush();
      expect(calls).toEqual(["GET", "GET"]);
      expect(container.textContent)
        .not.toContain(getDict("en").loadFailedTitle);
    } finally { cleanup(); }
  });
});

describe("stale and action failure never present old data as fresh", () => {
  it("action succeeds, refresh fails: data kept, failure named, in-place retry clears it", async () => {
    const { calls } = stubFetch([
      async () => okJson(overview()),                // initial load
      async () => okJson({}),                         // run-now POST
      async () => { throw new Error("network down"); }, // refresh
      async () => okJson(overview()),                 // retry load
    ]);
    const { container, cleanup } = renderRoom("en");
    try {
      await flush();
      const en = getDict("en");
      const runNow = buttonByText(container, en.automationRunNow);
      expect(runNow).toBeTruthy();
      await act(async () => runNow!.click());
      await flush();
      // Known data stays on screen, but the room says it may be
      // behind and offers an in-place re-check — never silently
      // fresh, never "reload the page".
      expect(buttonByText(container, en.automationRunNow)).toBeTruthy();
      for (const part of [en.errorTitle, en.loadFailedWhy, en.tryAgain])
        expect(container.textContent).toContain(part); // Detail30 what/why/next grammar
      expect(container.textContent).not.toContain(en.automationError);
      const retry = buttonByText(container, en.tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(calls).toEqual(["GET", "POST", "GET", "GET"]);
      expect(container.textContent).not.toContain(en.errorTitle); // cleared, not stale
      expect(buttonByText(container, en.automationRunNow)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("action POST fails: data kept, dict.error alert, no reload advice", async () => {
    stubFetch([
      async () => okJson(overview()),
      async () => failStatus(500),
    ]);
    const { container, cleanup } = renderRoom("en");
    try {
      await flush();
      const en = getDict("en");
      await act(async () =>
        buttonByText(container, en.automationRunNow)!.click());
      await flush();
      for (const part of [en.errorTitle, en.errorWhy, en.errorNext])
        expect(container.textContent).toContain(part); // Detail30 what/why/next grammar
      expect(container.textContent).not.toContain(en.automationError);
      expect(buttonByText(container, en.automationRunNow)).toBeTruthy();
    } finally { cleanup(); }
  });
});
