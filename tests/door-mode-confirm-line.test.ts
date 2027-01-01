/**
 * Door mode — confirm-screen line (full-team round, Phase 2,
 * design-door-mode §2, Shady-approved 2026-12-05 16:48 EET).
 *
 * WHAT THIS FILE PROVES (node, no DOM — renderToStaticMarkup):
 * - doorMode 'qr' shows the QR line (EN + AR);
 * - doorMode 'name-list' shows the name line (EN + AR);
 * - a payload MISSING doorMode shows the QR line — the design's
 *   default is 'qr', and a wrong default must cost convenience,
 *   never security (an event created before the field existed, or
 *   a stale cached payload, reads this way);
 * - an UNKNOWN doorMode value also shows the QR line (defensive
 *   default — never a blank line, never a crash);
 * - the two lines are the design's exact wording, in both languages.
 *
 * WHAT IT CANNOT PROVE: the live screenshots — the QR line (the
 * default) and the name-list line both need the Playwright run
 * against a local scratch server (a name-list event is now
 * creatable, since the payload carries doorMode).
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Same pattern as tests/new-event-split.test.ts: LanguageProvider
// calls useRouter, so the router is mocked; renderToStaticMarkup
// runs no effects, so no document/cookie access happens.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement), so rendering them needs React on
// the global object — same as tests/checkin-camera.test.ts does.
Object.assign(globalThis, { React });

import { LanguageProvider } from "@/components/LanguageProvider";
import ConfirmStep from "@/components/invite/ConfirmStep";
import { dicts } from "@/lib/i18n";
import type { Event, Guest, VenueTheme } from "@/lib/types";

const themeFixture: VenueTheme = {
  bg: "#000000",
  surface: "#111111",
  ink: "#ffffff",
  muted: "#999999",
  gold: "#C9A227",
  goldDeep: "#8a6d1b",
  burgundy: "#6D1A2D",
};

const guestFixture = {
  id: "g1",
  eventId: "demo-meridian-labs-annual-dinner",
  name: "Proof Guest",
  partySize: 1,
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

function eventFixture(doorMode?: unknown): Event {
  const base = {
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
  } as unknown as Record<string, unknown>;
  // The field is doorMode (camelCase) on the Event type; the DB
  // column is door_mode. An omitted field = the "missing" case
  // (an event created before the field existed).
  if (doorMode !== undefined) base.doorMode = doorMode;
  return base as unknown as Event;
}

function renderConfirm(event: Event, lang: "en" | "ar"): string {
  const noop = () => {};
  // React escapes ' as &#x27; in server HTML; decode the entities the
  // assertions look for so the test checks the words, not the encoding.
  const decode = (html: string): string =>
    html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  // React.createElement, not JSX — this is a .ts file, same as
  // tests/loading-hygiene.test.ts.
  return decode(
    renderToStaticMarkup(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: dicts[lang],
        children: React.createElement(ConfirmStep, {
          event,
          guest: guestFixture,
          theme: themeFixture,
          seatsSummary: "Table 6 · Seat 3",
          holdExpiresAt: null,
          heldCount: 1,
          tables: [],
          myHeldIds: new Set<string>(),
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

describe("door mode — confirm-screen line", () => {
  it("QR mode shows the QR line in English", () => {
    const html = renderConfirm(eventFixture("qr"), "en");
    expect(html).toContain(dicts.en.confirmDoorQr);
    expect(html).toContain("After you confirm"); // WorldClass39: no success claim before server truth
    expect(html).not.toContain(dicts.en.confirmDoorNameList);
  });

  it("name-list mode shows the name line in English", () => {
    const html = renderConfirm(eventFixture("name-list"), "en");
    expect(html).toContain(dicts.en.confirmDoorNameList);
    expect(html).toContain("just give your name at the door");
    expect(html).not.toContain(dicts.en.confirmDoorQr);
  });

  it("a payload missing doorMode shows the QR line (the safe default)", () => {
    const html = renderConfirm(eventFixture(), "en");
    expect(html).toContain(dicts.en.confirmDoorQr);
    expect(html).not.toContain(dicts.en.confirmDoorNameList);
  });

  it("an unknown doorMode value shows the QR line, never a blank", () => {
    const html = renderConfirm(eventFixture("carrier-pigeon"), "en");
    expect(html).toContain(dicts.en.confirmDoorQr);
    expect(html).not.toContain(dicts.en.confirmDoorNameList);
  });

  it("name-list mode shows the name line in Arabic", () => {
    const html = renderConfirm(eventFixture("name-list"), "ar");
    expect(html).toContain(dicts.ar.confirmDoorNameList);
    expect(html).toContain("بعد التأكيد، اذكروا اسمكم عند الباب");
    expect(html).not.toContain(dicts.ar.confirmDoorQr);
  });

  it("QR mode shows the QR line in Arabic", () => {
    const html = renderConfirm(eventFixture("qr"), "ar");
    expect(html).toContain(dicts.ar.confirmDoorQr);
    expect(html).toContain("بعد التأكيد هتبقى بطاقة الدخول جاهزة");
    expect(html).not.toContain(dicts.ar.confirmDoorNameList);
  });
});
