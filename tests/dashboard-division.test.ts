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
const flagship: PlaceCaps = { hasHall: true, hasSeating: true, hasDoor: true, hasMeals: false };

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
      "home", "guests", "invitation", "night",
    ]);
    expect(DASHBOARD_PLACES.map((p) => p.anchor)).toEqual([
      "place-home", "place-guests", "place-invitation", "place-night",
    ]);
  });

  it("every existing section appears exactly once across places (18 sections)", () => {
    // Design41 S2: the access-requests card merged into the guest
    // list chip + in-row badge; its section is deleted, not hidden.
    const sections = visiblePlaces(flagship).flatMap((p) => sectionsForPlace(p.id, flagship));
    expect(sections).toHaveLength(18);
    expect(new Set(sections).size).toBe(18);
    expect([...sections].sort()).toEqual(
      [
        "ApprovalQueue", "DoorCredentialPanel",
        "DoorSetupChecklist", "ExceptionInbox", "GuestManager", "HallMapSection", "HostAccessPanel",
        "HallSeatingFold", "InvitationRoom", "LinksPanel", "NightReport", "PrintSection",
        "SeatingSections", "StatsSection",
        // Transform4: one settings form per room, exactly once.
        "SettingsForm:home", "SettingsForm:guests",
        "SettingsForm:invitation", "SettingsForm:night",
      ].sort(),
    );
  });

  it("off capabilities remove their place; helpers never stranded", () => {
    expect(visiblePlaces({ hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false }).map((p) => p.id))
      .toEqual(["home", "guests", "invitation"]);
    expect(sectionsForPlace("home", { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false }))
      .not.toContain("HostAccessPanel");
    expect(sectionsForPlace("night", flagship)).toContain("HostAccessPanel");
    // Slice B: Night is door-only; hall/print live Home.
    expect(sectionsForPlace("night", { hasHall: true, hasSeating: false, hasDoor: false, hasMeals: false }))
      .toEqual([]);
    expect(sectionsForPlace("home", { hasHall: true, hasSeating: false, hasDoor: false, hasMeals: false }))
      .toContain("HallMapSection");
  });
});

describe("dashboard places — need counts (the badges)", () => {
  it("guests badge counts actionable guests once, plus seat requests (Design40 S1)", () => {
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
    // Actionable: general-unapproved + access + INVITED-access.
    // The plain INVITED non-responder is a fact, not a badge.
    expect(counts.guests).toBe(3 + 2);
    expect(counts.night).toBe(0);
    expect(counts.home).toBe(0);
    expect(counts.invitation).toBe(0);
    expect(counts.invitation).toBe(0);
  });

  it("home badge counts VIP guests without a seat, only with seating (VipAssign lives Home, not Night)", () => {
    const guests = [
      guest({ mode: "assigned", seats: [] }),
      guest({ mode: "assigned", seats: [] }),
      guest({ mode: "assigned" }),
      guest({ mode: "choose", seats: [] }),
      // Cohesion: a DECLINED VIP cannot be seated (unseatedGuests
      // excludes DECLINED) — badging them is an unactionable ghost.
      guest({ mode: "assigned", seats: [], status: "DECLINED" }),
    ];
    expect(placeNeedCounts({ guests, seatRequests: 0, hasSeating: true }).home).toBe(2);
    expect(placeNeedCounts({ guests, seatRequests: 0, hasSeating: true }).night).toBe(0);
    expect(placeNeedCounts({ guests, seatRequests: 0, hasSeating: false }).home).toBe(0);
    expect(placeNeedCounts({ guests: [], seatRequests: 3, hasSeating: false }).guests).toBe(0);
  });

  it("no guests and no requests means no badges anywhere", () => {
    expect(placeNeedCounts({ guests: [], seatRequests: 0, hasSeating: true })).toEqual({
      home: 0, guests: 0, invitation: 0, night: 0,
    });
  });
});

describe("dashboard places — hash landing (legacy anchors preserved)", () => {
  it("every legacy anchor resolves to the place containing its section", () => {
    expect(placeForHash("#non-responders")).toBe("guests");
    expect(placeForHash("#seat-requests")).toBe("guests");
    expect(placeForHash("#access-requests")).toBe("guests");
    expect(placeForHash("#links")).toBe("invitation");
    expect(placeForHash("#vip")).toBe("home");
    expect(placeForHash("#swap")).toBe("home");
    expect(placeForHash("#meals")).toBe("guests");
    expect(placeForHash("#print-plan")).toBe("night");
    // Cohesion: NightReport renders Night (door on) XOR Home
    // (doorless, via the invisible-place fallback) — never Guests.
    expect(placeForHash("#night-report")).toBe("night");
    expect(placeForHash("#dashboard-seating")).toBe("home");
    expect(placeForHash("#dashboard-access")).toBe("night");
    expect(placeForHash("#place-door")).toBe("night");
    expect(placeForHash("#nope")).toBeNull();
    expect(placeForHash("")).toBeNull();
  });
});

describe("dashboard places — composer shape (structural pin)", () => {
  const composer = read("src/components/Dashboard.tsx");
  const panel = read("src/components/dashboard/DashboardPlace.tsx");

  it("renders every section in place order (HostAccess twice in source, once at runtime)", () => {
    const composed = composer;
    const order = visiblePlaces(flagship).flatMap((p) => sectionsForPlace(p.id, flagship));
    let last = -1;
    for (const section of order) {
      // Transform4: SettingsForm:<room> composes as room="<room>"
      // (confirmation-only's optional night form lives in
      // RoomSettings.tsx, collapsed — one mounts at a time).
      const roomForm = section.startsWith("SettingsForm:")
        ? section.slice("SettingsForm:".length) : null;
      const needle = roomForm ? `room="${roomForm}"` : section === "StatsSection" ? "<CommandCounters" : `<${section}`; // Product41 command counters
      const uses = composed.match(
        roomForm || section === "StatsSection" ? new RegExp(needle, "g") : new RegExp(`<${section}[\\s>]`, "g"),
      ) ?? [];
      expect(uses, section).toHaveLength(1);
      const at = composed.indexOf(needle);
      // PrintSection/NightReport are one element each rendered in
      // Home (doorless) XOR Night (door on); definitions sit above
      // the rooms, so source order does not apply to them.
      if (section !== "PrintSection" && section !== "NightReport") {
        expect(at, section).toBeGreaterThan(last);
        last = at;
      }
    }
  });

  it("wraps sections in places, capability-gated, one active", () => {
    for (const p of DASHBOARD_PLACES) {
      expect(composer).toContain(`placeProps("${p.id}")`);
    }
    expect(composer).toContain("useDashboardPlace(caps)");
    expect(composer).toContain("{caps.hasHall && venue && (");
    // S4: nightVisible(caps) IS the door gate (=== hasDoor); no inner re-gate.
    expect(composer).toContain("{nightVisible(caps) && (");
    expect(panel).toContain("hidden={!active}");
    expect(panel).toContain("data-place={placeId}");
  });

  it("place labels exist in both languages, language-pure", () => {
    expect(en.menuHome).toBe("Today");
    expect(en.menuGuests).toBe("Guests & replies");
    expect(en.menuInvitation).toBe("Invitation");
    expect(en.menuNight).toBe("Night");
    expect(ar.menuHome).toBe("اليوم");
    expect(ar.menuGuests).toBe("الضيوف والردود");
    expect(ar.menuInvitation).toBe("الدعوة");
    expect(ar.menuNight).toBe("الليلة");
    for (const key of ["dashGroupNeeds", "dashGroupNeedsOne"] as const) {
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key].replace("{count}", "")).not.toMatch(/[A-Za-z]/);
    }
  });
});
