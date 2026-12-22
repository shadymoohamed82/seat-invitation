/**
 * §2c behaviour / copy (full-team round, Phase 2) — the items the
 * audit found MISSING or PARTIAL at db53bcb4.
 *
 * - NIT-1 AUCTION: the label hides when it cannot fit its zone at
 *   the rendered width (featureLabelFits, src/lib/layout.ts).
 * - NIT-3 danceFloorFix: the generator's one-tap remedy is offered
 *   on the review screen (StepReview), with the computed numbers.
 * - NIT-6 poll mid-tap: the hold starts on pointerdown, so a poll
 *   flip between pointerdown and click cannot swallow the tap; the
 *   following click fires no second hold.
 * - F-2 counting units: stat cards count PEOPLE; "Needs you" counts
 *   guest rows ("{count} guests haven't replied").
 * - F-3 door search: the disabled search button says why.
 *
 * ResendLink + BulkSeating F-3 lines are proven in
 * tests/loading-phase2.test.ts (LOAD worker's staged F-3 build,
 * adopted verbatim); the F-1 positive direction is proven in
 * tests/create-route-template-fields.test.ts.
 *
 * ENVIRONMENT: static tests run in node with renderToStaticMarkup.
 * Interactive tests install jsdom in-file (same pattern as
 * tests/checkin-camera.test.ts) and skip when jsdom is absent.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Root } from "react-dom/client";

// Vitest/esbuild compiles JSX with the classic runtime
// (React.createElement), so rendering needs React on the global
// object — same as tests/checkin-camera.test.ts.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));

import "@/lib/i18n";
import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import StatsSection from "@/components/dashboard/StatsSection";
import GuestsSummary from "@/components/guests/GuestsSummary";
import type { GuestView } from "@/lib/types";
import NeedsYou from "@/components/dashboard/NeedsYou";
import StepReview from "@/components/new-event/StepReview";
import DoorView from "@/features/door";
import { featureLabelFits } from "@/features/seating";
import { generateLayout, layoutTablesToPreview } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { noticeForCode } from "@/lib/error-ui";
import { DEFAULT_VENUES } from "@/features/seating";
import type { NewEventFormState } from "@/components/new-event/useNewEventForm";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

const GRAND = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!.theme;
const en = getDict("en");
const ar = getDict("ar");

function providerProps(lang: "en" | "ar", children: React.ReactNode) {
  return { initialLang: lang, initialDict: getDict(lang), children };
}

function seat(id: string, label: string, status: SeatView["status"] = "FREE"): SeatView {
  return {
    id,
    tableId: "t1",
    eventId: "e1",
    label,
    status,
    heldByGuestId: null,
    holdExpiresAt: null,
    bookedByGuestId: null,
    tableLabel: "T-01",
    tableKind: "round",
    tableVip: false,
    tableX: 30,
    tableY: 30,
  };
}

function roundTable(seats: SeatView[]): TableWithSeats {
  return {
    id: "t1",
    eventId: "e1",
    label: "T-01",
    kind: "round",
    x: 30,
    y: 30,
    vip: false,
    seats,
  };
}

// ------------------------------------------------------------------ NIT-1

describe("NIT-1 — feature labels fit their zone at the rendered width", () => {
  it("AUCTION (12% zone) does not fit at a 390px map (~358px) but fits at 560px", () => {
    // The rendered label is uppercased by CSS; the estimate is for
    // the uppercased text at 9px + 0.25em tracking (~61px estimated,
    // 58.2px measured in the browser proof).
    expect(featureLabelFits("Auction", 12, 358)).toBe(false);
    expect(featureLabelFits("Auction", 12, 560)).toBe(true);
  });

  it("the Arabic AUCTION label still fits at phone width", () => {
    // "مزاد" is 4 glyphs with no tracking (RTL neutralises .caps),
    // so the AR map keeps its label where EN hides it.
    expect(featureLabelFits("مزاد", 12, 358)).toBe(true);
  });

  it("SCREEN (40% zone) fits at phone width; TREES (8%) does not", () => {
    expect(featureLabelFits("Screen", 40, 358)).toBe(true);
    // TREES is 8% wide: ~29px at a 358px map, ~45px at 560px — the
    // label (~44px + slack) does not fit at either width under the
    // conservative estimate, so the zone stays a bare marker.
    expect(featureLabelFits("Trees", 8, 358)).toBe(false);
    expect(featureLabelFits("Trees", 8, 560)).toBe(false);
  });

  it("PERFORMANCE FLOOR (20% zone) cannot fit even at the 560px max map width", () => {
    // Named consequence of the specified rule (see MANIFEST.md):
    // "Performance floor" at 9px + tracking is ~146px measured in
    // the browser proof, its zone is 112px at the widest map — so
    // this label never renders under the fit rule. The zone box +
    // aria-label stay, so the meaning is not lost to a screen reader.
    expect(featureLabelFits("Performance floor", 20, 560)).toBe(false);
    expect(featureLabelFits("Performance floor", 20, 358)).toBe(false);
  });

  it("SeatMap at the default (SSR/desktop) width still shows the AUCTION label", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps(
          "en",
          React.createElement(SeatMap, {
            tables: [roundTable([seat("s1", "1"), seat("s2", "2")])],
            theme: GRAND,
            features: [
              { label: "STAGE", x0: 15, x1: 85, y0: 2, y1: 9 },
              { label: "AUCTION", x0: 86, x1: 98, y0: 2, y1: 9 },
            ],
            compact: true,
          }),
        ),
      ),
    );
    expect(html).toContain('data-feature="AUCTION"');
    expect(html).toContain("Auction");
  });
});

// ------------------------------------------------------------------ NIT-3

describe("NIT-3 — danceFloorFix one-tap suggestion on the review screen", () => {
  function reviewForm(over: Partial<NewEventFormState>): NewEventFormState {
    return {
      dict: en,
      lang: "en",
      setStep: () => {},
      parsed: null,
      description: "",
      customPhoto: null,
      customVenueName: "",
      customPreview: [],
      previewTheme: (t: VenueTheme) => t,
      customTheme: GRAND,
      customSeats: 0,
      customLayout: null,
      setCustomLayout: () => {},
      customNotes: [],
      danceFloorFix: null,
      applyDanceFloorFix: () => {},
      finishMapEdit: () => {},
      vision: null,
      spec: { ...DEFAULT_HALL_SPEC },
      changeSpec: () => {},
      specError: false,
      error: null,
      setError: () => {},
      editingMap: false,
      setEditingMap: () => {},
      dark: false,
      ...over,
    } as unknown as NewEventFormState;
  }

  it("a 10-round hall offers the centre-clearing fix with the computed count", () => {
    const made = generateLayout({
      ...DEFAULT_HALL_SPEC,
      roundTables: 10,
      longTables: 0,
      danceFloor: true,
    });
    expect(made.danceFloorFix).toEqual({
      action: "reserve-centre-clearing",
      roundTables: 8,
    });
    const html = renderToStaticMarkup(
      React.createElement(StepReview, {
        form: reviewForm({
          customLayout: made.tables,
          customPreview: layoutTablesToPreview(made.tables),
          customNotes: made.notes,
          danceFloorFix: made.danceFloorFix,
          spec: { ...DEFAULT_HALL_SPEC, roundTables: 10, longTables: 0, danceFloor: true },
        }),
      }),
    );
    expect(html).toContain("Clear the centre so the dance floor fits — 8 tables");
  });

  it("a 14-round hall offers the reduce-to-8 fix", () => {
    const made = generateLayout({
      ...DEFAULT_HALL_SPEC,
      roundTables: 14,
      longTables: 0,
      danceFloor: true,
    });
    expect(made.danceFloorFix).toEqual({
      action: "reduce-round-to-8",
      roundTables: 8,
    });
    const html = renderToStaticMarkup(
      React.createElement(StepReview, {
        form: reviewForm({
          customLayout: made.tables,
          customPreview: layoutTablesToPreview(made.tables),
          customNotes: made.notes,
          danceFloorFix: made.danceFloorFix,
          spec: { ...DEFAULT_HALL_SPEC, roundTables: 14, longTables: 0, danceFloor: true },
        }),
      }),
    );
    expect(html).toContain("Use 8 round tables");
  });

  it("no suggestion when the dance floor fits", () => {
    const made = generateLayout({ ...DEFAULT_HALL_SPEC, danceFloor: true });
    expect(made.danceFloor).toBe(true);
    expect(made.danceFloorFix).toBeNull();
    const html = renderToStaticMarkup(
      React.createElement(StepReview, {
        form: reviewForm({
          customLayout: made.tables,
          customPreview: layoutTablesToPreview(made.tables),
          customNotes: made.notes,
          danceFloorFix: made.danceFloorFix,
        }),
      }),
    );
    expect(html).not.toContain("Clear the centre so the dance floor fits");
    expect(html).not.toContain("Use 8 round tables");
  });

  it("the taken notice exists for the seat the poll stole (NIT-6 companion)", () => {
    // The pointerdown hold lands on the server; when the seat really
    // was taken in the window the hold answers SEAT_UNAVAILABLE,
    // and useInviteFlow shows this notice — never silence.
    const notice = noticeForCode(en, "SEAT_UNAVAILABLE", 409);
    expect(notice.title).toBe(en.seatTakenTitle);
    expect(notice.reason).toBe(en.seatTakenWhy);
  });
});

// ------------------------------------------------------------------ F-2

describe("F-2 — counting units named", () => {
  const stats = {
    invited: 4,
    confirmed: 1,
    declined: 0,
    pending: 3,
    arrived: 0,
    meals: {},
    attendancePct: 0,
    pendingApproval: 0,
    shortfalls: [],
    // Living Demo (020): a real event has no samples.
    sampleGuests: 0,
  };

  it("counts live once in Guests, people and invitations named (EN + AR)", () => {
    // Design transformation B deleted the stat cards that repeated
    // the same people four ways. The one count home is the Guests
    // summary: confirmed PEOPLE lead, waiting/declined people and
    // invitation rows named separately, never mixed. StatsSection
    // is exception-only — silent when nothing is wrong.
    const guests = [
      { status: "CONFIRMED", partySize: 4, approved: true },
      { status: "INVITED", partySize: 3, approved: true },
    ] as unknown as GuestView[];
    const htmlEn = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("en", React.createElement(GuestsSummary, { guests })),
      ),
    );
    expect(htmlEn).toContain("4 people confirmed");
    expect(htmlEn).toContain("3 people");
    expect(htmlEn).toContain("0 people");
    expect(htmlEn).toContain("2 invitations");
    const htmlAr = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("ar", React.createElement(GuestsSummary, { guests })),
      ),
    );
    expect(htmlAr).toContain("4 أشخاص أكّدوا الحضور");
    expect(htmlAr).toContain("3 أشخاص");
    expect(htmlAr).toContain("دعوتان");
    const quiet = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("en", React.createElement(StatsSection, { stats, theme: GRAND })),
      ),
    );
    expect(quiet).toBe("");
    const shortfall = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps(
          "en",
          React.createElement(StatsSection, {
            stats: {
              ...stats,
              shortfalls: [
                { guestId: "g1", guestName: "Sara", partySize: 4, bookedSeats: 2, missing: 2 },
              ],
            },
            theme: GRAND,
          }),
        ),
      ),
    );
    expect(shortfall).toContain("Sara — 2 of 4 seats (2 short)");
  });

  it("\"Needs you\" counts guest rows: 3 guests haven't replied (EN + AR)", () => {
    const props = {
      pendingApproval: 0,
      nonResponders: 3,
      numbersDeadline: null,
      vipUnseated: 0,
      accessRequests: 0,
      theme: GRAND,
    };
    const htmlEn = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("en", React.createElement(NeedsYou, props)),
      ),
    );
    expect(htmlEn).toContain("3 guests haven&#x27;t replied");
    const htmlAr = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("ar", React.createElement(NeedsYou, props)),
      ),
    );
    expect(htmlAr).toContain("3 ضيوف لسه مردّوش");
  });

  it("\"Needs you\" approvals name the unit too", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps(
          "en",
          React.createElement(NeedsYou, {
            pendingApproval: 2,
            nonResponders: 0,
            numbersDeadline: null,
            vipUnseated: 0,
            accessRequests: 0,
            theme: GRAND,
          }),
        ),
      ),
    );
    expect(html).toContain("2 guests waiting for approval");
  });
});

// ------------------------------------------------------------------ jsdom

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
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("NIT-6 — poll mid-tap (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    // SeatMap measures its width with ResizeObserver — jsdom has
    // none, so stub it (the measure falls back to 560).
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    // SeatMap also reads prefers-reduced-motion on mount (DIR's
    // B-PATH effect) — jsdom has no matchMedia, so stub it as
    // "no preference". Same pattern as the ResizeObserver stub.
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
  });

  async function mountMap(
    onSeatClick: (seat: SeatView) => void,
    tables: TableWithSeats[],
  ) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    await act(async () => {
      root!.render(
        React.createElement(
          LanguageProvider,
          providerProps(
            "en",
            React.createElement(SeatMap, {
              tables,
              theme: GRAND,
              onSeatClick,
              compact: true,
            }),
          ),
        ),
      );
    });
    return container;
  }

  function seatButton(c: HTMLDivElement, label: string): HTMLButtonElement {
    const btn = c.querySelector(
      `button[aria-label="T-01, ${label} — Available"]`,
    );
    expect(btn, `no seat button for ${label}`).not.toBeNull();
    return btn as HTMLButtonElement;
  }

  // jsdom 26 has no PointerEvent constructor: dispatch a
  // MouseEvent with the pointerdown/pointerup type instead — React
  // keys on the event type, and the handler only reads e.button.
  function pointerEvent(type: "pointerdown" | "pointerup") {
    return new (jsdomWindow as unknown as { MouseEvent: typeof MouseEvent })
      .MouseEvent(type, { bubbles: true, button: 0 });
  }

  function pointerdown(el: Element) {
    el.dispatchEvent(pointerEvent("pointerdown"));
  }

  it("pointerdown starts the hold and the following click does not fire a second one", async () => {
    const onSeatClick = vi.fn();
    const c = await mountMap(onSeatClick, [roundTable([seat("s1", "1"), seat("s2", "2")])]);
    const btn = seatButton(c, "1");
    await act(async () => {
      pointerdown(btn);
    });
    expect(onSeatClick).toHaveBeenCalledTimes(1);
    expect(onSeatClick).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
    await act(async () => {
      btn.click();
    });
    expect(onSeatClick).toHaveBeenCalledTimes(1);
  });

  it("a click with no pointerdown still fires once (keyboard / assistive tech)", async () => {
    const onSeatClick = vi.fn();
    const c = await mountMap(onSeatClick, [roundTable([seat("s1", "1"), seat("s2", "2")])]);
    const btn = seatButton(c, "2");
    await act(async () => {
      btn.click();
    });
    expect(onSeatClick).toHaveBeenCalledTimes(1);
    expect(onSeatClick).toHaveBeenCalledWith(expect.objectContaining({ id: "s2" }));
  });

  it("after pointerup + a tick, a later click is a new tap, not a swallowed one", async () => {
    const onSeatClick = vi.fn();
    const c = await mountMap(onSeatClick, [roundTable([seat("s1", "1")])]);
    const btn = seatButton(c, "1");
    await act(async () => {
      pointerdown(btn);
      btn.dispatchEvent(pointerEvent("pointerup"));
    });
    expect(onSeatClick).toHaveBeenCalledTimes(1);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await act(async () => {
      btn.click();
    });
    expect(onSeatClick).toHaveBeenCalledTimes(2);
  });

  it("a seat that flips to BOOKED after pointerdown keeps the hold that already started", async () => {
    const onSeatClick = vi.fn();
    const tables = [roundTable([seat("s1", "1"), seat("s2", "2")])];
    const c = await mountMap(onSeatClick, tables);
    const btn = seatButton(c, "1");
    // The guest's finger is down; the 3 s poll lands in the same
    // window and the seat flips to BOOKED — the button becomes
    // disabled in place and the click is suppressed. The hold
    // started at pointerdown must survive the flip.
    await act(async () => {
      pointerdown(btn);
    });
    expect(onSeatClick).toHaveBeenCalledTimes(1);
    await act(async () => {
      root!.render(
        React.createElement(
          LanguageProvider,
          providerProps(
            "en",
            React.createElement(SeatMap, {
              tables: [roundTable([seat("s1", "1", "BOOKED"), seat("s2", "2")])],
              theme: GRAND,
              onSeatClick,
              compact: true,
            }),
          ),
        ),
      );
    });
    const flipped = c.querySelector(
      'button[aria-label="T-01, 1 — Booked"]',
    ) as HTMLButtonElement;
    expect(flipped).not.toBeNull();
    expect(flipped.disabled).toBe(true);
    await act(async () => {
      flipped.click();
    });
    expect(onSeatClick).toHaveBeenCalledTimes(1);
  });
});

describe.skipIf(!HAS_JSDOM)("F-3 — door search reason line (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    window.sessionStorage.setItem("seat-invitation:door-credential:evt-door", "test-door-credential");
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    // Door meta: no PIN set, so the door unlocks on the meta load.
    // Every other door fetch answers empty-ok (pending/sync polls).
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u === "/api/events/evt-door") {
          return {
            ok: true,
            json: async () => ({
              event: {
                name: "Meridian Dinner",
                date: new Date(Date.now() + 86400000).toISOString(),
                mealOptions: [],
                mealOptionsAr: [],
                doorMode: "qr",
                doorPinSet: false,
              },
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
  });

  async function mountDoor() {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    await act(async () => {
      root!.render(
        React.createElement(
          LanguageProvider,
          providerProps("en", React.createElement(DoorView, { eventId: "evt-door" })),
        ),
      );
    });
    // Let the meta load + unlock land.
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      if (container.textContent?.includes("Type a name or entry code to search.")) break;
    }
    return container;
  }

  function setInputValue(el: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    el.dispatchEvent(
      new (jsdomWindow as unknown as { Event: typeof Event }).Event("input", {
        bubbles: true,
      }),
    );
  }

  it("empty search → button disabled + reason line; typing clears it", async () => {
    const c = await mountDoor();
    expect(c.textContent).toContain("Type a name or entry code to search.");
    const searchButton = [...c.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Search by name or entry code"),
    );
    expect(searchButton, "no door search button").toBeDefined();
    expect(searchButton!.disabled).toBe(true);
    // The search input is the one in the search button's section —
    // the door also has a scan (entry-code) input above it.
    const input = searchButton!
      .closest("section")!
      .querySelector("input") as HTMLInputElement;
    await act(async () => {
      setInputValue(input, "Aya");
    });
    expect(c.textContent).not.toContain("Type a name or entry code to search.");
    expect(searchButton!.disabled).toBe(false);
  });
});
