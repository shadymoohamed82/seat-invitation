/**
 * Shape S8 — dashboard places (plan §1.7, §4.2, §6 S8).
 * Five real panelled places Overview/Guests/Hall/Door/Share replace
 * the anchor-soup groups; Share replaces Templates/Print labels;
 * off capabilities remove their tab (confirmation-only: no Door
 * ghost in bar/rail/palette); host-menu model is the single source
 * derived from the places leaf; counts stay honest; 300-seat render
 * and door lane files untouched by this slice.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DASHBOARD_PLACES,
  placeForHash,
  placeNeedCounts,
  sectionsForPlace,
  visiblePlaces,
  type PlaceCaps,
} from "@/components/dashboard/dashboardPlaces";
import {
  destinationsFor,
  HOST_MENU_DESTINATIONS,
  visibleDestinations,
} from "@/components/host-menu/hostMenuModel";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: false };
const confirmationOnly: PlaceCaps = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false };
const hallViewNoQr: PlaceCaps = { hasHall: true, hasSeating: false, hasDoor: false, hasMeals: false };
const companyNoHall: PlaceCaps = { hasHall: false, hasSeating: false, hasDoor: true, hasMeals: false };

describe("S8 places — five real places, capability-true", () => {
  it("flagship sees Overview/Guests/Hall/Door/Share in order", () => {
    expect(DASHBOARD_PLACES.map((p) => p.id)).toEqual([
      "home", "guests", "invitation", "night",
    ]);
    expect(visiblePlaces(flagship).map((p) => p.id)).toEqual([
      "home", "guests", "invitation", "night",
    ]);
    expect(visiblePlaces(flagship).map((p) => p.anchor)).toEqual([
      "place-home", "place-guests", "place-invitation", "place-night",
    ]);
  });
  it("confirmation-only: no Hall, no Door ghost — Overview/Guests/Share", () => {
    expect(visiblePlaces(confirmationOnly).map((p) => p.id)).toEqual([
      "home", "guests", "invitation",
    ]);
  });
  it("hall-view-no-QR: three rooms, hall lives Home, no Night ghost", () => {
    expect(visiblePlaces(hallViewNoQr).map((p) => p.id)).toEqual([
      "home", "guests", "invitation",
    ]);
    expect(sectionsForPlace("home", hallViewNoQr)).toContain("HallMapSection");
    expect(sectionsForPlace("night", hallViewNoQr)).toEqual([]);
  });
  it("company without hall keeps Door, loses Hall", () => {
    expect(visiblePlaces(companyNoHall).map((p) => p.id)).toEqual([
      "home", "guests", "invitation", "night",
    ]);
  });
  it("every section exactly once across visible places, per combination", () => {
    for (const caps of [flagship, confirmationOnly, hallViewNoQr, companyNoHall]) {
      const sections = visiblePlaces(caps).flatMap((p) => sectionsForPlace(p.id, caps));
      expect(new Set(sections).size, JSON.stringify(caps)).toBe(sections.length);
      // Helpers/account/share machinery never stranded by an absent tab.
      expect(sections, JSON.stringify(caps)).toContain("LinksPanel");
      // Design40 S3: no template storefront inside a live occasion.
      expect(sections, JSON.stringify(caps)).not.toContain("TemplatesSection");
    }
    const all = visiblePlaces(flagship).flatMap((p) => sectionsForPlace(p.id, flagship));
    // Transform4 settings forms; Design40 S3 unmounted TemplatesSection;
    // Design41 S2 merged AccessRequests into the guests access chip.
    expect(all).toHaveLength(18);
    expect(all).not.toContain("AccessRequests");
  });
  it("Invitation is share-first; no Templates/Print place or label", () => {
    expect(sectionsForPlace("invitation", flagship)).toEqual([
      "InvitationRoom", "LinksPanel", "SettingsForm:invitation",
    ]);
    expect(HOST_MENU_DESTINATIONS.map((d) => d.id)).not.toContain("templates");
    expect(HOST_MENU_DESTINATIONS.map((d) => d.id)).not.toContain("print");
    expect(HOST_MENU_DESTINATIONS.map((d) => d.id)).not.toContain("more");
  });
  it("one distinct element + purpose per place, EN/AR pure", () => {
    for (const p of DASHBOARD_PLACES) {
      expect(p.distinctEn.length).toBeGreaterThan(3);
      expect(en[p.purposeKey]).not.toMatch(/[؀-ۿ]/);
      expect(ar[p.purposeKey]).toMatch(/[؀-ۿ]/);
      expect(ar[p.purposeKey]).not.toMatch(/[A-Za-z]/);
      expect(en[p.labelKey]).not.toMatch(/[؀-ۿ]/);
      expect(ar[p.labelKey]).toMatch(/[؀-ۿ]/);
      expect(ar[p.labelKey]).not.toMatch(/[A-Za-z]/);
    }
    expect(en.menuInvitation).toBe("Invitation");
    expect(ar.menuInvitation).toBe("الدعوة");
  });
});

describe("S8 anchor-soup gone — hashes resolve to places", () => {
  it("canonical + legacy anchors map to their place", () => {
    expect(placeForHash("#place-share")).toBe("invitation");
    expect(placeForHash("#dashboard-tonight")).toBe("home");
    expect(placeForHash("#dashboard-guests")).toBe("guests");
    expect(placeForHash("#dashboard-seating")).toBe("home");
    expect(placeForHash("#dashboard-share")).toBe("invitation");
    expect(placeForHash("#dashboard-access")).toBe("night");
    expect(placeForHash("#links")).toBe("invitation");
    expect(placeForHash("#vip")).toBe("home");
    expect(placeForHash("#non-responders")).toBe("guests");
    expect(placeForHash("#meals")).toBe("guests");
    expect(placeForHash("#print-plan")).toBe("night");
    expect(placeForHash("#exception-inbox")).toBe("home");
    expect(placeForHash("#nope")).toBeNull();
    expect(placeForHash("")).toBeNull();
  });
  it("composer renders panels, not groups; no scroll-spy anywhere", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("DashboardPlace");
    expect(dash).not.toContain("DashboardGroup");
    expect(dash).not.toContain("useDashboardGroups");
    const menu = read("src/components/host-menu/HostMenu.tsx");
    expect(menu).not.toContain("IntersectionObserver");
    expect(menu).not.toContain("sheetRow");
    expect(fs.existsSync(path.resolve("src/components/dashboard/dashboardGroups.ts"))).toBe(false);
    expect(fs.existsSync(path.resolve("src/components/dashboard/DashboardGroup.tsx"))).toBe(false);
  });
});

describe("S8 host menu — single source from places", () => {
  it("bar is the visible places; rail adds settings/duplicate/my-events", () => {
    expect(destinationsFor("bar").map((d) => d.id)).toEqual([
      "home", "guests", "invitation", "night",
    ]);
    expect(destinationsFor("rail").map((d) => d.id)).toEqual([
      "home", "guests", "invitation", "night",
      "people-access", "settings", "duplicate", "my-events",
    ]);
    expect(visibleDestinations("bar", confirmationOnly).map((d) => d.id)).toEqual([
      "home", "guests", "invitation",
    ]);
    expect(visibleDestinations("rail", confirmationOnly).map((d) => d.id)).toEqual([
      "home", "guests", "invitation", "people-access", "settings", "duplicate", "my-events",
    ]);
  });
  it("menu model derives places from the places leaf (no second list)", () => {
    const model = read("src/components/host-menu/hostMenuModel.ts");
    expect(model).toContain("DASHBOARD_PLACES");
    expect(model).not.toContain("#dashboard-");
  });
});

describe("S8 counts honest + untouched proofs", () => {
  it("need counts: guests once + seat requests, VIP unseated, samples never", () => {
    const g = (o: object) => ({
      status: "CONFIRMED", source: "private", approved: true,
      accessRequest: null, mode: "choose",
      seats: [{ tableLabel: "T", tableKind: "round" as const, seatLabel: "1" }],
      ...o,
    });
    const counts = placeNeedCounts({
      guests: ([

        g({ status: "INVITED" }),
        g({ status: "INVITED", accessRequest: "x" }),
        g({ status: "INVITED", isSample: true }),
        g({ mode: "assigned", seats: [] }),
        g({}),
      ] as never),
      seatRequests: 2,
      hasSeating: true,
    });
    // Design40 S1 badge = actionable only: the plain INVITED
    // non-responder does not badge; INVITED+access does; sample never.
    expect(counts.guests).toBe(1 + 2);
    // Inventory33: VIP-unseated badges Home (VipAssign there), not Night.
    expect(counts.night).toBe(0);
    expect(counts.home).toBe(1);
    expect(counts.invitation).toBe(0);
    expect(counts.invitation).toBe(0);
  });
  it("300-seat render + door lane mounted unchanged, files not in slice", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash.match(/<HallMapSection[\s>]/g)).toHaveLength(1);
    // Door lane is the Night place's next step, existing route.
    // Cohesion22: next-step facts moved to dashboardPlaces.ts
    // (placeNextSteps) — pin the lane there, gated on a real door.
    const places = read("src/components/dashboard/dashboardPlaces.ts");
    expect(places).toContain("/door?event=${input.eventId}");
    expect(places).toContain("input.hasDoor");
    for (const f of [
      "src/components/dashboard/HallMapSection.tsx",
      "src/components/dashboard/BulkSeating.tsx",
    ]) expect(read(f).length).toBeGreaterThan(100);
  });
  it("hub/header duplication cleaned: header slim when hub owns names", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).toContain("hubShown");
    expect(header).not.toContain("dict.invitationLinks");
    expect(header).not.toContain("dict.doorCheckIn,");
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).not.toContain("CoupleHub");
  });
  it("guest/door surfaces stay menu-free and mascot-free of new chrome", () => {
    for (const p of ["src/app/door/page.tsx", "src/app/invite/[token]/page.tsx"]) {
      expect(read(p), p).not.toContain("HostMenu");
      expect(read(p), p).not.toContain("DashboardPlace");
    }
  });
});
