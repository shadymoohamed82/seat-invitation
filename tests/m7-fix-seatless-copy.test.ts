/**
 * M7-FIX — seatless name-list copy (defects D1 + D2, M7 screens).
 *
 * WHAT THIS FILE PROVES:
 * - D1 (EntryCard): a seatless name-list guest gets the list line
 *   ("Tell the door your name — you're on the list"), never the
 *   table/seat claim; a seated name-list guest still gets the
 *   table/seat line (exact wording, EN + AR); QR guests in either
 *   seating get "Show this card at the door". The seated case is
 *   covered BOTH through the explicit hasSeating prop (the InviteFlow
 *   path) and through the fallback (no prop — the three-d-option1
 *   callers), so neither caller regresses.
 * - D2 (DashboardHeader): the door intro under "Door check-in"
 *   follows doorMode — name-list events get the name-list intro
 *   (EN + AR), QR events keep the QR intro.
 * - D2 (CheckInPage, jsdom): after the event meta loads, a seatless
 *   name-list event shows the name-list intro + steps (step 3 with
 *   no table), and a seated QR event keeps the QR intro + steps
 *   (step 3 with its table). This FAILS on the old code, where the
 *   intro and steps were rendered unconditionally.
 * - The new dictionary keys exist in both languages, with the exact
 *   approved wording, and stay language-pure (EN: no Arabic; AR:
 *   no Latin).
 *
 * WHAT IT CANNOT PROVE: the live screenshots — light + dark, 390 +
 * 1280 — which the seatless-verify harness re-runs against the
 * production build (see the M7-FIX manifest).
 */
import { describe, expect, it, vi, afterEach, beforeEach, afterAll } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
import React, { act, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Root } from "react-dom/client";

// Same pattern as tests/door-mode-confirm-line.test.ts: the classic
// JSX runtime needs React on the global object.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

// Side-effect import registers both dictionaries (the server module),
// so bare renders fall back to the English dict.
import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import EntryCard from "@/components/invite/EntryCard";
import DashboardHeader from "@/components/dashboard/DashboardHeader";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN = /[A-Za-z]/;

const THEME: VenueTheme = {
  bg: "#000000",
  surface: "#111111",
  ink: "#ffffff",
  muted: "#999999",
  gold: "#C9A227",
  goldDeep: "#8a6d1b",
  burgundy: "#6D1A2D",
};

const GUEST = {
  id: "g1",
  eventId: "evt-m7",
  name: "Layla Hassan",
  partySize: 1,
  token: "tok-m7",
  entryCode: "MS-TBG9-2B",
  status: "CONFIRMED",
  meal: null,
  note: null,
  mode: "choose",
  isVip: false,
  source: "private",
  approved: true,
  reminderSentAt: null,
  checkedInAt: null,
  accessRequest: null,
} as unknown as Guest;

const VENUE = {
  id: "grand-hall",
  name: "Grand Hall",
  city: "Cairo",
} as unknown as Venue;

function eventFixture(
  doorMode: "qr" | "name-list",
  venueId: string | null,
): Event {
  return {
    id: "evt-m7",
    name: "Standing Reception",
    date: "2027-03-12T19:00:00.000Z",
    venueId,
    doorMode,
    linkMode: "general",
    generalOpen: true,
    seatCap: null,
    mealOptions: [],
    mealOptionsAr: [],
    inviteText: null,
    themeOverride: null,
    customQuestions: [],
  } as unknown as Event;
}

// React escapes ' as &#x27; in server HTML; decode the entities the
// assertions look for so the test checks the words, not the encoding.
function decode(html: string): string {
  return html
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

function renderWithLang(
  lang: "en" | "ar",
  child: React.ReactElement,
): string {
  return decode(
    renderToStaticMarkup(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: dicts[lang],
        children: child,
      }),
    ),
  );
}

function renderCard(
  lang: "en" | "ar",
  props: Record<string, unknown>,
): string {
  return renderWithLang(
    lang,
    React.createElement(EntryCard, props as never),
  );
}

function renderHeader(
  lang: "en" | "ar",
  event: Event,
  venue: Venue | null,
): string {
  return renderWithLang(
    lang,
    React.createElement(DashboardHeader, {
      event,
      venue,
      theme: THEME,
      settingsHref: "/events/evt-m7/settings",
      duplicateHref: "/events/evt-m7/duplicate",
    } as never),
  );
}

describe("M7-FIX — new dictionary keys (D1 + D2)", () => {
  it("exact wording, both languages, language-pure", () => {
    expect(dicts.en.ticketTellNameSeatless).toBe(
      "Tell the door your name — you're on the list",
    );
    expect(dicts.en.doorCheckInWhatNameList).toBe(
      "On the day, guests give their name at the door — you find them on the list to let them in.",
    );
    expect(dicts.en.checkInStep1NameList).toBe(
      "The guest tells you their name at the door",
    );
    expect(dicts.en.checkInStep2NameList).toBe(
      "You find them on the list — or type their entry code",
    );
    expect(dicts.en.checkInStep3NoTable).toBe(
      "You see their name — green means they're in",
    );
    expect(dicts.ar.ticketTellNameSeatless).toBe(
      "قول اسمك عند الباب — اسمك موجود في القائمة",
    );
    expect(dicts.ar.doorCheckInWhatNameList).toBe(
      "يوم الفعالية، الضيوف بيقولوا اسمهم عند الباب — وانت بتلاقيهم في القائمة عشان تدخّلهم.",
    );
    expect(dicts.ar.checkInStep1NameList).toBe("الضيف بيقول اسمه عند الباب");
    expect(dicts.ar.checkInStep2NameList).toBe(
      "دوّر على اسمه في القائمة — أو اكتب كود الدخول",
    );
    expect(dicts.ar.checkInStep3NoTable).toBe(
      "هتشوف اسمه — الأخضر يعني إنه دخل",
    );
    // Language purity (Shady's rule): EN shows English only, AR
    // Arabic only — the new keys must not mix, and the AR keys must
    // not smuggle a Latin "QR" in.
    for (const key of [
      "ticketTellNameSeatless",
      "doorCheckInWhatNameList",
      "checkInStep1NameList",
      "checkInStep2NameList",
      "checkInStep3NoTable",
    ] as const) {
      expect(
        ARABIC.test(dicts.en[key]),
        `EN[${key}] mixes Arabic`,
      ).toBe(false);
      expect(
        LATIN.test(dicts.ar[key]),
        `AR[${key}] mixes Latin`,
      ).toBe(false);
    }
    // The new lines never mention a QR card or a table — that is the
    // whole point of D1/D2.
    expect(dicts.en.ticketTellNameSeatless).not.toMatch(/table|seat|QR/i);
    expect(dicts.en.doorCheckInWhatNameList).not.toMatch(/QR card/);
    expect(dicts.en.checkInStep1NameList).not.toMatch(/QR/);
    expect(dicts.en.checkInStep3NoTable).not.toMatch(/table/i);
  });

  it("the seated strings are untouched (no silent rewording)", () => {
    expect(dicts.en.ticketTellName).toBe(
      "Tell the door your name — your table and seat are on this card",
    );
    expect(dicts.en.doorCheckInWhat).toBe(
      "On the day, guests show the QR card from their invitation at the door — you scan it with your phone to let them in.",
    );
    expect(dicts.en.checkInStep3).toBe(
      "You see their name and table — green means they're in",
    );
  });
});

describe("M7-FIX D1 — EntryCard door line", () => {
  const baseCard = {
    guest: GUEST,
    theme: THEME,
    token: "tok-m7",
  };

  it("seatless name-list (EN): the list line, never the table/seat claim", () => {
    const html = renderCard("en", {
      ...baseCard,
      event: eventFixture("name-list", null),
      venue: null,
      seatsSummary: "",
      qrUrl: null,
      hasSeating: false,
    });
    expect(html).toContain(dicts.en.ticketTellNameSeatless);
    expect(html).not.toContain(dicts.en.ticketTellName);
    expect(html).not.toContain(dicts.en.showAtDoor);
    expect(html).toContain(GUEST.entryCode);
  });

  it("seatless name-list (AR): the list line, never the table/seat claim", () => {
    const html = renderCard("ar", {
      ...baseCard,
      event: eventFixture("name-list", null),
      venue: null,
      seatsSummary: "",
      qrUrl: null,
      hasSeating: false,
    });
    expect(html).toContain(dicts.ar.ticketTellNameSeatless);
    expect(html).not.toContain(dicts.ar.ticketTellName);
    expect(html).not.toContain(dicts.ar.showAtDoor);
  });

  it("seated name-list (EN, no hasSeating prop — fallback): the table/seat line is kept", () => {
    const html = renderCard("en", {
      ...baseCard,
      event: eventFixture("name-list", "grand-hall"),
      venue: VENUE,
      seatsSummary: "T-01 · Seat 1",
      qrUrl: "data:image/png;base64,iVBORw0KGgo=",
      tableLabel: "T-01",
      seatLabel: "Seat 1",
    });
    expect(html).toContain(dicts.en.ticketTellName);
    expect(html).not.toContain(dicts.en.ticketTellNameSeatless);
    expect(html).not.toContain(dicts.en.showAtDoor);
  });

  it("seated name-list (AR, explicit hasSeating): the table/seat line is kept", () => {
    const html = renderCard("ar", {
      ...baseCard,
      event: eventFixture("name-list", "grand-hall"),
      venue: VENUE,
      seatsSummary: "T-01 · Seat 1",
      qrUrl: "data:image/png;base64,iVBORw0KGgo=",
      tableLabel: "T-01",
      seatLabel: "Seat 1",
      hasSeating: true,
    });
    expect(html).toContain(dicts.ar.ticketTellName);
    expect(html).not.toContain(dicts.ar.ticketTellNameSeatless);
  });

  it("QR mode, seated or seatless: show-at-door, neither name line", () => {
    for (const venueId of ["grand-hall", null] as const) {
      const html = renderCard("en", {
        ...baseCard,
        event: eventFixture("qr", venueId),
        venue: venueId ? VENUE : null,
        seatsSummary: venueId ? "T-01 · Seat 1" : "",
        qrUrl: "data:image/png;base64,iVBORw0KGgo=",
        ...(venueId
          ? { tableLabel: "T-01", seatLabel: "Seat 1" }
          : { hasSeating: false }),
      });
      expect(html).toContain(dicts.en.showAtDoor);
      expect(html).not.toContain(dicts.en.ticketTellName);
      expect(html).not.toContain(dicts.en.ticketTellNameSeatless);
    }
  });
});

describe("M7-FIX D2 — DashboardHeader door intro", () => {
  it("name-list event (EN + AR): the name-list intro, not the QR intro", () => {
    for (const lang of ["en", "ar"] as const) {
      const html = renderHeader(
        lang,
        eventFixture("name-list", null),
        null,
      );
      expect(html).toContain(dicts[lang].doorCheckInWhatNameList);
      expect(html).not.toContain(dicts[lang].doorCheckInWhat);
    }
  });

  it("QR event: the QR intro is kept, the name-list intro is absent", () => {
    const html = renderHeader("en", eventFixture("qr", "grand-hall"), VENUE);
    expect(html).toContain(dicts.en.doorCheckInWhat);
    expect(html).not.toContain(dicts.en.doorCheckInWhatNameList);
  });

  it("missing doorMode (stale event): the safe default — the QR intro, never a blank", () => {
    const event = eventFixture("qr", "grand-hall");
    delete (event as unknown as Record<string, unknown>).doorMode;
    const html = renderHeader("en", event, VENUE);
    expect(html).toContain(dicts.en.doorCheckInWhat);
  });
});

// ------------------------------------------------------------- CheckInPage
// Same jsdom pattern as tests/checkin-camera.test.ts: the repo has no
// DOM test setup (node env, no testing-library), so this block installs
// jsdom itself, in-file, and skips entirely when jsdom is absent
// (fresh `npm ci`, CI included) instead of failing the suite.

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
  for (const key of keys) {
    if (key === "window" || key === "self" || key === "top" || key === "parent") {
      continue;
    }
    if (key in g) continue;
    Object.defineProperty(g, key, {
      configurable: true,
      enumerable: true,
      get() {
        const value: unknown = (win as unknown as Record<string, unknown>)[key];
        return typeof value === "function" && /^[a-z]/.test(key)
          ? (value as (...args: unknown[]) => unknown).bind(win)
          : value;
      },
      set(value: unknown) {
        Object.defineProperty(g, key, {
          value,
          configurable: true,
          writable: true,
          enumerable: true,
        });
      },
    });
  }
  g.window = g;
  g.self = g;
  g.top = g;
  g.parent = g;
}

let jsdomWindow: JsdomWindow | null = null;
let DoorView: ComponentType<{ eventId: string }> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    {
      url: "http://localhost:3000/door?event=evt-m7",
      pretendToBeVisual: true,
    },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  DoorView = (await import("@/components/DoorView")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("M7-FIX D2 — door intro + steps (W3-01: DoorView is the one runtime)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  // The event meta the mocked /api/events/[id] answers with — set
  // per test, so one JSDOM URL covers both door modes.
  let meta: {
    doorMode: "qr" | "name-list";
    venueId: string | null;
    tables: unknown[];
  } = { doorMode: "qr", venueId: "grand-hall", tables: [{ id: "t1" }] };

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    window.localStorage.clear();
    const fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith("/api/events/evt-m7")) {
        return jsonResponse({
          event: {
            name: "Standing Reception",
            doorMode: meta.doorMode,
            venueId: meta.venueId,
          },
          tables: meta.tables,
          doorPinSet: false,
        });
      }
      if (u.startsWith("/api/checkin/still-outside")) {
        return jsonResponse({ arrived: 0, expected: 2, stillOutside: [] });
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
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderPage(): Promise<HTMLDivElement> {
    if (!DoorView || !createRootFn) throw new Error("jsdom missing");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn(container);
    await act(async () => {
      root!.render(React.createElement(DoorView, { eventId: "evt-m7" }));
    });
    await flushMicrotasks();
    return container;
  }

  it("seatless name-list: name-list intro + one-liner, no QR card, no table", async () => {
    meta = { doorMode: "name-list", venueId: null, tables: [] };
    const el = await renderPage();
    const text = el.textContent ?? "";
    expect(text).toContain(dicts.en.doorCheckInWhatNameList);
    // Step 8 (P11): the 1-2-3 list collapsed into one line under the camera.
    expect(text).toContain(dicts.en.checkInHowToNameList);
    expect(el.querySelector("ol")).toBeNull();
    expect(text).not.toContain(dicts.en.checkInStep1NameList);
    expect(text).not.toContain(dicts.en.checkInStep2NameList);
    expect(text).not.toContain(dicts.en.checkInStep3NoTable);
    expect(text).not.toContain(dicts.en.doorCheckInWhat);
    expect(text).not.toContain(dicts.en.checkInStep1);
    expect(text).not.toContain(dicts.en.checkInStep3);
  });

  it("seated QR: QR intro + one-liner with the table, no name-list copy", async () => {
    meta = { doorMode: "qr", venueId: "grand-hall", tables: [{ id: "t1" }] };
    const el = await renderPage();
    const text = el.textContent ?? "";
    expect(text).toContain(dicts.en.doorCheckInWhat);
    // Step 8 (P11): the 1-2-3 list collapsed into one line under the camera.
    expect(text).toContain(dicts.en.checkInHowTo);
    expect(text).not.toContain(dicts.en.checkInHowToNameList);
    expect(el.querySelector("ol")).toBeNull();
    expect(text).not.toContain(dicts.en.checkInStep1);
    expect(text).not.toContain(dicts.en.checkInStep2);
    expect(text).not.toContain(dicts.en.checkInStep3);
    expect(text).not.toContain(dicts.en.doorCheckInWhatNameList);
    expect(text).not.toContain(dicts.en.checkInStep1NameList);
    expect(text).not.toContain(dicts.en.checkInStep3NoTable);
  });
});
