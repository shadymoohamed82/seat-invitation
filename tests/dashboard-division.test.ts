/**
 * Details Wave 2 slice 3 — dashboard 5-group division.
 *
 * The flat 17-section / 20-heading scroll (Wave 0 count) becomes five
 * host-journey groups: Tonight (always open) · Guests & replies ·
 * Seating · Share & print · Access & setup. The pure leaf
 * (dashboardGroups.ts) owns the group map, the need counts behind the
 * badges, which groups start open, and which group a section anchor
 * belongs to — so "nothing urgent hides" is pinned without a DOM.
 * The composer shape (every existing section exactly once, in group
 * order) is pinned structurally, as in dashboard-split.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DASHBOARD_GROUPS,
  groupForHash,
  groupNeedCounts,
  initialOpenGroups,
  openGroupsOnNeedChange,
  type GroupNeedInput,
} from "@/components/dashboard/dashboardGroups";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

function guest(
  overrides: Partial<GroupNeedInput["guests"][number]> = {},
): GroupNeedInput["guests"][number] {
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

describe("dashboard groups — the five-group map", () => {
  it("is Tonight, Guests & replies, Seating, Share & print, Access & setup, in host-journey order", () => {
    expect(DASHBOARD_GROUPS.map((g) => g.id)).toEqual([
      "tonight",
      "guests",
      "seating",
      "share",
      "access",
    ]);
    expect(DASHBOARD_GROUPS.map((g) => g.anchor)).toEqual([
      "dashboard-tonight",
      "dashboard-guests",
      "dashboard-seating",
      "dashboard-share",
      "dashboard-access",
    ]);
  });

  it("every existing section appears exactly once across the groups (20 sections)", () => {
    const sections = DASHBOARD_GROUPS.flatMap((g) => g.sections);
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

  it("Tonight holds ExceptionInbox, Stats, HallMap, MealCounts, CateringFreeze; only Tonight is always open", () => {
    expect(DASHBOARD_GROUPS[0].sections).toEqual([
      "ExceptionInbox", "StatsSection", "HallMapSection", "MealCounts", "CateringFreeze",
    ]);
    expect(DASHBOARD_GROUPS.filter((g) => g.alwaysOpen).map((g) => g.id)).toEqual(["tonight"]);
  });
});

describe("dashboard groups — need counts (the badges)", () => {
  it("guests badge counts each guest needing the host once, plus seat requests", () => {
    const counts = groupNeedCounts({
      guests: [
        guest({ status: "INVITED" }), // hasn't replied
        guest({ status: "INVITED", source: "general", approved: false }), // waiting approval AND invited — once
        guest({ accessRequest: "step-free" }), // access request
        guest({ status: "INVITED", accessRequest: "entrance" }), // both — once
        guest({}), // confirmed, seated, nothing needed
        guest({ status: "DECLINED" }),
      ],
      seatRequests: 2,
      hasSeating: true,
    });
    expect(counts.guests).toBe(4 + 2);
    expect(counts.seating).toBe(0);
    expect(counts.tonight).toBe(0);
    expect(counts.share).toBe(0);
    expect(counts.access).toBe(0);
  });

  it("seating badge counts VIP guests without a seat, only with seating", () => {
    const guests = [
      guest({ mode: "assigned", seats: [] }),
      guest({ mode: "assigned", seats: [] }),
      guest({ mode: "assigned" }),
      guest({ mode: "choose", seats: [] }),
    ];
    expect(groupNeedCounts({ guests, seatRequests: 0, hasSeating: true }).seating).toBe(2);
    expect(groupNeedCounts({ guests, seatRequests: 0, hasSeating: false }).seating).toBe(0);
    // Seat requests are a seating-queue signal; seatless they cannot exist.
    expect(groupNeedCounts({ guests: [], seatRequests: 3, hasSeating: false }).guests).toBe(0);
  });

  it("no guests and no requests means no badges anywhere", () => {
    expect(groupNeedCounts({ guests: [], seatRequests: 0, hasSeating: true })).toEqual({
      tonight: 0, guests: 0, seating: 0, share: 0, access: 0,
    });
  });
});

describe("dashboard groups — nothing urgent hides", () => {
  const calm = { tonight: 0, guests: 0, seating: 0, share: 0, access: 0 };

  it("Tonight always starts open; a group with a need starts open; calm groups start collapsed", () => {
    expect(initialOpenGroups(calm)).toEqual({
      tonight: true, guests: false, seating: false, share: false, access: false,
    });
    expect(initialOpenGroups({ ...calm, guests: 4, seating: 1 })).toEqual({
      tonight: true, guests: true, seating: true, share: false, access: false,
    });
  });

  it("a need arriving by poll (0 → >0) auto-opens its group", () => {
    const open = initialOpenGroups(calm);
    expect(openGroupsOnNeedChange(calm, { ...calm, guests: 1 }, open).guests).toBe(true);
  });

  it("a host who collapsed a needy group is respected while the need merely changes size", () => {
    const open = { ...initialOpenGroups({ ...calm, guests: 4 }), guests: false };
    expect(openGroupsOnNeedChange({ ...calm, guests: 4 }, { ...calm, guests: 5 }, open).guests).toBe(false);
    expect(openGroupsOnNeedChange({ ...calm, guests: 4 }, { ...calm, guests: 0 }, open).guests).toBe(false);
  });

  it("every NeedsYou anchor resolves to the group that contains its section", () => {
    expect(groupForHash("#non-responders")).toBe("guests");
    expect(groupForHash("#seat-requests")).toBe("guests");
    expect(groupForHash("#access-requests")).toBe("guests");
    expect(groupForHash("#links")).toBe("share");
    expect(groupForHash("#vip")).toBe("seating");
    expect(groupForHash("#swap")).toBe("seating");
    expect(groupForHash("#meals")).toBe("tonight");
    expect(groupForHash("#print-plan")).toBe("share");
    expect(groupForHash("#dashboard-seating")).toBe("seating");
    expect(groupForHash("#dashboard-access")).toBe("access");
    expect(groupForHash("#nope")).toBeNull();
    expect(groupForHash("")).toBeNull();
  });
});

describe("dashboard division — composer shape (structural pin)", () => {
  const composer = read("src/components/Dashboard.tsx");
  const group = read("src/components/dashboard/DashboardGroup.tsx");

  it("renders every section exactly once, in group order", () => {
    // CI264: the seating sections live in SeatingSections.tsx; splice
    // its body at the composer's usage point so order is still proven
    // across the extraction, exactly once each.
    const seating = read("src/components/dashboard/SeatingSections.tsx");
    const composed = composer.replace(/<SeatingSections[^>]*\/>/, seating);
    const order = DASHBOARD_GROUPS.flatMap((g) => g.sections);
    let last = -1;
    for (const section of order) {
      const uses = composed.match(new RegExp(`<${section}[\\s>]`, "g")) ?? [];
      expect(uses, section).toHaveLength(1);
      const at = composed.indexOf(`<${section}`);
      expect(at, section).toBeGreaterThan(last);
      last = at;
    }
  });

  it("wraps the sections in the five groups, Tonight always open", () => {
    for (const g of DASHBOARD_GROUPS) {
      expect(composer).toContain(`groupProps("${g.id}")`);
    }
    expect(composer).toContain("useDashboardGroups");
  });

  it("collapsed groups stay mounted, expose aria-expanded, and still print", () => {
    // Mounted: collapse is visual only, so section state, polling and
    // the print targets survive a collapse.
    expect(group).toContain("aria-expanded");
    expect(group).toContain("aria-controls");
    expect(group).toContain("print:block");
    expect(group).not.toMatch(/open\s*&&\s*children/);
    expect(group).not.toMatch(/open\s*\?\s*children/);
  });

  it("group headings exist in both languages, language-pure", () => {
    expect(en.dashGroupTonight).toBe("Tonight");
    expect(en.dashGroupGuests).toBe("Guests & replies");
    expect(en.dashGroupSeating).toBe("Seating");
    expect(en.dashGroupShare).toBe("Share & print");
    expect(en.dashGroupAccess).toBe("Access & setup");
    expect(ar.dashGroupTonight).toBe("الليلة");
    expect(ar.dashGroupGuests).toBe("الضيوف والردود");
    expect(ar.dashGroupSeating).toBe("المقاعد");
    expect(ar.dashGroupShare).toBe("المشاركة والطباعة");
    expect(ar.dashGroupAccess).toBe("الوصول والإعداد");
    for (const key of ["dashGroupNeeds", "dashGroupNeedsOne"] as const) {
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key].replace("{count}", "")).not.toMatch(/[A-Za-z]/);
    }
  });
});
