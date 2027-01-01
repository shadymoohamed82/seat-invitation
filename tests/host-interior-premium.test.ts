import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");

describe("premium host interiors (slice 1)", () => {
  it("dashboard + settings share the host-interior grammar on calm chrome", () => {
    expect(read("src/components/Dashboard.tsx")).toContain("host-interior chrome-bg");
    expect(read("src/components/Dashboard.tsx")).not.toContain("background: theme.bg");
    // Transform4: settings fields live inside the dashboard's
    // host-interior rooms — no second page chrome.
    expect(read("src/components/SettingsForm.tsx")).not.toContain("host-interior");
    const css = read("src/app/globals.css");
    expect(css).toContain(".host-interior .card-admin");
    expect(css).toContain(".stat-ledger");
    expect(css).toContain(".host-index");
  });
  it("places are purpose-led rooms, not a numbered index", () => {
    // Rooms are not a sequence to number: each place leads with
    // its name, one plain purpose line in the host's language,
    // a needs dot whose count is spoken (sr-only), and one quiet
    // next step. Room doors name the strength inside each room.
    const place = read("src/components/dashboard/DashboardPlace.tsx");
    expect(place).toContain("data-place={placeId}");
    expect(place).toContain("dict[def.labelKey]");
    expect(place).toContain("dict[def.purposeKey]");
    expect(place).toContain("data-place-needs-dot");
    expect(place).toContain("formatNeedsCount");
    expect(place).toContain("data-place-next={placeId}");
    expect(place).not.toContain("host-index");
    // Rebuild38: room-door cards deleted — the room bar/rail is
    // the one way between rooms, no duplicate entry points.
    expect(() => read("src/components/dashboard/RoomDoors.tsx")).toThrow();
    // Transform4: SettingsGroup deleted with the settings page.
    expect(() => read("src/components/settings/SettingsGroup.tsx")).toThrow();
  });
  it("mastheads: no opacity secondary text; occasion bar is quiet links, no pills", () => {
    for (const f of [
      "src/components/dashboard/DashboardHeader.tsx",
      "src/components/settings/SettingsHeaderSection.tsx",
      "src/components/DemoBanner.tsx",
    ]) {
      const s = read(f);
      expect(s, f).not.toContain("opacity-70");
      expect(s, f).not.toMatch(/#[0-9A-Fa-f]{6}/);
    }
    // Design transformation B: the masthead pills are deleted;
    // the bar is back + name + one quiet More (Settings · Report
    // · Duplicate), zero gold, every target 44px.
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).not.toContain("FrameNavItem");
    expect(header).not.toContain("host-action-pill");
    expect(header).not.toContain("btn-primary");
    expect(header).toContain('href={localizedHref("/home", lang)}');
    expect(header).toContain("<details");
    expect(header).toContain("min-h-11");
  });
  it("stats are exceptions only; counts live once in Guests", () => {
    // The KPI ledger repeated the same people four ways and is
    // deleted. What remains: the demo sample note and the stale
    // line (seat shortfalls are a Needs-you row, Design40 S1).
    // Reply counts live once, with units,
    // in the Guests summary.
    const s = read("src/components/dashboard/StatsSection.tsx");
    expect(s).not.toContain("stat-ledger");
    expect(s).not.toContain("shadow-sm");
    expect(s).not.toContain("stats.shortfalls");
    expect(read("src/components/dashboard/ExceptionInbox.tsx")).toContain("needsShortfall");
    expect(s).toContain("dict.demoSampleCountsNote");
    expect(s).toContain("dict.dashboardStale");
    const summary = read("src/components/guests/GuestsSummary.tsx");
    expect(summary).toContain("data-guests-summary");
    expect(summary).toContain("formatPartyPeople");
  });
});
