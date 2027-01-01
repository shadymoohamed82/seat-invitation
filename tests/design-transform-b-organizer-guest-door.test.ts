import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  nightVisible,
  sectionsForPlace,
  visiblePlaces,
} from "@/components/dashboard/dashboardPlaces";

const read = (p: string) => readFileSync(p, "utf8");
const caps = (over: Partial<Parameters<typeof nightVisible>[0]> = {}) => ({
  hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false, ...over,
});

describe("slice B rooms: Night exists only when the door is on", () => {
  it("confirmation-only and hall/meals-only have exactly three rooms", () => {
    expect(visiblePlaces(caps()).map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
    expect(nightVisible(caps({ hasHall: true, hasSeating: true, hasMeals: true }))).toBe(false);
    expect(visiblePlaces(caps({ hasHall: true })).map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
  });
  it("door on adds Night; hall lives Home, meals live Guests", () => {
    expect(nightVisible(caps({ hasDoor: true }))).toBe(true);
    const hallOnly = caps({ hasHall: true, hasSeating: true, hasMeals: true });
    expect(sectionsForPlace("home", hallOnly)).toContain("HallMapSection");
    expect(sectionsForPlace("guests", hallOnly)).toContain("MealCounts");
    expect(sectionsForPlace("night", caps({ hasDoor: true }))).toContain("DoorCredentialPanel");
    expect(sectionsForPlace("night", caps({ hasDoor: true, hasHall: true }))).not.toContain("HallMapSection");
  });
});

describe("slice B deletions (delete/merge first)", () => {
  it("dashboard masthead photo/pills and KPI ledger are gone", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).not.toContain("PersonaPhoto");
    expect(header).not.toContain("host-masthead-photo");
    const stats = read("src/components/dashboard/StatsSection.tsx");
    expect(stats).not.toContain("NightViz");
    expect(stats).not.toContain("stat-ledger");
    expect(stats).not.toContain("attendancePct}%");
  });
  it("door counts live once: no percent headline, no still-outside repeat", () => {
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).not.toContain("doorProgressPct");
    expect(shell).not.toContain("doorStillOutsideCount");
    expect(shell).not.toContain("doorPinSetMark");
  });
  it("guests summary owns counts; filter chips carry no bare counts", () => {
    expect(read("src/components/guests/GuestsSummary.tsx")).toContain("data-guests-summary");
    expect(read("src/components/GuestManager.tsx")).toContain("<GuestsSummary");
    expect(read("src/components/guests/GuestFilterBar.tsx")).not.toContain("formatFilterCount(counts[status]");
    expect(read("src/components/guests/GuestListSection.tsx")).not.toContain("({totalGuests})");
  });
  it("account home: no edition ribbon, no mini hall map on every card", () => {
    expect(read("src/app/home/page.tsx")).not.toContain("EditionRibbon");
    expect(read("src/app/home/EventCard.tsx")).not.toContain("<SeatMap");
  });
  it("guest reply is sticky and ticket calendar is quiet, not filled", () => {
    expect(read("src/components/invite/ConfirmStep.tsx")).toContain("data-sticky-reply");
    const entry = read("src/components/invite/EntryCard.tsx");
    expect(entry).not.toContain('className="btn-primary block rounded-full');
  });
  it("guest/door surfaces carry no price/lock/registration copy keys", () => {
    for (const p of ["src/components/door/door-shell.tsx", "src/components/invite/EntryCard.tsx", "src/components/invite/ConfirmStep.tsx"]) {
      expect(read(p)).not.toMatch(/dict\.(price|pricing|lock|register|signUp)/);
    }
  });
});
