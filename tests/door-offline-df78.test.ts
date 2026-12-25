/**
 * DF-78 — offline manual (name) check-in unreachable in the UI.
 *
 * THE BUG (live rehearsal 2026-12-06, db53bcb4): `queueManualCheckIn`
 * existed in code, but `openGuest` refetched the guest detail and
 * "the detail stays closed" offline; search fetched too. Proven
 * live: offline, tapping a guest in the still-outside list did
 * nothing; offline search found nothing. The typed-code path DID
 * queue offline and sync — only the name path was unreachable.
 * This reopened the DF-21 build-order gate: name-list mode must NOT
 * be sold until the offline manual UI path works.
 *
 * THE FIX (src/components/DoorView.tsx + src/lib/checkin.ts):
 * - openGuest opens the detail from the already-fetched
 *   still-outside list row (local state) when offline, and falls
 *   back to it when the refetch fails; online it still refetches.
 * - search filters the already-fetched list offline, no fetch.
 * - the still-outside row now carries meal / VIP / group / access,
 *   so the offline detail shows the same guest the online refetch
 *   would (same PIN-gated audience, no new exposure).
 *
 * WHAT THIS FILE PROVES (jsdom, mocked fetch):
 * - offline, tapping a guest in the still-outside list opens their
 *   detail (name + table + meal + VIP + group) and the two-tap
 *   manual check-in queues a guest-id entry in the outbox (no
 *   code ever rests on the door device);
 * - offline search filters the local list and finds the guest —
 *   by button and by the name-list auto-search — with no network
 *   fetch for the guest lookup;
 * - online, tapping the same row still refetches (the detail
 *   shows the server's newer meal, not the list row's);
 * - the queued manual entry drains: drainOutbox accepts it by
 *   guestId (the server-side half is proven in
 *   tests/door-ui.test.ts, which posts the queued entry at the
 *   real /api/checkin/sync route).
 *
 * WHAT IT CANNOT PROVE: a real dead-Wi-Fi door (jsdom has no
 * radio), or the 3 s poll refilling the list after the signal
 * returns — the outbox drain on `online` is the same code path as
 * the typed-code queue, proven live in the rehearsal.
 *
 * ENVIRONMENT: mirrors tests/door-camera.test.ts — the repo has no
 * DOM test setup (node env, no testing-library), so this file
 * installs jsdom itself, in-file: a top-level dynamic import,
 * globals copied onto globalThis, and the component imported only
 * after the globals exist. jsdom@26.1.0 is a declared devDependency
 * (v2.18), so the import resolves on a fresh `npm ci` and these
 * tests run in CI; the skipIf stays as a guard only.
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

// S-16: this file renders DoorView bare (no <LanguageProvider>);
// useLang falls back to the REGISTERED English dict, and this
// side-effect import is what registers it (the server module
// registers both languages at import). Test-only: production renders
// always go through the provider in layout.tsx.
import "@/lib/i18n";
import { drainOutbox, loadOutbox, queueManualCheckIn } from "@/lib/checkin-queue";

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
 * replace the worker's. navigator is replaced explicitly below.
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
    // Keep Node's navigator; the mock is defined on it in beforeEach.
  }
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
let DoorView: ComponentType<{ eventId: string }> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    {
      url: "http://localhost:3000/door?event=evt-door-1",
      pretendToBeVisual: true,
    },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  // Imported only AFTER the globals exist (and only when jsdom
  // exists at all): the component touches document/window on render.
  createRootFn = (await import("react-dom/client")).createRoot;
  DoorView = (await import("@/features/door")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

// The still-outside rows, as the enriched endpoint returns them
// (DF-78: meal / VIP / group / access ride with the list row).
const SARA = {
  guestId: "guest-sara",
  guestName: "Sara VIP",
  tableLabel: "Table 1",
  seatLabel: "Seat 1",
  status: "CONFIRMED",
  partySize: 2,
  meal: "Meat",
  accessRequest: "step-free",
  vip: true,
  groupName: "Finance",
};
const OMAR = {
  guestId: "guest-omar",
  guestName: "Omar Invited",
  tableLabel: "Table 2",
  seatLabel: "Seat 3",
  status: "INVITED",
  partySize: 1,
  meal: null,
  accessRequest: null,
  vip: false,
  groupName: null,
};

describe.skipIf(!HAS_JSDOM)("DoorView offline manual check-in (DF-78)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: Mock;
  // The network, as the test controls it: online at load (the list
  // arrives), then offline for the DF-78 path.
  const net = { offline: false, guestsMeal: null as string | null };

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  function setOnline(on: boolean) {
    net.offline = !on;
    Object.defineProperty(window.navigator, "onLine", {
      value: on,
      configurable: true,
    });
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    window.localStorage.clear();
    // Security A: this device arrived via the host's door link.
    window.sessionStorage.setItem(
      "seat-invitation:door-credential:evt-door-1", "test-door-credential",
    );
    net.offline = false;
    net.guestsMeal = null;
    setOnline(true);
    fetchMock = vi.fn(async (url: string | URL, init?: { body?: unknown }) => {
      const u = String(url);
      if (u.startsWith("/api/events/evt-door-1")) {
        // No PIN on this event: loadMeta unlocks the door outright,
        // and name-list mode opens the guest list expanded.
        return jsonResponse({
          event: {
            name: "Gala Night",
            date: "2027-03-12T19:00:00",
            doorMode: "name-list",
          },
          doorPinSet: false,
        });
      }
      if (u.startsWith("/api/checkin/still-outside")) {
        if (net.offline) throw new TypeError("Failed to fetch");
        // Real still-outside contract (features/checkin/
        // still-outside.ts): pendingApproval + arrivedRecent
        // always ride; the door validator refuses a 200 without
        // them instead of rendering undefined counts.
        return jsonResponse({
          arrived: 0,
          expected: 3,
          stillOutside: [SARA, OMAR],
          pendingApproval: [],
          arrivedRecent: 0,
        });
      }
      if (u.startsWith("/api/checkin/guests")) {
        if (net.offline) throw new TypeError("Failed to fetch");
        // Online the lookup refetches: the server's row may be
        // newer than the list row (the online test overrides the
        // meal to prove the refetch is what the detail shows).
        const guests = [SARA, OMAR].map((g) => ({
          ...g,
          checkedInAt: null,
          ...(net.guestsMeal && g.guestId === "guest-sara"
            ? { meal: net.guestsMeal }
            : {}),
        }));
        const parsed = new URL(u, "http://localhost");
        const guestId = parsed.searchParams.get("guestId");
        const q = (parsed.searchParams.get("q") ?? "").toLowerCase();
        return jsonResponse({
          guests: guestId
            ? guests.filter((g) => g.guestId === guestId)
            : q
              ? guests.filter((g) => g.guestName.toLowerCase().includes(q))
              : guests,
        });
      }
      if (u.startsWith("/api/checkin/manual")) {
        if (net.offline) throw new TypeError("Failed to fetch");
        return jsonResponse({
          enteredAt: new Date().toISOString(),
          alreadyEntered: false,
        });
      }
      if (u.startsWith("/api/checkin/sync")) {
        // Offline the drain fails too — the entry stays queued
        // until the signal returns. (Without this the mock would
        // drain the entry in the same tick it was queued.)
        if (net.offline) throw new TypeError("Failed to fetch");
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          events: { operationId: string }[];
        };
        return jsonResponse({
          accepted: (body.events ?? []).map((e) => ({
            operationId: e.operationId,
          })),
          rejected: [],
        });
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
    setOnline(true);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderPage(): Promise<HTMLDivElement> {
    const Page = DoorView;
    const createRoot = createRootFn;
    if (!Page || !createRoot) throw new Error("DF-78 test ran without jsdom");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(React.createElement(Page, { eventId: "evt-door-1" }));
    });
    await flushMicrotasks();
    return container;
  }

  function listSection(): HTMLElement | undefined {
    if (!container) return undefined;
    return [...container.querySelectorAll("section")].find((s) =>
      s.textContent?.includes("Guest list"),
    ) as HTMLElement | undefined;
  }

  function detailSection(): HTMLElement | null {
    return container?.querySelector('section[aria-label="Guest"]') ?? null;
  }

  function listRowButton(name: string): HTMLButtonElement | undefined {
    const section = listSection();
    if (!section) return undefined;
    return [...section.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(name),
    ) as HTMLButtonElement | undefined;
  }

  function findButton(label: string): HTMLButtonElement | undefined {
    if (!container) return undefined;
    return [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(label),
    ) as HTMLButtonElement | undefined;
  }

  async function clickButton(button: HTMLButtonElement | undefined) {
    expect(button).toBeDefined();
    await act(async () => {
      button!.click();
    });
    await flushMicrotasks();
  }

  function typeInto(input: HTMLInputElement, value: string) {
    // React controlled inputs only hear the native setter + event.
    // The event MUST be jsdom's own Event: Node 24 has a global
    // Event, but a jsdom node rejects dispatching it.
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(
      new (
        jsdomWindow as unknown as { Event: typeof Event }
      ).Event("input", { bubbles: true }),
    );
  }

  function guestLookupCalls(): string[] {
    return (fetchMock.mock.calls as unknown[][])
      .map((c) => String(c[0]))
      .filter((u) => u.startsWith("/api/checkin/guests"));
  }

  it("offline, tapping a guest in the still-outside list opens the detail and the manual check-in queues", async () => {
    const el = await renderPage();
    // The list arrived while online.
    expect(listRowButton("Sara VIP")).toBeDefined();
    expect(listRowButton("Omar Invited")).toBeDefined();

    // The venue Wi-Fi dies.
    setOnline(false);
    const lookupsBefore = guestLookupCalls().length;

    // THE DF-78 CASE: tap the row. Before the fix the refetch
    // failed and the detail stayed closed — no detail, no button,
    // nothing queued.
    await clickButton(listRowButton("Sara VIP"));
    const detail = detailSection();
    expect(detail).not.toBeNull();
    expect(detail!.textContent).toContain("Sara VIP");
    // The offline detail shows the SAME guest as the online one:
    // table + seat, meal, VIP crown, group distinguisher.
    expect(detail!.textContent).toContain("Table 1");
    expect(detail!.textContent).toContain("Meal: Meat");
    expect(detail!.textContent).toContain("VIP");
    expect(detail!.textContent).toContain("Finance");
    // No network fetch was attempted for the detail.
    expect(guestLookupCalls().length).toBe(lookupsBefore);

    // Two-tap manual check-in: arm, then confirm. Offline the
    // POST fails and the guest id queues in the outbox.
    await clickButton(findButton("Check in"));
    expect(findButton("Check in Sara?")).toBeDefined();
    await clickButton(findButton("Check in Sara?"));
    const outbox = loadOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.guestId).toBe("guest-sara");
    expect(outbox[0]!.method).toBe("manual-name");
    // The entry code never rests on the door device.
    expect(outbox[0]!.code).toBeUndefined();
    // The result card says Queued, never a silent success.
    expect(el.textContent).toContain("Queued — will sync when Wi-Fi returns");
  });

  it("offline search filters the local list and finds the guest, with no network fetch", async () => {
    await renderPage();
    expect(listRowButton("Omar Invited")).toBeDefined();
    setOnline(false);
    const lookupsBefore = guestLookupCalls().length;

    const input = container!.querySelector("input") as HTMLInputElement;
    expect(input).not.toBeNull();
    await act(async () => {
      typeInto(input, "Omar");
    });
    await flushMicrotasks();
    // Explicit search (the button, as in QR mode).
    await clickButton(findButton("Search by name or entry code"));
    expect(guestLookupCalls().length).toBe(lookupsBefore);
    // Omar is found from the local list; Sara is not in the results.
    const results = [...container!.querySelectorAll("button")]
      .map((b) => b.textContent ?? "")
      .filter((t) => t.includes("Omar Invited"));
    expect(results.length).toBeGreaterThanOrEqual(1);
    // Port note (DF-78 push): head's LOAD §2c copy round reworded
    // dict.doorSearchNoResults — "No matches — try the first three
    // letters." — so the no-results line is asserted with the head
    // copy, not the db53bcb4-era wording this file was built on.
    expect(container!.textContent).not.toContain(
      "No matches — try the first three letters.",
    );

    // Name-list auto-search: typing fires the 300 ms debounced
    // search too — still local, still no fetch.
    await act(async () => {
      typeInto(input, "Sara");
      await new Promise((r) => setTimeout(r, 400));
    });
    await flushMicrotasks();
    expect(guestLookupCalls().length).toBe(lookupsBefore);
    expect(
      [...container!.querySelectorAll("button")].some((b) =>
        b.textContent?.includes("Sara VIP"),
      ),
    ).toBe(true);
  });

  it("offline search with no local match shows the no-results line, not a stale guest", async () => {
    await renderPage();
    setOnline(false);
    const input = container!.querySelector("input") as HTMLInputElement;
    await act(async () => {
      typeInto(input, "Nobody Here");
    });
    await flushMicrotasks();
    await clickButton(findButton("Search by name or entry code"));
    expect(container!.textContent).toContain(
      "No matches — try the first three letters.",
    );
  });

  it("online, tapping the same row still refetches — the detail shows the server row, not the list row", async () => {
    net.guestsMeal = "Vegan";
    await renderPage();
    expect(listRowButton("Sara VIP")).toBeDefined();

    await clickButton(listRowButton("Sara VIP"));
    const detail = detailSection();
    expect(detail).not.toBeNull();
    // The list row said Meat; the server says Vegan. The detail
    // shows Vegan, so the online refetch still ran, as today.
    expect(detail!.textContent).toContain("Meal: Vegan");
    expect(
      guestLookupCalls().some((u) => u.includes("guestId=guest-sara")),
    ).toBe(true);
  });

  it("the queued manual entry drains — drainOutbox accepts it by guestId", async () => {
    expect(loadOutbox()).toHaveLength(0);
    const queued = queueManualCheckIn("guest-sara", {
      deviceLabel: "door",
      eventId: "evt-door-1",
    });
    expect(loadOutbox()).toHaveLength(1);
    const drained = await drainOutbox();
    expect(drained.accepted).toBe(1);
    expect(drained.rejected).toBe(0);
    expect(loadOutbox()).toHaveLength(0);
    expect(queued.method).toBe("manual-name");
  });
});
