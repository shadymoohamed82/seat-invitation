/**
 * Dashboard poll stale honesty (lane D silent-failure sweep).
 *
 * Before: the organizer dashboard could present stale night-of
 * data (RSVP counts, arrivals, seats) as live forever.
 * - A version poll answering 500 returned failure for backoff but
 *   never set pollStale, so StatsSection kept saying
 *   "Updated just now".
 * - When the version DID move, the tick advanced its fingerprint
 *   BEFORE reloading; a failed reload was invisible (Dashboard
 *   only shows the load error when there is no data yet) and was
 *   never retried, because the fingerprint already matched.
 * - A stale flag set by an offline tick never cleared on a later
 *   healthy tick with an unchanged version.
 *
 * After: every failed load/poll marks the data stale in place
 * (existing dashboardStale EN/AR copy + Try again), a reload is
 * owed until it succeeds, and a healthy unchanged fingerprint
 * proves the data current and clears the stale line.
 *
 * jsdom + mocked hostFetch/global fetch, same pattern as
 * tests/host-calm-silent-failure.test.ts.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
import type { Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";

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
  url: "http://localhost:3107/events/e1",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
// jsdom defaults to a hidden/prerender tab; the poller rightly
// skips hidden tabs, and this suite is about the visible one.
Object.defineProperty(document, "hidden", { value: false, configurable: true });
const { createRoot } = await import("react-dom/client");
const { useDashboard } = await import("@/components/dashboard/useDashboard");
const StatsSection = (await import("@/components/dashboard/StatsSection")).default;
const { StaleDataLine } = await import("@/components/dashboard/StatsSection");

const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const fail = () =>
  Promise.resolve({ ok: false, status: 500, json: async () => ({}) });

const payload = (name: string) => ({
  event: {
    id: "e1", name, themeOverride: null, venueId: null, mealOptions: [],
  },
  venue: null, tables: [], seats: [], stats: null, guests: [],
  host: true, hasHostSecret: false, layoutLocked: false,
});

/** Probe: renders the hook's freshness truth + the retry tap. */
function Probe() {
  const d = useDashboard("e1");
  return React.createElement(
    "div",
    null,
    React.createElement(
      "span",
      { "data-stale": String(d.pollStale) },
      d.data ? d.data.event.name : "no-data",
    ),
    React.createElement(
      "button",
      { onClick: () => void d.load() },
      "probe-retry",
    ),
  );
}

function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: getDict(lang),
        children: node,
      }),
    );
  });
  return {
    container,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

const staleOf = (c: HTMLElement) =>
  c.querySelector("[data-stale]")?.getAttribute("data-stale");

async function tick(ms = 9_000) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Poll cadence is 3 s ± jitter with failure backoff, so advance
 * in small steps until the state under test actually lands. */
async function advanceUntil(pred: () => boolean, maxMs = 60_000) {
  for (let elapsed = 0; elapsed < maxMs && !pred(); elapsed += 250) {
    await tick(250);
  }
  expect(pred()).toBe(true);
}

beforeEach(() => {
  hostFetchMock.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useDashboard — stale data is named, owed reloads retry", () => {
  it("version poll 500 marks stale; healthy unchanged version clears it", async () => {
    hostFetchMock.mockImplementation(() => ok(payload("Night one")));
    let versionCalls = 0;
    let versionFails = false;
    vi.stubGlobal("fetch", () => {
      versionCalls += 1;
      return versionFails ? fail() : ok({ version: "v1" });
    });
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      await tick(100);
      expect(container.textContent).toContain("Night one");
      expect(staleOf(container)).toBe("false");
      await advanceUntil(() => versionCalls >= 1); // seed fingerprint
      versionFails = true;
      await advanceUntil(() => staleOf(container) === "true");
      versionFails = false;
      await advanceUntil(() => staleOf(container) === "false");
      expect(container.textContent).toContain("Night one");
    } finally { cleanup(); }
  });

  it("failed reload after a version move stays stale and retries until it lands", async () => {
    let loads = 0;
    hostFetchMock.mockImplementation(() => {
      loads += 1;
      if (loads === 1) return ok(payload("Before"));
      if (loads === 2) return fail(); // reload after the move fails
      return ok(payload("After"));
    });
    let versionCalls = 0;
    let version = "v1";
    vi.stubGlobal("fetch", () => {
      versionCalls += 1;
      return ok({ version });
    });
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      await tick(100);
      expect(container.textContent).toContain("Before");
      await advanceUntil(() => versionCalls >= 1); // seed v1
      version = "v2"; // move seen, reload fails: old data, named stale
      await advanceUntil(() => staleOf(container) === "true");
      expect(container.textContent).toContain("Before");
      // The owed reload retries on its own (backoff) and lands.
      await advanceUntil(() => container.textContent?.includes("After") ?? false);
      expect(staleOf(container)).toBe("false");
    } finally { cleanup(); }
  });

  it("a failed manual retry keeps the stale truth; success clears it", async () => {
    let loads = 0;
    hostFetchMock.mockImplementation(() => {
      loads += 1;
      return loads === 2 ? fail() : ok(payload(loads === 1 ? "Before" : "After"));
    });
    vi.stubGlobal("fetch", () => ok({ version: "v1" }));
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      await tick(100);
      const retry = [...container.querySelectorAll("button")]
        .find((b) => b.textContent?.includes("probe-retry"))!;
      await act(async () => retry.click());
      await tick(100);
      expect(container.textContent).toContain("Before");
      expect(staleOf(container)).toBe("true");
      await act(async () => retry.click());
      await tick(100);
      expect(container.textContent).toContain("After");
      expect(staleOf(container)).toBe("false");
    } finally { cleanup(); }
  });
});

describe("StatsSection — stale line carries the retry, EN and AR", () => {
  it.each([
    ["en", "Showing data from", "Try again"],
    ["ar", "البيانات المعروضة من", "حاول تاني"],
  ] as const)("%s: stale copy + working Try again", async (lang, staleCopy, retryCopy) => {
    const onRetry = vi.fn();
    const { container, cleanup } = render(
      React.createElement(StatsSection, {
        stats: { sampleGuests: 0, shortfalls: [] } as never,
        lastUpdatedAt: Date.now(),
        pollStale: true,
        onRetry,
      }),
      lang,
    );
    try {
      expect(container.textContent).toContain(staleCopy);
      expect(container.textContent).not.toContain(
        lang === "en" ? "Updated just now" : "تم التحديث الآن",
      );
      const btn = [...container.querySelectorAll("button")]
        .find((b) => b.textContent?.includes(retryCopy));
      expect(btn, "retry button rendered").toBeTruthy();
      await act(async () => btn!.click());
      expect(onRetry).toHaveBeenCalledTimes(1);
    } finally { cleanup(); }
  });
});

describe("StaleDataLine — every room names stale data, not only Home", () => {
  it.each([
    ["en", "Showing data from", "Try again"],
    ["ar", "البيانات المعروضة من", "حاول تاني"],
  ] as const)("%s: staleOnly shows stale copy + working Try again", async (lang, staleCopy, retryCopy) => {
    const onRetry = vi.fn();
    const { container, cleanup } = render(
      React.createElement(StaleDataLine, {
        lastUpdatedAt: Date.now(), pollStale: true, onRetry, staleOnly: true,
      }),
      lang,
    );
    try {
      expect(container.textContent).toContain(staleCopy);
      const btn = [...container.querySelectorAll("button")]
        .find((b) => b.textContent?.includes(retryCopy));
      expect(btn, "retry button rendered").toBeTruthy();
      await act(async () => btn!.click());
      expect(onRetry).toHaveBeenCalledTimes(1);
    } finally { cleanup(); }
  });

  it("staleOnly renders nothing while fresh — no new clutter in Guests/Night", () => {
    const { container, cleanup } = render(
      React.createElement(StaleDataLine, {
        lastUpdatedAt: Date.now(), pollStale: false,
        onRetry: () => {}, staleOnly: true,
      }),
    );
    try {
      expect(container.textContent).toBe("");
    } finally { cleanup(); }
  });

  it("composer places the stale line in Guests, Invitation and Night, and on Home when stats is null", () => {
    const dash = fs.readFileSync(
      path.resolve("src/components/Dashboard.tsx"), "utf8",
    );
    const room = (from: string, to?: string) => {
      const start = dash.indexOf(`placeProps("${from}")`);
      expect(start, `${from} room present`).toBeGreaterThan(-1);
      const end = to ? dash.indexOf(`placeProps("${to}")`, start) : dash.length;
      return dash.slice(start, end);
    };
    // One shared element, wired to the hook's stale truth + retry.
    expect(dash).toContain("pollStale={d.pollStale}");
    expect(dash).toContain("staleOnly");
    expect(room("guests", "invitation")).toContain("{staleLine}");
    // Invitation shows guest counts/links from the same poll —
    // stale there is named too, silent while fresh (staleOnly).
    expect(room("invitation", "night")).toContain("{staleLine}");
    expect(room("night")).toContain("{staleLine}");
    // Home's line lives in StatsSection, which needs stats; without
    // stats the same stale line stands in — stale is never unnamed.
    expect(room("home", "guests")).toContain("<StaleDataLine"); // Product41: Home names stale directly
  });
});
