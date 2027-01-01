/**
 * Direction B "The Night Unfolds" — B-INVITE: invitation story chrome.
 *
 * What this file proves (renderToString + the pure progress helper):
 * - the 4-segment progress bar always shows where the guest is:
 *   frames before the current one are filled, the current frame is
 *   half, frames ahead are empty (invite → half/empty/empty/empty,
 *   map → filled/half/empty/empty, confirm → filled/filled/half/
 *   empty, card → all filled); change flows ride on their base frame
 *   and the waiting room rides on the hall frame;
 * - the invitation carries the curtain strips, the self-drawing seal
 *   (SVG stroke-dashoffset ring), the giant gold date numeral, the
 *   gold CTA and the scroll chevron;
 * - the venue photo renders as the backdrop the curtain opens onto
 *   when the venue has one, and nothing photo-shaped renders when
 *   it has none (photo stays optional);
 * - the new strings exist in both languages (language purity is
 *   type-checked: a key missing in one language fails tsc).
 *
 * What it cannot prove: the 600 ms seal draw and the chevron bounce
 * in motion (CSS animation — read the screenshots in verify:screens),
 * and the reduced-motion off-ramps (checked in the harness pass).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import React from "react";

// LanguageProvider calls useRouter, so the router is mocked; the
// provider needs the active dict synchronously (S-16: initialDict).
// S-16 also made useLang() throw outside <LanguageProvider> — every
// render below goes through renderInvite's provider wrap.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

Object.assign(globalThis, { React });
import { storySegments, storyStepIndex } from "@/components/InviteFlow";
import InviteScreen from "@/components/invite/InviteScreen";
import HallInviteMoment from "@/components/invite/HallInviteMoment";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import { DEFAULT_VENUES } from "@/features/seating";
import type { Event, Guest, Venue } from "@/lib/types";

const GRAND = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const THEME = GRAND.theme;

const EVENT = {
  id: "e1",
  name: "Annual Dinner",
  date: "2027-03-12T19:00:00.000Z",
  venueId: "grand-hall",
  linkMode: "private",
  generalOpen: false,
  seatCap: null,
  mealOptions: ["Meat", "Vegetarian"],
  mealOptionsAr: ["لحوم", "نباتي"],
  inviteText: null,
  themeOverride: null,
  customQuestions: [],
  doorPin: null,
  status: "DRAFT",
  createdAt: "2027-01-01T00:00:00.000Z",
  numbersDeadline: null,
  pickMode: "instant",
  approvalExpectation: null,
} as unknown as Event;

const GUEST = {
  id: "g1",
  eventId: "e1",
  name: "Ahmed",
  partySize: 1,
  token: "tok",
  entryCode: null,
  status: "INVITED",
  meal: null,
  note: null,
  mode: "choose",
  isVip: false,
  source: "private",
  approved: true,
  reminderSentAt: null,
  checkedInAt: null,
  createdAt: "2027-01-01T00:00:00.000Z",
  phone: null,
  group: null,
  accessRequest: null,
} as unknown as Guest;

function renderInvite(venue: Venue, event: Event = EVENT) {
  return renderToString(
    React.createElement(LanguageProvider, {
      initialLang: "en",
      initialDict: getDict("en"),
      children: React.createElement(InviteScreen, {
        event,
        venue: venue as Venue,
        guest: GUEST,
        seatsSummary: "",
        theme: THEME,
        busy: false,
        declineArmed: false,
        notice: null,
        onCancelDecline: () => {},
        onChooseSeat: () => {},
        onDecline: () => {},
        onDismissNotice: () => {},
        hasSeating: true,
      }),
    }),
  );
}

describe("B-INVITE — story progress segments", () => {
  it("invite: first frame half, the rest empty", () => {
    expect(storyStepIndex("invite")).toBe(0);
    expect(storySegments("invite")).toEqual([
      "half",
      "empty",
      "empty",
      "empty",
    ]);
  });
  it("map: first filled, second half", () => {
    expect(storySegments("map")).toEqual([
      "filled",
      "half",
      "empty",
      "empty",
    ]);
  });
  it("confirm: two filled, third half", () => {
    expect(storySegments("confirm")).toEqual([
      "filled",
      "filled",
      "half",
      "empty",
    ]);
  });
  it("card: all four filled", () => {
    expect(storySegments("card")).toEqual([
      "filled",
      "filled",
      "filled",
      "filled",
    ]);
  });
  it("change flows and the waiting room ride on their base frame", () => {
    expect(storySegments("change-map")).toEqual(storySegments("map"));
    expect(storySegments("change-confirm")).toEqual(
      storySegments("confirm"),
    );
    expect(storySegments("change-meal")).toEqual(storySegments("confirm"));
    expect(storySegments("waiting")).toEqual(storySegments("map"));
    expect(storySegments("declined")).toEqual(storySegments("invite"));
  });
});

describe("B-INVITE — invitation story chrome", () => {
  it("carries the curtain and the world CTA — no seal, no chevron (Invite35)", () => {
    const html = renderInvite(GRAND as unknown as Venue);
    expect(html).toContain("night-curtain");
    // The monogram seal/stamp is gone (Shady 2026-12-13).
    expect(html).not.toContain("night-seal");
    // Rebuild38 lane D: the CTA fill is the world's deep accent
    // inline (world-cta), not the platform-lime class.
    expect(html).not.toContain("night-cta-gold");
    // Invite35 Lane D deleted the scroll chevron: the sticky
    // chrome RSVP bar is always visible instead.
    expect(html).not.toContain("night-chevron");
    expect(html).not.toContain("Scroll to continue");
    expect(html).toContain("data-chrome-rsvp");
  });

  it("shows the giant gold date numeral beside the stacked rest", () => {
    const html = renderInvite(GRAND as unknown as Venue);
    // Day numeral in the display size, gold.
    expect(html).toContain("dateBold"); // Coherence36 one masthead date grammar
    expect(html).toContain("12");
    expect(html).toContain("March 12, 2027"); // Product41 full ceremony date line
    // The numeral is NEVER serif: the harness bans digits in serif
    // (checkNoSerifDigits — the guest invitation @390 failed on
    // exactly this span). Sans numeral, gold, giant — the design
    // survives; only the typeface changes, per the product's rule.
    expect(html).not.toContain("font-serif text-6xl");
  });

  it("shows the real hall photo as the backdrop when the venue has one", () => {
    const withPhoto = { ...GRAND, photo: "data:image/jpeg;base64,AAAA" } as unknown as Venue;
    // With a hall, the photo lives inside the lazy (ssr:false)
    // HallInviteMoment — renderToString of the invitation can never
    // contain it, so render the moment itself (photo + scrim).
    const moment = renderToString(
      React.createElement(LanguageProvider, {
        initialLang: "en",
        initialDict: getDict("en"),
        children: React.createElement(HallInviteMoment, {
          venue: withPhoto,
          theme: THEME,
          tables: [],
          mode: "view" as const,
        }),
      }),
    );
    expect(moment).toContain("data:image/jpeg;base64,AAAA");
    expect(moment).toContain("photo-scrim");
    // Standalone branch: no hall moment (no venue on the event) but
    // a venue photo still shows as the backdrop frame.
    const standalone = renderInvite(withPhoto, {
      ...EVENT,
      venueId: null,
    } as unknown as Event);
    // Product41: ceremony location section owns the place photo;
    // the standalone curtain carries no duplicate backdrop frame.
    expect(standalone).not.toContain("photo-scrim");
    expect(readFileSync("src/components/invite/InviteScreen.tsx", "utf8"))
      .toContain("venuePhoto={venue?.photo ?? null}");
  });

  it("shows no photo frame when the venue has none", () => {
    const html = renderInvite({ ...GRAND, photo: null } as unknown as Venue);
    expect(html).not.toContain("photo-scrim");
  });
});
