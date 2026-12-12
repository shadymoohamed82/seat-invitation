/**
 * DF-77 — "See my table in 3D" unreachable for a party-of-1 guest
 * (FDE rehearsal 2026-12-06, live on db53bcb4).
 *
 * The defect: the hold card's "See my table in 3D" button lives on
 * the map step, but a party-of-1 guest never sees the hold card —
 * one tap holds their only seat and the flow auto-advances straight
 * to the confirm step. The solo guest is the most common
 * company-dinner guest, so the most common guest never saw 3D.
 *
 * The fix: the confirm step carries the same button (same dict key,
 * same style), under the held seat. Tapping it opens the same 3D
 * view (Hall3DView — 15 s timeout + retry, reduced-motion camera
 * jump) focused on the held/reserved table; its back button reads
 * "Back to confirm" (new dict key, EN+AR). The hold-card button is
 * untouched for parties of 2+.
 *
 * WHAT THIS FILE PROVES (node, no DOM — renderToStaticMarkup):
 * - the new backToConfirm key exists in both languages, exact copy,
 *   pure Arabic;
 * - the shared WebGL probe answers from the canvas (present /
 *   absent / no document at all);
 * - the confirm step shows "See my table in 3D" exactly once for a
 *   party of 1 AND for a party of 2, in EN and in AR (no duplicate
 *   button on the screen), and does NOT mount the 3D view until
 *   tapped (no loading skeleton in the initial HTML);
 * - with no WebGL there is no button — the reason line shows
 *   instead, exactly as on the map step;
 * - Hall3DView's back button uses the passed label, and defaults to
 *   "Back to the map" (the map step is unchanged).
 *
 * WHAT IT CANNOT PROVE: the tap itself opening the 3D scene, the
 * hold-card button on the map step (its availability flag is set by
 * an effect, which never runs under renderToStaticMarkup), and the
 * party-of-1 auto-advance — those are proven by the screens harness
 * (scripts/verify-screens.ts --guest, DF-77 block in guestWalk),
 * which walks a real party-of-1 and a real party-of-2 at 390px.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Same pattern as tests/door-mode-confirm-line.test.ts:
// LanguageProvider calls useRouter, so the router is mocked;
// renderToStaticMarkup runs no effects, so no document/cookie
// access happens — except the WebGL probe, which is stubbed per
// test below (a lazy useState initializer runs during render).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement), so rendering them needs React on
// the global object — same as tests/checkin-camera.test.ts does.
Object.assign(globalThis, { React });

import { LanguageProvider } from "@/components/LanguageProvider";
import ConfirmStep from "@/components/invite/ConfirmStep";
import Hall3DView from "@/components/hall3d/Hall3DView";
import { dicts } from "@/lib/i18n";
import { hasWebGL } from "@/features/seating";
import type {
  Event,
  Guest,
  TableWithSeats,
  VenueTheme,
} from "@/lib/types";

const LATIN = /[A-Za-z]/;

const themeFixture: VenueTheme = {
  bg: "#000000",
  surface: "#111111",
  ink: "#ffffff",
  muted: "#999999",
  gold: "#C9A227",
  goldDeep: "#8a6d1b",
  burgundy: "#6D1A2D",
};

function guestFixture(partySize: number): Guest {
  return {
    id: "g1",
    eventId: "demo-meridian-labs-annual-dinner",
    name: "Proof Guest",
    partySize,
    token: "tok",
    entryCode: "QW-XXXX-XX",
    status: "INVITED",
    meal: null,
    note: null,
    mode: "choose",
    isVip: false,
    source: "private",
    approved: true,
    reminderSentAt: null,
    checkedInAt: null,
  } as unknown as Guest;
}

const eventFixture: Event = {
  id: "demo-meridian-labs-annual-dinner",
  name: "Meridian Labs Annual Dinner",
  date: "2027-06-12T19:00:00.000Z",
  venueId: "grand-hall",
  linkMode: "private",
  generalOpen: false,
  seatCap: null,
  mealOptions: ["Chicken", "Vegetarian"],
  mealOptionsAr: ["", ""],
  inviteText: null,
  themeOverride: null,
  customQuestions: [],
  doorMode: "qr",
} as unknown as Event;

// One round table with the guest's held seat — the 3D view's
// tables prop. The confirm step only passes it through (the view
// mounts on tap, which never happens under renderToStaticMarkup),
// so the shape is what matters, not the seat states.
const tablesFixture = [
  {
    id: "t1",
    label: "T-06",
    kind: "round",
    x: 30,
    y: 20,
    displayName: "Table 6",
    seats: [
      {
        id: "s1",
        label: "3",
        status: "HELD",
        heldByGuestId: "g1",
        tableId: "t1",
        tableLabel: "T-06",
        holdExpiresAt: null,
      },
    ],
  },
] as unknown as TableWithSeats[];

/** The WebGL probe reads document.createElement("canvas") — stub it
 *  per test: a context object = a 3D-capable device, null = no WebGL. */
function stubWebGL(present: boolean): void {
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => (present ? {} : null),
    }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function countOccurrences(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

function renderConfirm(opts: {
  lang: "en" | "ar";
  partySize: number;
  heldCount: number;
  seatsSummary: string;
}): string {
  const noop = () => {};
  // React escapes ' as &#x27; in server HTML; decode the entities the
  // assertions look for so the test checks the words, not the encoding.
  const decode = (html: string): string =>
    html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return decode(
    renderToStaticMarkup(
      React.createElement(LanguageProvider, {
        initialLang: opts.lang,
        initialDict: dicts[opts.lang],
        children: React.createElement(ConfirmStep, {
          event: eventFixture,
          guest: guestFixture(opts.partySize),
          theme: themeFixture,
          seatsSummary: opts.seatsSummary,
          holdExpiresAt: null,
          heldCount: opts.heldCount,
          tables: tablesFixture,
          myHeldIds: new Set<string>(["s1"]),
          focusTableLabel: "T-06",
          meal: "Chicken",
          note: "",
          busy: false,
          notice: null,
          answers: {},
          partyComing: null,
          accessRequest: null,
          onAnswers: noop,
          onPartyComing: noop,
          onMeal: noop,
          onNote: noop,
          onAccessRequest: noop,
          onConfirm: noop,
          onChangeSeat: noop,
          onHoldExpired: noop,
          onDismissNotice: noop,
          hasSeating: true,
        }),
      }),
    ),
  );
}

function render3DView(backLabel?: string): string {
  const noop = () => {};
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: "en",
      initialDict: dicts.en,
      children: React.createElement(Hall3DView, {
        tables: tablesFixture,
        theme: themeFixture,
        mySeatIds: new Set<string>(["s1"]),
        initialFocusLabel: "T-06",
        ...(backLabel !== undefined ? { backLabel } : {}),
        onBackToMap: noop,
        onLoadFailed: noop,
      }),
    }),
  );
}

describe("DF-77 — dictionary", () => {
  it("backToConfirm exists in both languages, exact copy, pure Arabic", () => {
    expect(dicts.en.backToConfirm).toBe("Back to confirm");
    expect(dicts.ar.backToConfirm).toBe("ارجع للتأكيد");
    expect(LATIN.test(dicts.ar.backToConfirm)).toBe(false);
  });
});

describe("DF-77 — the shared WebGL probe", () => {
  it("answers true when the canvas offers a context, false when it offers none", () => {
    stubWebGL(true);
    expect(hasWebGL()).toBe(true);
    stubWebGL(false);
    expect(hasWebGL()).toBe(false);
  });

  it("answers false with no document at all (node / SSR) instead of throwing", () => {
    expect(hasWebGL()).toBe(false);
  });
});

describe("DF-77 — the confirm step carries the 3D button", () => {
  it("party-of-1: 'See my table in 3D' appears exactly once (EN)", () => {
    stubWebGL(true);
    const html = renderConfirm({
      lang: "en",
      partySize: 1,
      heldCount: 1,
      seatsSummary: "T-06 · 3",
    });
    expect(countOccurrences(html, dicts.en.viewMyTable3D)).toBe(1);
    // The 3D view itself is not mounted until the tap — no loading
    // skeleton, no scene, on the initial confirm screen.
    expect(html).not.toContain(dicts.en.threeDLoading);
    expect(html).not.toContain(dicts.en.threeDUnavailable);
    expect(html).not.toContain(dicts.en.threeDLoadFailed);
  });

  it("party-of-1: the same button in Arabic, pure-Arabic label, exactly once", () => {
    stubWebGL(true);
    const html = renderConfirm({
      lang: "ar",
      partySize: 1,
      heldCount: 1,
      seatsSummary: "T-06 · 3",
    });
    expect(countOccurrences(html, dicts.ar.viewMyTable3D)).toBe(1);
    expect(dicts.ar.viewMyTable3D).toContain("ثلاثية الأبعاد");
    expect(html).not.toContain(dicts.ar.threeDLoading);
  });

  it("party-of-2: the confirm step shows the button exactly once too — one button per screen, never two", () => {
    stubWebGL(true);
    const html = renderConfirm({
      lang: "en",
      partySize: 2,
      heldCount: 2,
      seatsSummary: "T-06 · 3, T-06 · 4",
    });
    expect(countOccurrences(html, dicts.en.viewMyTable3D)).toBe(1);
    // The confirm form is intact underneath: meal cards, confirm
    // button, change-seat link — the button is an addition, not a
    // replacement.
    expect(html).toContain(dicts.en.confirmBooking);
    expect(html).toContain(dicts.en.changeSeat);
  });

  it("no WebGL: no button — the reason line shows instead, exactly as on the map step", () => {
    stubWebGL(false);
    const html = renderConfirm({
      lang: "en",
      partySize: 1,
      heldCount: 1,
      seatsSummary: "T-06 · 3",
    });
    expect(html).not.toContain(dicts.en.viewMyTable3D);
    expect(html).toContain(dicts.en.threeDUnavailable);
    expect(html).not.toContain(dicts.en.threeDLoadFailed);
  });
});

describe("DF-77 — the 3D view's back button", () => {
  it("reads 'Back to confirm' when given backLabel", () => {
    const html = render3DView(dicts.en.backToConfirm);
    expect(html).toContain(dicts.en.backToConfirm);
    expect(html).not.toContain(dicts.en.backToMap);
  });

  it("defaults to 'Back to the map' — the map step is unchanged", () => {
    const html = render3DView();
    expect(html).toContain(dicts.en.backToMap);
    expect(html).not.toContain(dicts.en.backToConfirm);
  });
});
