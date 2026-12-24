/**
 * System coherence (2026-12-17, Shady's model): QR/door is a feature
 * INSIDE the organiser's world, for his ushers — when the occasion
 * is confirmation-only there is no door to run, and no surface may
 * invent one. Before this fix the dashboard header always showed a
 * "Door check-in" pill + door explainer (even while the checklist
 * below it said "No door to run"), Settings promised a name-list
 * door team for the same shape, and the platform map listed the
 * assistant as a fourth competing start while describing
 * /events/[id]/open as a legacy management link (it is the
 * open-my-occasion funnel; account-based, no secret host link).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
Object.assign(globalThis, { React });
import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import DashboardHeader from "@/components/dashboard/DashboardHeader";
import DoorModeSection from "@/components/settings/DoorModeSection";
import { PLATFORM_MAP } from "@/lib/platform-map";
import type { Event, VenueTheme } from "@/lib/types";

const THEME: VenueTheme = {
  bg: "#000000", surface: "#111111", ink: "#ffffff", muted: "#999999",
  gold: "#C9A227", goldDeep: "#8a6d1b", burgundy: "#6D1A2D",
};
const EVENT = {
  id: "evt-coh", name: "Our Wedding", date: "2027-03-12T19:00:00.000Z",
  venueId: null, doorMode: "name-list", linkMode: "general",
  mealOptions: [], mealOptionsAr: [], eventType: "wedding",
} as unknown as Event;

function render(lang: "en" | "ar", child: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: dicts[lang], children: child,
    }),
  ).replace(/&#x27;/g, "'");
}
function header(lang: "en" | "ar", simpleConfirmation: boolean): string {
  return render(lang, React.createElement(DashboardHeader, {
    event: EVENT, venue: null, theme: THEME,
    settingsHref: "/events/evt-coh/settings",
    duplicateHref: "/events/evt-coh/duplicate",
    simpleConfirmation,
  } as never));
}
function doorMode(lang: "en" | "ar", value: "qr" | "name-list", simple: boolean): string {
  return render(lang, React.createElement(DoorModeSection, {
    value, savedValue: value, locked: false, justChanged: null,
    onChange: () => {}, simpleConfirmation: simple,
  } as never));
}

describe("confirmation-only occasion has no ghost door", () => {
  it("dashboard header: no door pill, no door explainer (EN + AR)", () => {
    for (const lang of ["en", "ar"] as const) {
      const html = header(lang, true);
      expect(html).not.toContain("/door?event=");
      expect(html).not.toContain(dicts[lang].doorCheckInWhatNameList);
      expect(html).not.toContain(dicts[lang].doorCheckIn);
    }
  });
  it("real door: Door place owns lane + explainer, header has no pill (S8)", () => {
    const html = header("en", false);
    expect(html).not.toContain("/door?event=");
    const dash = readFileSync("src/components/Dashboard.tsx", "utf8");
    // Cohesion22: door lane fact lives in dashboardPlaces.ts
    // (placeNextSteps, Night only when a door really runs).
    const places = readFileSync("src/components/dashboard/dashboardPlaces.ts", "utf8");
    expect(places).toContain("/door?event=${input.eventId}");
    expect(places).toContain("input.hasDoor");
    // Design41 S4: explainer lives inside the door checklist fold,
    // Night room gated by nightVisible(caps) — same door truth,
    // one disclosure instead of a standing paragraph.
    const checklist = readFileSync(
      "src/components/dashboard/DoorSetupChecklist.tsx",
      "utf8",
    );
    expect(checklist).toContain("dict.doorCheckInWhatNameList");
    expect(dash).toContain("{nightVisible(caps) && (");
    expect(dash).not.toContain("dict.doorCheckInWhatNameList");
  });
  it("settings: name-list on a confirmation-only shape says the plain truth", () => {
    for (const lang of ["en", "ar"] as const) {
      expect(doorMode(lang, "name-list", true)).toContain(dicts[lang].doorSimpleWhat);
      // QR turns a real door on — the no-door note must not linger.
      expect(doorMode(lang, "qr", true)).not.toContain(dicts[lang].doorSimpleWhat);
      // A name-list door that really runs keeps its own copy only.
      expect(doorMode(lang, "name-list", false)).not.toContain(dicts[lang].doorSimpleWhat);
    }
  });
});

describe("platform map tells the same system story", () => {
  const organiser = PLATFORM_MAP.find((d) => d.id === "organiser")!;
  const byRoute = (route: string) =>
    organiser.destinations.find((d) => d.route === route)!;

  it("help map keeps the choice diet: three listed starts, assistant reached from home", () => {
    expect(organiser.destinations.filter((d) => d.listed).map((d) => d.href))
      .toEqual(["/studio", "/home", "/solutions"]); // Simplify2 one Create
    expect(byRoute("/agent").href).toBe("/prepared"); // S6 legacy door
  });
  it("deep organiser services carry real hrefs (halls, team, account, approvals)", () => {
    expect(byRoute("/halls/new").href).toBe("/halls/new");
    expect(byRoute("/team").href).toBe("/team");
    expect(byRoute("/home/profile").href).toBe("/home/profile");
    expect(byRoute("/prepared").href).toBe("/prepared"); // S6 room
  });
  it("/open is the open-my-occasion funnel, never a management/secret link", () => {
    const open = byRoute("/events/[id]/open");
    expect(`${open.en} ${open.whatEn}`.toLowerCase())
      .not.toMatch(/management link|secret|host link/);
    expect(open.en.toLowerCase()).toContain("open");
  });
});
