/**
 * P3 organizer rooms — Home · Guests · Invitation · Night.
 * Night exists only with hall/door/meals data; confirmation-only
 * is complete with Guests+Invitation doors and no Night ghost.
 * One Needs-you, counts once, door credential only in Night.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DASHBOARD_PLACES, placeForHash, sectionsForPlace, visiblePlaces,
  type PlaceCaps,
} from "@/components/dashboard/dashboardPlaces";
import { visibleDestinations } from "@/components/host-menu/hostMenuModel";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: true };
const confirmationOnly: PlaceCaps = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false };
const hallView: PlaceCaps = { hasHall: true, hasSeating: false, hasDoor: false, hasMeals: false };
const mealsOnly: PlaceCaps = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: true };

describe("P3 rooms by data", () => {
  it("rooms are home/guests/invitation/night in order", () => {
    expect(DASHBOARD_PLACES.map((p) => p.id)).toEqual(["home", "guests", "invitation", "night"]);
  });
  it("confirmation-only: no Night anywhere (rooms + bottom bar)", () => {
    expect(visiblePlaces(confirmationOnly).map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
    expect(visibleDestinations("bar", confirmationOnly).map((d) => d.id)).toEqual(["home", "guests", "invitation"]);
  });
  it("Night only when the door is on; hall/meals alone stay three rooms", () => {
    expect(visiblePlaces(flagship).map((p) => p.id)).toContain("night");
    for (const caps of [hallView, mealsOnly]) {
      expect(visiblePlaces(caps).map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
    }
  });
  it("legacy hashes land in their room", () => {
    expect(placeForHash("#place-overview")).toBe("home");
    expect(placeForHash("#place-share")).toBe("invitation");
    expect(placeForHash("#place-hall")).toBe("home");
    expect(placeForHash("#place-door")).toBe("night");
    expect(placeForHash("#links")).toBe("invitation");
  });
  it("one Needs-you + counts once on home; no readiness/AI strip surfaces", () => {
    expect(sectionsForPlace("home", flagship)).toEqual(["ExceptionInbox", "StatsSection", "HallSeatingFold", "HallMapSection", "SeatingSections", "SettingsForm:home"]);
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).not.toContain("EventReadiness");
    expect(dash).not.toContain("AiJourneyStrip");
    expect(dash).not.toContain("AccountPanel");
  });
  it("door credential lives only in Night", () => {
    expect(sectionsForPlace("night", flagship)).toContain("DoorCredentialPanel");
    for (const id of ["home", "guests", "invitation"] as const) {
      expect(sectionsForPlace(id, flagship)).not.toContain("DoorCredentialPanel");
      expect(sectionsForPlace(id, flagship)).not.toContain("HostAccessPanel");
    }
    // Transform3: ghost access card dead; old link redirects to Night.
    const form = read("src/components/SettingsForm.tsx");
    expect(form).not.toContain("SettingsAccessSection");
    expect(form).not.toContain("doorPin");
    // Transform4: route redirects by room; pin maps to Night.
    const redirect = read("src/components/settings/SettingsLegacyRedirect.tsx");
    expect(redirect).toContain("roomForSettingsHash");
    expect(read("src/components/settings/settingsGroups.ts")).toContain('"settings-pin": "night-pin"');
  });
  it("invitation room: real guest renderer preview + share + edit entry", () => {
    // Design40 S3 share-first; no template storefront in a live occasion.
    expect(sectionsForPlace("invitation", flagship)).toEqual([
      "InvitationRoom", "LinksPanel", "SettingsForm:invitation",
    ]);
    const room = read("src/components/dashboard/InvitationRoom.tsx");
    expect(room).toContain("/guest-view");
    expect(room).toContain("GuestViewSample");
    expect(room).toContain("#settings-invite"); // Design40 S3: Edit lands on the editor's first field
    expect(room).not.toContain("/settings");
  });
  it("labels exist EN/AR pure", () => {
    expect(en.menuHome).toBeTruthy(); expect(ar.menuHome).toBeTruthy();
    expect(en.menuInvitation).toBeTruthy(); expect(ar.menuInvitation).toBeTruthy();
    expect(en.menuNight).toBeTruthy(); expect(ar.menuNight).toBeTruthy();
    expect(/[A-Za-z]/.test(ar.menuNight)).toBe(false);
  });
  it("account home: one Needs-you, no smart strip duplicate", () => {
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("HomeNeedsYou");
    expect(home).not.toContain("<SmartStrip");
  });
});
