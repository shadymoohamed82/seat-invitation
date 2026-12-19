/**
 * Dashboard division — S8 places edition (supersedes the five-group
 * anchor division). Five real panelled places Overview · Guests ·
 * Hall · Door · Share; the pure leaf (dashboardPlaces.ts) owns the
 * place map, capability visibility, need counts and hash landing,
 * so "off capability = absent, nothing urgent hides" is pinned
 * without a DOM. Composer shape pinned structurally.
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
  type PlaceNeedInput,
} from "@/components/dashboard/dashboardPlaces";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true };

function guest(
  overrides: Partial<PlaceNeedInput["guests"][number]> = {},
): PlaceNeedInput["guests"][number] {
  return {
    status: "CONFIRMED",
    source: "private",
    approved: true,
    accessRequest: null,
    mode: "choose",
    seats: [{ tableLabel: "T-01", tableKind: "round" as const, seatLabel: "1" }],
    ...overrides,
  };
}

describe("dashboard places — the five-place map", () => {
  it("is Overview, Guests, Hall, Door, Share with canonical anchors", () => {
    expect(DASHBOARD_PLACES.map((p) => p.id)).toEqual([
      "overview", "guests", "hall", "door", "share",
    ]);
    expect(DASHBOARD_PLACES.map((p) => p.anchor)).toEqual([
      "place-overview", "place-guests", "place-hall", "place-door", "place-share",
    ]);
  });

  it("every existing section appears exactly once across places (20 sections)", () => {
    const sections = visiblePlaces(flagship).flatMap((p) => sectionsForPlace(p.id, flagship));
    expect(sections).toHaveLength(20);
    expect(new Set(sections).size).toBe(20);
    expect([...sections].sort()).toEqual(
      [
        "AccessRequests", "AccountPanel", "ApprovalQueue", "BulkSeating",
        "DoorSetupChecklist", "HallMapSection", "HostAccessPanel",
        "CateringFreeze", "ExceptionInbox", "LinksPanel", "MealCounts", "NightReport", "SendQueue",
        "PrintSection", "SeatingRulesPanel", "StatsSection",
        "SuggestionsSection", "SwapSection", "TemplatesSection", "VipAssign",
      ].sort(),
    );
  });

  it("off capabilities remove their place; helpers never stranded", () => {
    expect(visiblePlaces({ hasHall: false, hasSeating: false, hasDoor: false }).map((p) => p.id))
      .toEqual(["overview", "guests", "share"]);
    expect(sectionsForPlace("overview", { hasHall: false, hasSeating: false, hasDoor: false }))
      .toContain("HostAccessPanel");
    expect(sectionsForPlace("door", flagship)).toContain("HostAccessPanel");
    expect(sectionsForPlace("hall", { hasHall: true, hasSeating: false, hasDoor: false }))
      .toEqual(["HallMapSection"]);
  });
});

describe("dashboard places — need counts (the badges)", () => {
  it("guests badge counts each guest needing the host once, plus seat requests", () => {
    const counts = placeNeedCounts({
      guests: [
        guest({ status: "INVITED" }),
        guest({ status: "INVITED", source: "general", approved: false }),
        guest({ accessRequest: "step-free" }),
        guest({ status: "INVITED", accessRequest: "entrance" }),
        guest({}),
        guest({ status: "DECLINED" }),
      ],
      seatRequests: 2,
      hasSeating: true,
    });
    expect(counts.guests).toBe(4 + 2);
    expect(counts.hall).toBe(0);
    expect(counts.overview).toBe(0);
    expect(counts.door).toBe(0);
    expect(counts.share).toBe(0);
  });

  it("hall badge counts VIP guests without a seat, only with seating", () => {
    const guests = [
      guest({ mode: "assigned", seats: [] }),
      guest({ mode: "assigned", seats: [] }),
      guest({ mode: "assigned" }),
      guest({ mode: "choose", seats: [] }),
    ];
    expect(placeNeedCounts({ guests, seatRequests: 0, hasSeating: true }).hall).toBe(2);
    expect(placeNeedCounts({ guests, seatRequests: 0, hasSeating: false }).hall).toBe(0);
    expect(placeNeedCounts({ guests: [], seatRequests: 3, hasSeating: false }).guests).toBe(0);
  });

  it("no guests and no requests means no badges anywhere", () => {
    expect(placeNeedCounts({ guests: [], seatRequests: 0, hasSeating: true })).toEqual({
      overview: 0, guests: 0, hall: 0, door: 0, share: 0,
    });
  });
});

describe("dashboard places — hash landing (legacy anchors preserved)", () => {
  it("every legacy anchor resolves to the place containing its section", () => {
    expect(placeForHash("#non-responders")).toBe("guests");
    expect(placeForHash("#seat-requests")).toBe("guests");
    expect(placeForHash("#access-requests")).toBe("guests");
    expect(placeForHash("#links")).toBe("share");
    expect(placeForHash("#vip")).toBe("hall");
    expect(placeForHash("#swap")).toBe("hall");
    expect(placeForHash("#meals")).toBe("overview");
    expect(placeForHash("#print-plan")).toBe("share");
    expect(placeForHash("#dashboard-seating")).toBe("hall");
    expect(placeForHash("#dashboard-access")).toBe("door");
    expect(placeForHash("#place-door")).toBe("door");
    expect(placeForHash("#nope")).toBeNull();
    expect(placeForHash("")).toBeNull();
  });
});

describe("dashboard places — composer shape (structural pin)", () => {
  const composer = read("src/components/Dashboard.tsx");
  const panel = read("src/components/dashboard/DashboardPlace.tsx");

  it("renders every section in place order (HostAccess twice in source, once at runtime)", () => {
    const seating = read("src/components/dashboard/SeatingSections.tsx");
    const composed = composer.replace(/<SeatingSections[^>]*\/>/, seating);
    const order = visiblePlaces(flagship).flatMap((p) => sectionsForPlace(p.id, flagship));
    let last = -1;
    for (const section of order) {
      const uses = composed.match(new RegExp(`<${section}[\\s>]`, "g")) ?? [];
      // HostAccessPanel: Door branch + no-door Overview branch,
      // exactly one mounts per capability combination.
      expect(uses, section).toHaveLength(section === "HostAccessPanel" ? 2 : 1);
      const at = composed.indexOf(`<${section}`, section === "HostAccessPanel" ? last : 0);
      expect(at, section).toBeGreaterThan(last);
      last = at;
    }
  });

  it("wraps sections in places, capability-gated, one active", () => {
    for (const p of DASHBOARD_PLACES) {
      expect(composer).toContain(`placeProps("${p.id}")`);
    }
    expect(composer).toContain("useDashboardPlace(caps)");
    expect(composer).toContain("{caps.hasHall && venue && (");
    expect(composer).toContain("{caps.hasDoor && (");
    expect(panel).toContain("hidden={!active}");
    expect(panel).toContain("data-place={placeId}");
  });

  it("place labels exist in both languages, language-pure", () => {
    expect(en.menuOverview).toBe("Overview");
    expect(en.menuGuests).toBe("Guests & replies");
    expect(en.menuHall).toBe("Hall");
    expect(en.menuDoor).toBe("Door");
    expect(en.menuShare).toBe("Share");
    expect(ar.menuGuests).toBe("الضيوف والردود");
    expect(ar.menuHall).toBe("القاعة");
    expect(ar.menuDoor).toBe("الباب");
    expect(ar.menuShare).toBe("المشاركة");
    for (const key of ["dashGroupNeeds", "dashGroupNeedsOne"] as const) {
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key].replace("{count}", "")).not.toMatch(/[A-Za-z]/);
    }
  });
});
