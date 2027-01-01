/**
 * Step 9 polish (item 4) — "No seat yet" on a seatless door success.
 *
 * EVIDENCE (Step 8 verify, F P8): on a seatless event the door
 * success card shows "No seat yet" under "Welcome, Vera" — the
 * pre-existing `stillOutsideNoTable` fallback (DoorView:1271). It
 * reads wrong: a seatless event has no seats BY DESIGN, so "yet"
 * promises a seat that is never coming.
 *
 * DECISION (hide, in the success branch only): when the event has
 * no hall at all (venueId null — Phase 3: NULL *is* the no-hall
 * flag), the success card drops the seat line entirely — Welcome +
 * In-time + arrived counts already say everything. When the event
 * HAS a hall but this guest has no table, "No seat yet" STAYS: a
 * host-assigned guest who confirmed but was never seated really has
 * no seat yet, and the door team must see that.
 *
 * NOT DONE HERE (named future work, same copy, different signal):
 * a hall event with seating turned OFF also has no seat by design,
 * but DoorView's meta payload carries no table count — venueId is
 * set, so it still reads "No seat yet". Fixing that needs a
 * hasSeating/tables signal in the meta payload (an API change,
 * outside this round's files). The CheckInPage still-outside list
 * (:569) has the same gap for seatless events.
 *
 * EXTENDED (D-C3): the same rule at all four sites — result card
 * (above), search rows, guest list, queued detail. On a seatless
 * event NONE of them shows the line; on a seated event the guest
 * without a table keeps it at every site.
 *
 * EXTENDED (R13c): the door progress headline — the percentage is
 * its own unit now ("11%" as the headline, "Arrived 1 of 9" as
 * the caption), never stranded alone on a line at 390px.
 *
 * Harness: the door-camera/door-offline pattern — jsdom installed
 * in-file, fetch mocked per URL, the typed-code path driven (type a
 * valid code, tap Go). The seatless event is venueId null; the
 * seated control is the same flow on grand-hall with a table-less
 * guest, proving the seated signal survives.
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

import { dicts } from "@/lib/i18n";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/door",
  useSearchParams: () => new URLSearchParams(),
}));

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};

const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
const HAS_JSDOM = jsdomMod !== null;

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
    // Keep Node's navigator.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let DoorView: ComponentType<{ eventId: string }> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/door?event=evt-door-1", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  DoorView = (await import("@/features/door")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

const NO_SEAT = dicts.en.stillOutsideNoTable; // "No seat yet"

describe.skipIf(!HAS_JSDOM)("Step 9 item 4 — seatless door success has no seat line", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: Mock;

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  function installFetch(
    venueId: string | null,
    opts: {
      arrived?: number;
      expected?: number;
      list?: unknown[];
      checkinThrows?: boolean;
    } = {},
  ) {
    fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith("/api/events/evt-door-1")) {
        return jsonResponse({
          event: {
            name: "Standing Night",
            date: "2027-03-12T19:00:00",
            doorMode: "qr",
            mealOptions: [],
            mealOptionsAr: [],
            venueId,
          },
          doorPinSet: false,
        });
      }
      if (u.startsWith("/api/checkin/still-outside")) {
        return jsonResponse({
          arrived: opts.arrived ?? 0,
          expected: opts.expected ?? 1,
          stillOutside: opts.list ?? [],
          pendingApproval: [],
          arrivedRecent: 0,
        });
      }
      if (u.startsWith("/api/checkin/guests")) {
        return jsonResponse({
          guests: [
            {
              guestId: "guest-vera",
              guestName: "Vera",
              tableLabel: null,
              seatLabel: null,
              partySize: 1,
              meal: null,
              accessRequest: null,
              vip: false,
            },
          ],
        });
      }
      if (u.startsWith("/api/checkin") && u.includes("/sync")) {
        return jsonResponse({ accepted: [], rejected: [] });
      }
      if (u === "/api/checkin") {
        // D-C3 queued case: the POST throws (offline) — the code
        // is queued and the queued detail renders.
        if (opts.checkinThrows) throw new Error("offline");
        return jsonResponse({
          guestId: "guest-vera",
          guestName: "Vera",
          tableLabel: null,
          seatLabel: null,
          enteredAt: new Date().toISOString(),
          alreadyEntered: false,
        });
      }
      return jsonResponse({}, false, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    window.localStorage.clear();
    window.sessionStorage.setItem("seat-invitation:door-credential:evt-door-1", "test-door-credential");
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function flushMicrotasks(times = 30) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderPage(
    venueId: string | null,
    opts: {
      arrived?: number;
      expected?: number;
      list?: unknown[];
      checkinThrows?: boolean;
    } = {},
  ): Promise<HTMLDivElement> {
    installFetch(venueId, opts);
    if (!DoorView || !createRootFn) throw new Error("no jsdom");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    await act(async () => {
      root!.render(React.createElement(DoorView!, { eventId: "evt-door-1" }));
    });
    await flushMicrotasks();
    return container;
  }

  function typeInto(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(
      new (jsdomWindow as unknown as { Event: typeof Event }).Event("input", {
        bubbles: true,
      }),
    );
  }

  async function checkInByCode(el: HTMLDivElement) {
    if (!el.querySelector(`input[placeholder="${dicts.en.entryCodePlaceholder}"]`)) {
      const open = [...el.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === dicts.en.doorTypeCode,
      );
      expect(open, "type-code button").toBeDefined();
      await act(async () => { open!.click(); });
      await flushMicrotasks();
    }
    const input = el.querySelector(
      `input[placeholder="${dicts.en.entryCodePlaceholder}"]`,
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    await act(async () => {
      typeInto(input, "AB-1234-CD");
    });
    const go = [...el.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === dicts.en.doorGo,
    );
    expect(go).toBeDefined();
    await act(async () => {
      go!.click();
    });
    await flushMicrotasks();
  }

  it("seatless event (no hall): the success card shows Welcome and the time, never 'No seat yet'", async () => {
    const el = await renderPage(null);
    await checkInByCode(el);
    expect(el.textContent).toContain("Welcome, Vera");
    expect(el.textContent).not.toContain(NO_SEAT);
  });

  it("seated event, guest without a table: 'No seat yet' STAYS — the door team must see it", async () => {
    const el = await renderPage("grand-hall");
    await checkInByCode(el);
    expect(el.textContent).toContain("Welcome, Vera");
    expect(el.textContent).toContain(NO_SEAT);
  });

  // R13c: the progress headline is the % as its own unit — the
  // counts ride as the caption line under it, so the % can never
  // strand alone on a line at 390px.
  it("progress is one count line with units — no % headline, no repeated surfaces", async () => {
    // Design transformation B merged the door's four count
    // surfaces into one line. arrivedParty = expected −
    // still-outside party size, so one party of 8 still outside
    // of 9 expected leaves 1 arrived.
    const el = await renderPage("grand-hall", {
      expected: 9,
      list: [{ ...veraRow, partySize: 8 }],
    });
    expect(el.textContent).toContain("1 person in · 8 people to come");
    expect(el.textContent).not.toContain("11%");
    expect(el.textContent).not.toContain("Arrived 1 / Expected 9");
  });

  const veraRow = {
    guestId: "guest-vera",
    guestName: "Vera",
    tableLabel: null,
    seatLabel: null,
    partySize: 1,
    status: "INVITED",
    meal: null,
    vip: false,
    groupName: null,
    accessRequest: null,
  };

  async function openStillOutsideList(el: HTMLDivElement) {
    const toggle = [...el.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === dicts.en.stillOutsideShow,
    );
    expect(toggle).toBeDefined();
    await act(async () => {
      toggle!.click();
    });
    await flushMicrotasks();
  }

  it("D-C3 seatless guest list: no seat span at all — the row shows name only", async () => {
    const el = await renderPage(null, { list: [veraRow] });
    await openStillOutsideList(el);
    expect(el.textContent).toContain("Vera");
    expect(el.textContent).not.toContain(NO_SEAT);
  });

  it("D-C3 seated guest list: the table-less guest keeps 'No seat yet' in the list", async () => {
    const el = await renderPage("grand-hall", { list: [veraRow] });
    await openStillOutsideList(el);
    expect(el.textContent).toContain(NO_SEAT);
  });

  async function searchFor(el: HTMLDivElement, name: string) {
    const input = el.querySelector(
      `input[placeholder="${dicts.en.doorSearchPlaceholder}"]`,
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    await act(async () => {
      typeInto(input, name);
    });
    const search = [...el.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === dicts.en.doorSearchLabel,
    );
    expect(search).toBeDefined();
    await act(async () => {
      search!.click();
    });
    await flushMicrotasks();
  }

  it("D-C3 seatless search row: no seat line at all", async () => {
    const el = await renderPage(null);
    await searchFor(el, "Vera");
    expect(el.textContent).toContain("Vera");
    expect(el.textContent).not.toContain(NO_SEAT);
  });

  it("D-C3 seated search row: the table-less guest keeps 'No seat yet'", async () => {
    const el = await renderPage("grand-hall");
    await searchFor(el, "Vera");
    expect(el.textContent).toContain(NO_SEAT);
  });

  // D-C3 queued card: the queued GUEST detail (name + seat line)
  // is reached from a guest the door team already identified — the
  // typed-code path queues by code only and never knows the name.
  // Flow: search → open the guest → two-tap check-in ("Check in"
  // arms, "Check in Vera?" confirms) → the POST throws (offline)
  // → the queued card renders.
  async function queueGuestByName(el: HTMLDivElement) {
    await searchFor(el, "Vera");
    const row = [...el.querySelectorAll("button")].find(
      (b) => b.textContent?.includes("Vera") && b.textContent?.includes("Invited"),
    );
    expect(row).toBeDefined();
    await act(async () => {
      row!.click();
    });
    await flushMicrotasks();
    const arm = [...el.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === dicts.en.checkInButton,
    );
    expect(arm).toBeDefined();
    await act(async () => {
      arm!.click();
    });
    await flushMicrotasks();
    const confirm = [...el.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Check in Vera?",
    );
    expect(confirm).toBeDefined();
    await act(async () => {
      confirm!.click();
    });
    await flushMicrotasks();
  }

  it("D-C3 seatless queued card: the offline-queued guest shows no seat line", async () => {
    const el = await renderPage(null, { checkinThrows: true });
    await queueGuestByName(el);
    expect(el.textContent).toContain("Vera");
    expect(el.textContent).not.toContain(NO_SEAT);
  });

  it("D-C3 seated queued card: the offline-queued guest without a table keeps 'No seat yet'", async () => {
    const el = await renderPage("grand-hall", { checkinThrows: true });
    await queueGuestByName(el);
    expect(el.textContent).toContain("Vera");
    expect(el.textContent).toContain(NO_SEAT);
  });
});
