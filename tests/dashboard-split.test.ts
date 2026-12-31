/**
 * Wave 3 (Frontend) — Dashboard split proof test.
 *
 * Dashboard.tsx (634 lines) was split into a thin composer plus
 * focused pieces under src/components/dashboard/:
 *   - useDashboard.ts — all state, loading, 3s poll, handlers
 *   - DashboardHeader.tsx — title + nav links + door explainer
 *   - HallMapSection.tsx — hall map + photo + VIP tap hints
 *   - DashboardStates.tsx — deleted / error / skeleton screens
 *   - dashboardDerived.ts — the pure guest-list derivations,
 *     host hrefs, and selected-seat label the composer computed
 *     inline before.
 *
 * The repo has no DOM test setup (node env, no testing-library —
 * see tests/seating-rules-ui.test.ts header), so the moved logic is
 * pinned here at the level it can be: the pure derivations are
 * tested directly, and the split's shape is pinned structurally
 * (composer thin, handlers live in the hook, each section's copy
 * lives in its own file). The rendered result is pinned by
 * `npm run verify:screens` (dashboard EN+AR, light+dark, 1280+390).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  deriveGuestLists,
  hostHref,
  selectedSeatLabel,
} from "@/components/dashboard/dashboardDerived";
import type { GuestView, SeatView } from "@/lib/types";

function makeGuest(overrides: Partial<GuestView>): GuestView {
  return {
    id: "g1",
    eventId: "e1",
    name: "Guest One",
    partySize: 1,
    token: null,
    entryCode: null,
    status: "INVITED",
    meal: null,
    note: null,
    mode: "choose",
    source: "private",
    approved: true,
    reminderSentAt: null,
    checkedInAt: null,
    createdAt: "2026-12-01T00:00:00",
    phone: null,
    accessRequest: null,
    seats: [],
    ...overrides,
  } as GuestView;
}

function makeSeat(overrides: Partial<SeatView>): SeatView {
  return {
    id: "s1",
    tableId: "t1",
    tableLabel: "T-01",
    tableKind: "round",
    label: "2",
    tableVip: false,
    tableX: 0,
    tableY: 0,
    ...overrides,
  } as SeatView;
}

describe("dashboardDerived — guest lists (moved out of Dashboard.tsx)", () => {
  it("non-responders are INVITED only", () => {
    const lists = deriveGuestLists([
      makeGuest({ id: "a", status: "INVITED" }),
      makeGuest({ id: "b", status: "CONFIRMED" }),
      makeGuest({ id: "c", status: "DECLINED" }),
      makeGuest({ id: "d", status: "PENDING_APPROVAL" }),
    ]);
    expect(lists.nonResponders.map((g) => g.id)).toEqual(["a"]);
  });

  it("unseated excludes DECLINED and anyone with a seat; seated is seats > 0", () => {
    const seated = [{ tableLabel: "T-01", tableKind: "round" as const, seatLabel: "1" }];
    const lists = deriveGuestLists([
      makeGuest({ id: "a", status: "INVITED" }),
      makeGuest({ id: "b", status: "DECLINED" }),
      makeGuest({ id: "c", status: "CONFIRMED", seats: seated }),
      makeGuest({ id: "d", status: "CONFIRMED" }),
    ]);
    expect(lists.unseatedGuests.map((g) => g.id)).toEqual(["a", "d"]);
    expect(lists.seatedGuests.map((g) => g.id)).toEqual(["c"]);
  });

  it("vipUnseated counts assigned-mode guests with no seat only", () => {
    const seated = [{ tableLabel: "T-01", tableKind: "round" as const, seatLabel: "1" }];
    const lists = deriveGuestLists([
      makeGuest({ id: "a", mode: "assigned" }),
      makeGuest({ id: "b", mode: "assigned", seats: seated }),
      makeGuest({ id: "c", mode: "choose" }),
      // Sibling of the place badge: DECLINED VIP is not actionable.
      makeGuest({ id: "d", mode: "assigned", status: "DECLINED" }),
    ]);
    expect(lists.vipUnseated).toBe(1);
  });

  it("accessRequestCount counts guests with an access request; waitingApprovalCount counts general + unapproved (S-3 / NIT-5)", () => {
    const lists = deriveGuestLists([
      makeGuest({ id: "a", accessRequest: "step-free" }),
      makeGuest({ id: "b", accessRequest: "entrance" }),
      // General-link guest waiting on the host: counts.
      makeGuest({ id: "c", source: "general", approved: false }),
      // Private guest, unapproved: does not count.
      makeGuest({ id: "d", source: "private", approved: false }),
      // General guest already approved: does not count.
      makeGuest({ id: "e", source: "general", approved: true }),
      makeGuest({ id: "f" }),
    ]);
    expect(lists.accessRequestCount).toBe(2);
    expect(lists.waitingApprovalCount).toBe(2); // one predicate = server: unapproved INVITED/CONFIRMED, source-independent
  });

  it("waitingApprovalCount ignores the never-written PENDING_APPROVAL status", () => {
    // No code path ever writes status PENDING_APPROVAL (the general
    // registration writes INVITED + approved = 0); a guest carrying
    // that status with a private source and approved = true must not
    // be counted as waiting.
    const lists = deriveGuestLists([
      makeGuest({ id: "a", status: "PENDING_APPROVAL" }),
      makeGuest({ id: "b", status: "PENDING_APPROVAL", source: "general", approved: false }),
      makeGuest({ id: "c", status: "DECLINED", source: "general", approved: false }),
      makeGuest({ id: "d", status: "INVITED", source: "general", approved: false }),
    ]);
    expect(lists.waitingApprovalCount).toBe(1); // only d: server predicate
  });

  it("empty guest list derives empty lists and zero counts", () => {
    const lists = deriveGuestLists([]);
    expect(lists).toEqual({
      nonResponders: [],
      unseatedGuests: [],
      seatedGuests: [],
      vipUnseated: 0,
      accessRequestCount: 0,
      waitingApprovalCount: 0,
    });
  });
});

describe("dashboardDerived — hostHref + selectedSeatLabel", () => {
  it("appends the host secret, URL-encoded; bare path without one", () => {
    expect(hostHref("/events/e1/settings", "abc/def+ghi=")).toBe(
      "/events/e1/settings?host=abc%2Fdef%2Bghi%3D",
    );
    expect(hostHref("/events/e1/settings", null)).toBe("/events/e1/settings");
  });

  it("selected seat label is 'Table · Seat', empty when nothing matches", () => {
    const seats = [makeSeat({ id: "s1", tableLabel: "T-01", label: "2" })];
    expect(selectedSeatLabel(seats, "s1")).toBe("T-01 · 2");
    expect(selectedSeatLabel(seats, null)).toBe("");
    expect(selectedSeatLabel(seats, "nope")).toBe("");
  });
});

describe("dashboard split — structural pins", () => {
  const read = (p: string) =>
    fs.readFileSync(path.resolve("src/components", p), "utf8");
  const composer = read("Dashboard.tsx");
  const hook = read("dashboard/useDashboard.ts");
  const header = read("dashboard/DashboardHeader.tsx");
  const hallMap = read("dashboard/HallMapSection.tsx");
  const states = read("dashboard/DashboardStates.tsx");

  it("the composer is thin and delegates to the new pieces", () => {
    expect(composer.split("\n").length).toBeLessThanOrEqual(265); // +3: slice J AiJourneyStrip delegation
    for (const name of [
      "useDashboard",
      "DashboardHeader",
      "HallMapSection",
      "DashboardSkeleton",
      "DeletedView",
      "LoadErrorView",
    ]) {
      expect(composer).toContain(name);
    }
  });

  it("no fetching, polling, or action handler remains in the composer", () => {
    for (const marker of [
      "hostFetch(",
      "setInterval",
      "noticeForCode(",
      "setSuggestions(",
      "setSelectedSeatId(",
    ]) {
      expect(composer).not.toContain(marker);
    }
  });

  it("the hook owns loading, the 3s poll, and every action handler", () => {
    for (const marker of [
      "hostFetch(`/api/events/${eventId}`",
      "phasePollBaseMs(eventDate, Date.now(), true)",
      "patchSettings",
      "guestAction",
      "confirmVipAssign",
      "assignOne",
      "pickAssignGuest",
      "applySuggestion",
      "doSwap",
      "refreshSuggestions",
      "onSeatClick",
    ]) {
      expect(hook).toContain(marker);
    }
  });

  it("each moved section keeps its copy and hooks in its own file", () => {
    // Design transformation B: the occasion bar's quiet More holds
    // the exits directly — settings keeps its stable id on the
    // real link (anchors/tests land there), report and duplicate
    // beside it, no pill renderer in between.
    expect(header).toContain('id="settings-link"');
    expect(header).toContain("href={settingsHref}");
    expect(header).toContain("dict.eventSettings");
    expect(header).toContain("dict.reportTitle");
    expect(header).toContain("dict.duplicateEvent");
    expect(header).not.toContain("FrameNavItem");
    // S8: door explainer lives in the Door place, not the header.
    // S4: demoted from the Night lead into the checklist row's fold.
    expect(header).not.toContain("dict.doorCheckInWhat");
    expect(composer).not.toContain("dict.doorCheckInWhat");
    const checklist = read("dashboard/DoorSetupChecklist.tsx");
    expect(checklist).toContain("dict.doorCheckInWhat");
    expect(checklist).toContain("dict.doorCheckInWhatNameList");
    expect(hallMap).toContain("SeatMap");
    expect(hallMap).toContain("dict.vipTapSeat");
    expect(hallMap).toContain("dict.vipSelectedSeat");
    expect(hallMap).toContain("dict.accessStepFreeTables");
    expect(hallMap).toContain("dict.editMap");
    expect(states).toContain("dict.eventDeletedTitle");
    // R2-5: aria-busy is owned once by LoadingRegion in the shared
    // loading leaf; the states file consumes it with a named label.
    expect(states).toContain("LoadingRegion");
    expect(states).toContain("dict.dashboardLoading");
  });
});
