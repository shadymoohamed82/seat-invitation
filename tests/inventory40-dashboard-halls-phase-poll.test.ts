/**
 * Inventory40 lane C — Dashboard + SeparateHallsSection polls stop
 * phase-aware (Inventory39 door pattern, urgent=true).
 *
 * Before: both organizer polls rode startPoller at a literal 3 s
 * forever — a dashboard/Night tab left open on a finished event
 * paid a version request 1200x/hour indefinitely, per tab, with
 * nothing left to learn. After: phasePollBaseMs(date, now, true)
 * keeps the exact live behaviour (3 s far ahead, day-of and
 * through the night — the organizer is actively managing, so no
 * 30 s far-phase slowing like guest invitations) and stops 12 h
 * after start. The initial load still renders finished-event
 * history; manual retry/save/focus loads are untouched; a failed
 * tick while live still names the data stale (Inventory38/39
 * honesty), and a stopped poll on fresh data stays silent.
 * Unknown/missing date fails fast at 3 s (existing suites render
 * payloads without event.date and keep polling — pinned there).
 *
 * jsdom + mocked hostFetch/global fetch, same pattern as
 * tests/dashboard-poll-stale-honesty.test.ts and
 * tests/separate-halls-assignments-load.test.ts.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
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
import { defaultHallSections } from "@/lib/shared/hall-sections";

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
Object.defineProperty(document, "hidden", { value: false, configurable: true });
const { createRoot } = await import("react-dom/client");
const { useDashboard } = await import("@/components/dashboard/useDashboard");
const SeparateHallsSection = (
  await import("@/components/settings/SeparateHallsSection")
).default;

const en = getDict("en");
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const fail = () =>
  Promise.resolve({ ok: false, status: 500, json: async () => ({}) });

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const H = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: "en",
        initialDict: en,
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

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  hostFetchMock.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ---------------- Dashboard (useDashboard) ---------------- */

const dashPayload = (date: string) => ({
  event: {
    id: "e1", name: "Night one", date,
    themeOverride: null, venueId: null, mealOptions: [],
  },
  venue: null, tables: [], seats: [], stats: null, guests: [],
  host: true, hasHostSecret: false, layoutLocked: false,
});

function Probe() {
  const d = useDashboard("e1");
  return React.createElement(
    "span",
    { "data-stale": String(d.pollStale) },
    d.deleted ? `deleted:${d.deleted.eventName}` : d.data ? d.data.event.name : "no-data",
  );
}
const staleOf = (c: HTMLElement) =>
  c.querySelector("[data-stale]")?.getAttribute("data-stale");

function renderDashboard(date: string, versionOk = true) {
  hostFetchMock.mockImplementation(() => ok(dashPayload(date)));
  let versionCalls = 0;
  vi.stubGlobal("fetch", () => {
    versionCalls += 1;
    return versionOk ? ok({ version: "v1" }) : fail();
  });
  const view = render(React.createElement(Probe));
  return { ...view, versionCalls: () => versionCalls };
}

describe("useDashboard poll is phase-aware urgent (3s live, stops +12h)", () => {
  it("finished event (+13h): initial load renders, zero version polls, fresh stays silent", async () => {
    const { container, cleanup, versionCalls } = renderDashboard(iso(NOW - 13 * H));
    try {
      await advance(100);
      expect(container.textContent).toContain("Night one");
      expect(staleOf(container)).toBe("false");
      await advance(60_000);
      expect(versionCalls()).toBe(0);
      // Stopping fabricates neither staleness nor an error.
      expect(staleOf(container)).toBe("false");
      expect(container.textContent).toContain("Night one");
    } finally { cleanup(); }
  });

  it.each([
    ["far ahead (+72h, organizer managing RSVPs)", NOW + 72 * H],
    ["live night (-1h)", NOW - 1 * H],
    ["just inside +12h (boundary itself unit-pinned in cost-phase-polling)", NOW - 12 * H + 60_000],
  ])("%s: still polls at 3s, never slowed to the guest 30s cadence", async (_label, start) => {
    const { container, cleanup, versionCalls } = renderDashboard(iso(start));
    try {
      await advance(100);
      expect(container.textContent).toContain("Night one");
      await advance(3_600);
      expect(versionCalls()).toBeGreaterThanOrEqual(1);
    } finally { cleanup(); }
  });

  it("crossing +12h while open: ticks before, none after", async () => {
    // Start 11h59m30s ago: the stop boundary lands 30s after mount.
    const { cleanup, versionCalls } = renderDashboard(iso(NOW - 12 * H + 30_000));
    try {
      await advance(40_000);
      const atBoundary = versionCalls();
      expect(atBoundary).toBeGreaterThan(0);
      await advance(60_000);
      expect(versionCalls()).toBe(atBoundary);
    } finally { cleanup(); }
  });

  it("deleted event (410): terminal screen, zero version polls", async () => {
    hostFetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: false, status: 410,
        json: async () => ({ eventName: "Gone" }),
      }),
    );
    let versionCalls = 0;
    vi.stubGlobal("fetch", () => {
      versionCalls += 1;
      return ok({ version: "v1" });
    });
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      // Let the initial 410 land (real event loop flushes the
      // effect cleanup before the first 3 s tick could fire).
      await advance(100);
      expect(container.textContent).toContain("deleted:Gone");
      await advance(60_000);
      expect(versionCalls).toBe(0);
    } finally { cleanup(); }
  });

  it("live-night failure still names stale (phase wiring keeps Inventory38 honesty)", async () => {
    const { container, cleanup } = renderDashboard(iso(NOW - 1 * H), false);
    try {
      await advance(100);
      expect(staleOf(container)).toBe("false");
      await advance(3_600);
      expect(staleOf(container)).toBe("true");
      expect(container.textContent).toContain("Night one");
    } finally { cleanup(); }
  });
});

/* ---------------- SeparateHallsSection ---------------- */

const hallsPayload = (date: string) => ({
  event: { id: "e1", date },
  guests: [{ id: "g1", name: "Sara", sectionId: null, status: "CONFIRMED", partySize: 2 }],
  tables: [{ id: "t1", label: "Table 1", sectionId: null }],
});

function renderHalls(date: string, versionOk = true) {
  let versionCalls = 0;
  hostFetchMock.mockImplementation((url: string) => {
    if (url.endsWith("/version")) {
      versionCalls += 1;
      return versionOk ? ok({ version: "a" }) : fail();
    }
    return ok(hallsPayload(date));
  });
  const view = render(
    React.createElement(SeparateHallsSection, {
      eventId: "e1",
      initialValue: defaultHallSections(),
    }),
  );
  return { ...view, versionCalls: () => versionCalls };
}

describe("SeparateHallsSection poll is phase-aware urgent (3s live, stops +12h)", () => {
  it("finished event (+13h): assignments render, zero version polls, no stale notice", async () => {
    const { container, cleanup, versionCalls } = renderHalls(iso(NOW - 13 * H));
    try {
      await flush();
      expect(container.textContent).toContain("Sara");
      await advance(60_000);
      expect(versionCalls()).toBe(0);
      expect(container.textContent).toContain("Sara");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it.each([
    ["far ahead (+72h)", NOW + 72 * H],
    ["live night (-1h)", NOW - 1 * H],
  ])("%s: still polls at 3s", async (_label, start) => {
    const { container, cleanup, versionCalls } = renderHalls(iso(start));
    try {
      await flush();
      expect(container.textContent).toContain("Sara");
      await advance(3_600);
      expect(versionCalls()).toBeGreaterThanOrEqual(1);
    } finally { cleanup(); }
  });

  it("live-night version failure still names stale above the known list", async () => {
    const { container, cleanup } = renderHalls(iso(NOW - 1 * H), false);
    try {
      await flush();
      expect(container.textContent).toContain("Sara");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      await advance(3_600);
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).toContain("Sara");
    } finally { cleanup(); }
  });
});
