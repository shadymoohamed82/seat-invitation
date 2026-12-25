/**
 * Persona-true defaults (Shady 2026-12-14 18:42–18:43 EET):
 * everything optional, defaults persona-true, combinations
 * first-class. Wedding default = confirmation only, simple
 * confirmation message, NO QR. Hall view without seating/QR
 * (guests see the hall shape + 3D, pick nothing) is a first-class
 * combination, choosable in setup via the seating chip.
 * Skill: ~/workspace/custom-skills/persona-true-defaults/SKILL.md
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
import fs from "node:fs";
import path from "node:path";
import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import EntryCard from "@/components/invite/EntryCard";
import HallStep from "@/components/invite/HallStep";
import { EVENT_TYPE_PRESETS } from "@/lib/shared/new-event-presets";
import { getBuiltinTemplate } from "@/features/templates";
import { defaultChipsFor } from "@/lib/shared/default-chips";
import { starterChips } from "@/lib/shared/persona-front-door";
import {
  isHallViewOnly,
  isSimpleConfirmation,
  PERSONA_COMBINATIONS,
} from "@/lib/shared/persona-defaults";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";

const en = dicts.en;
const ar = dicts.ar;
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");
const LATIN = /[A-Za-z]/;

const THEME: VenueTheme = {
  bg: "#000000", surface: "#111111", ink: "#ffffff", muted: "#999999",
  gold: "#C9A227", goldDeep: "#8a6d1b", burgundy: "#6D1A2D",
};
const GUEST = {
  id: "g1", eventId: "evt-w", name: "Layla Hassan", partySize: 1,
  entryCode: "MS-TBG9-2B", status: "CONFIRMED", meal: null, note: null,
  mode: "choose", isVip: false, source: "general", approved: true,
  reminderSentAt: null, checkedInAt: null, accessRequest: null,
} as unknown as Guest;

function weddingEvent(over: Record<string, unknown> = {}): Event {
  return {
    id: "evt-w", name: "Layla and Omar", date: "2027-03-12T19:00:00.000Z",
    venueId: null, doorMode: "name-list", linkMode: "general",
    generalOpen: true, seatCap: null, mealOptions: [], mealOptionsAr: [],
    inviteText: null, themeOverride: null, customQuestions: [],
    eventType: "wedding", ...over,
  } as unknown as Event;
}
function render(lang: "en" | "ar", child: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: dicts[lang], children: child,
    }),
  ).replace(/&#x27;/g, "'");
}
function renderCard(lang: "en" | "ar", event: Event): string {
  return render(lang, React.createElement(EntryCard, {
    guest: GUEST, event, venue: null, theme: THEME,
    seatsSummary: "", qrUrl: null, hasSeating: false,
  } as never));
}

describe("wedding default: confirmation only, no QR", () => {
  it("preset + starter agree: no hall, no meals, one link, name-list data", () => {
    expect(EVENT_TYPE_PRESETS.wedding).toEqual({
      hall: false, meals: false, linkMode: "general",
      pickMode: "instant", doorMode: "name-list",
    });
    const s = getBuiltinTemplate("builtin-wedding")!.snapshot;
    expect(s.hall).toBeNull();
    expect(s.mealOptions).toHaveLength(0);
    expect(s.linkMode).toBe("general");
    expect(s.doorMode).toBe("name-list");
    // Other personas unchanged: company/conference keep QR.
    expect(EVENT_TYPE_PRESETS["annual-dinner"].doorMode).toBe("qr");
    expect(EVENT_TYPE_PRESETS.conference.doorMode).toBe("qr");
    expect(EVENT_TYPE_PRESETS["standing-reception"].doorMode).toBe("name-list");
  });

  it("guest copy is human occasion language, never internal badges (EN + AR pure)", () => {
    expect(en.starterWeddingDesc).toContain("one link");
    expect(en.starterWeddingDesc).not.toContain("no QR");
    expect(en.personaWeddingsWhat).not.toContain("no QR");
    expect(en.personaWeddingsWhat).toContain("nothing to show at the door");
    expect(en.eventTypeWeddingDesc).toContain("nothing to show at the door");
    expect(ar.starterWeddingDesc).toContain("رابط واحد");
    expect(ar.starterWeddingDesc).not.toContain("من غير رمز دخول");
    expect(ar.personaWeddingsWhat).not.toContain("من غير رمز دخول");
    expect(ar.personaWeddingsWhat).toContain("مفيش حاجة يورّوها عند الباب");
    for (const k of ["chipConfirmationOnly", "chipHallViewOnly", "confirmSimple", "ticketConfirmedSimple", "hallViewHint"] as const) {
      expect(ar[k]).not.toMatch(LATIN);
      expect(en[k].length).toBeGreaterThan(0);
    }
  });

  it("chips name the real defaults: confirmation only + hall-view dial", () => {
    const labels = defaultChipsFor(
      { hall: false, mealCount: 0, linkMode: "general", pickMode: "instant", doorMode: "name-list", household: true }, en,
    ).map((c) => c.label);
    expect(labels).toContain(en.chipConfirmationOnly);
    expect(labels).not.toContain(en.chipDoorQr);
    const hallView = defaultChipsFor(
      { hall: true, seatingOff: true, mealCount: 0, linkMode: "general", pickMode: "instant", doorMode: "name-list", household: true }, en,
    ).map((c) => c.label);
    expect(hallView).toContain(en.chipHallViewOnly);
    expect(hallView).toContain(en.chipConfirmationOnly);
    expect(hallView).not.toContain(en.chipPickInstant);
    const seated = defaultChipsFor(
      { hall: true, seatingOff: false, mealCount: 2, linkMode: "private", pickMode: "instant", doorMode: "qr" }, en,
    ).map((c) => c.label);
    expect(seated).toContain(en.chipSeatingPick);
    expect(seated).toContain(en.chipDoorQr);
    // Starter card chips derive from the snapshot (card = truth).
    const s = getBuiltinTemplate("builtin-wedding")!.snapshot;
    expect(starterChips(s, en)).toContain(en.chipConfirmationOnly);
    expect(starterChips(s, en)).not.toContain(en.chipQrDoor);
  });

  it("simple-confirmation shape: opt-ins leave it at once", () => {
    const base = { eventType: "wedding", doorMode: "name-list", hasSeating: false, mealCount: 0 };
    expect(isSimpleConfirmation(base)).toBe(true);
    expect(isSimpleConfirmation({ ...base, doorMode: "qr" })).toBe(false);
    expect(isSimpleConfirmation({ ...base, hasSeating: true })).toBe(false);
    expect(isSimpleConfirmation({ ...base, mealCount: 2 })).toBe(false);
    expect(isSimpleConfirmation({ ...base, eventType: "standing-reception" })).toBe(false);
  });

  it("guest card is a simple confirmation: no QR, no code, no door line (EN+AR)", () => {
    const html = renderCard("en", weddingEvent());
    expect(html).toContain(en.ticketConfirmedSimple);
    expect(html).not.toContain(GUEST.entryCode);
    expect(html).not.toContain(en.ticketTellNameSeatless);
    expect(html).not.toContain(en.showAtDoor);
    const htmlAr = renderCard("ar", weddingEvent());
    expect(htmlAr).toContain(ar.ticketConfirmedSimple);
    expect(htmlAr).not.toContain(GUEST.entryCode);
    // QR opt-in restores the credential card.
    const qr = renderCard("en", weddingEvent({ doorMode: "qr" }));
    expect(qr).toContain(en.showAtDoor);
    expect(qr).not.toContain(en.ticketConfirmedSimple);
  });
});

describe("hall view without seating/QR is first-class", () => {
  it("data decides: venue + zero tables = hall view only", () => {
    expect(isHallViewOnly({ venueId: "grand-hall", tableCount: 0 })).toBe(true);
    expect(isHallViewOnly({ venueId: "grand-hall", tableCount: 12 })).toBe(false);
    expect(isHallViewOnly({ venueId: null, tableCount: 0 })).toBe(false);
  });

  it("combination matrix pins the named combinations", () => {
    const keys = PERSONA_COMBINATIONS.map((c) => c.key);
    expect(keys).toContain("confirmation-only");
    expect(keys).toContain("hall-view-no-qr");
    expect(keys).toContain("full-flagship");
    const hv = PERSONA_COMBINATIONS.find((c) => c.key === "hall-view-no-qr")!;
    expect(hv).toMatchObject({ hallView: true, seating: false, qr: false });
  });

  it("hall-view step renders the twin look-only: no pick copy, continue to confirm", () => {
    const venue = {
      id: "grand-hall", name: "Grand Hall", city: "Cairo", layout: "round",
      layoutJson: null, features: null, photo: null, theme: THEME,
    } as unknown as Venue;
    const tables = layoutTablesForVenue(venue);
    expect(tables.length).toBeGreaterThan(0);
    const html = render("en", React.createElement(HallStep, {
      tables, venue, theme: THEME, myHeld: [], myHeldIds: new Set(),
      holdExpiresAt: null, partySize: 1, bookedCount: 0,
      seatLabelOf: () => "", notice: null, onSeatClick: () => {},
      onConfirm: () => {}, onBack: () => {}, onHoldExpired: () => {},
      onDismissNotice: () => {}, viewOnly: true,
    } as never));
    expect(html).toContain(en.hallViewTitle);
    expect(html).toContain(en.hallViewHint);
    expect(html).toContain(en.hallViewContinue);
    expect(html).not.toContain(en.pickYourSeat);
    expect(html).not.toContain(en.holdExplainer);
  });

  it("setup exposes the seating dial; guest flow routes hall view first", () => {
    expect(read("src/components/new-event/StepShape.tsx")).toContain('key === "seating"');
    expect(read("src/components/new-event/useNewEventForm.ts")).toContain("setSeatingOff");
    expect(read("src/components/InviteFlow.tsx")).toContain("isHallViewOnly");
    // CI513 bundle root fix: the hall-view preview derivation lives
    // in the lazy HallStep chunk, never in first-load InviteFlow
    // (venue-layout drags the layout-generation graph with it).
    expect(read("src/components/invite/HallStep.tsx")).toContain("layoutTablesForVenue(venue)");
    expect(read("src/components/InviteFlow.tsx")).not.toContain('from "@/lib/shared/venue-layout"');
  });
});
