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
  it("places are a numbered editorial index, not eyebrow-only", () => {
    expect(read("src/components/dashboard/DashboardPlace.tsx")).toContain("host-index");
    // Transform4: SettingsGroup deleted with the settings page.
    expect(() => read("src/components/settings/SettingsGroup.tsx")).toThrow();
  });
  it("mastheads: no opacity secondary text (design3: SaaS action pills supersede quiet links)", () => {
    for (const f of [
      "src/components/dashboard/DashboardHeader.tsx",
      "src/components/settings/SettingsHeaderSection.tsx",
      "src/components/DemoBanner.tsx",
    ]) {
      const s = read(f);
      expect(s, f).not.toContain("opacity-70");
      expect(s, f).not.toMatch(/#[0-9A-Fa-f]{6}/);
    }
    // check12-b: pill class lives in FrameNavItem; header renders through it.
    expect(read("src/components/dashboard/DashboardHeader.tsx")).toContain("FrameNavItem");
    expect(read("src/components/design/FrameNavItem.tsx")).toContain("host-action-pill");
  });
  it("stats are a ledger, not four boxes", () => {
    const s = read("src/components/dashboard/StatsSection.tsx");
    expect(s).toContain("stat-ledger");
    expect(s).not.toContain("shadow-sm");
  });
});
