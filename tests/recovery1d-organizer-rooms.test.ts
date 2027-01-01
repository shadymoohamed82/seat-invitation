/**
 * REC-1 P1-D organizer rooms declutter (fail-first).
 * Evidence: 390 EN/AR before-screenshots (demo + confirmation-only
 * + signed-in empty home). Defects pinned here:
 *  - signed-in empty home had TWO gold create CTAs (TodayHero +
 *    TeachingEmptyState) saying "first occasion" twice;
 *  - Guests room stacked purpose line + summary verdict + a second
 *    "Guests" heading inside the list card;
 *  - room-door status + header venue/date truncated mid-word at 390;
 *  - "Showing 12 of 12" counter carried no unit.
 * Characterisation: Night absent when door OFF, fact line units.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  homeFactLine,
  visiblePlaces,
} from "@/components/dashboard/dashboardPlaces";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(p, "utf8");

describe("P1-D account home: one verdict, one gold next step", () => {
  it("empty home does not repeat Today in a teaching card", () => {
    const home = read("src/app/home/page.tsx");
    expect(home).not.toContain("<TeachingEmptyState");
    const hero = read("src/app/home/TodayHero.tsx");
    // Exactly one gold action in the hero; sample stays a quiet link.
    expect(hero.match(/btn-primary/g)).toHaveLength(1);
    expect(hero).toContain("/templates/sample/wedding");
    expect(hero).toContain("occasionsSample");
  });

  it("dead duplicate empty copy is deleted, sample copy stays", () => {
    const copy = read("src/lib/help-journeys.ts");
    expect(copy).not.toContain("occasionsTitle");
    expect(copy).not.toContain("occasionsAction");
    expect(copy).toContain("occasionsSample");
    expect(copy).toContain("guestsExample");
  });
});

describe("P1-D Guests room: summary is the verdict, one heading", () => {
  it("dashboard passes GuestsSummary as the room verdict", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("verdict={");
    expect(dash).toContain("<GuestsSummary guests={guests} />");
    // Embedded manager must not say the counts a second time.
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).toContain("summaryInRoom");
    expect(gm).toContain("{!embedded && <GuestsSummary guests={guests} />}");
  });

  it("embedded list drops its duplicate Guests heading", () => {
    const list = read("src/components/guests/GuestListSection.tsx");
    expect(list).toContain("hideHeading");
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).toContain("hideHeading={embedded}");
  });
});

describe("P1-D no mid-word truncation at 390", () => {
  it("hall/seating fold label wraps instead of truncating (Rebuild38)", () => {
    const fold = read("src/components/dashboard/HallSeatingFold.tsx");
    expect(fold).not.toContain("truncate");
  });

  it("occasion header venue/date wraps instead of truncating", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    // The h1 name may truncate (one line bar); venue/date may not.
    const meta = header.slice(header.indexOf('<p className="chrome-ink-2 min-w-0 flex-1'));
    expect(meta).not.toContain("truncate");
  });
});

describe("P1-D counters carry units", () => {
  it("guest filter showing-count names its unit EN + AR", () => {
    expect(getDict("en").guestFilterShowing).toContain("guests");
    expect(getDict("ar").guestFilterShowing).toContain("ضيف");
  });
});

describe("P1-D characterisation: settled rooms hold", () => {
  it("Night absent when door OFF, present when ON", () => {
    const off = visiblePlaces({ hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false });
    expect(off.map((p) => p.id)).toEqual(["home", "guests", "invitation"]);
    const on = visiblePlaces({ hasHall: true, hasSeating: true, hasDoor: true, hasMeals: true });
    expect(on.map((p) => p.id)).toEqual(["home", "guests", "invitation", "night"]);
  });

  it("home fact line carries people units EN + AR", () => {
    const s = { invited: 12, confirmed: 8, pending: 4, declined: 0, arrived: 0, pendingApproval: 0 };
    expect(homeFactLine(s, en)).toContain("8 people confirmed");
    expect(homeFactLine(s, ar)).toContain("8 شخصًا");
  });
});
