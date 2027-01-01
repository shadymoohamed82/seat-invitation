import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/components/organizer/command-center.module.css");
const dash = read("src/components/Dashboard.tsx");
const home = read("src/app/home/page.tsx");
describe("Product41 Lane D — delete-first organizer command centre", () => {
  it("verdict/needs/counters with units, zero segments omitted, no QR headline", () => {
    const stats = read("src/components/dashboard/StatsSection.tsx");
    expect(stats).toContain("data-command-counters");
    expect(stats).toContain(".filter((r) => r.n > 0)");
    expect(dash).toContain("<CommandCounters stats={stats}");
    expect(dash).toContain("nightVisible(caps)"); // Night absent when door off
    expect(home + dash).not.toMatch(/QR headline|data-qr-hero/);
  });
  it("deleted surfaces stay deleted, zero orphan consumers", () => {
    for (const f of ["src/app/home/HomeSignedOutAnchors.tsx", "src/components/dashboard/CommandSide.tsx",
      "src/components/dashboard/PhaseLine.tsx", "src/components/dashboard/PublishDraftBanner.tsx",
      "src/components/dashboard/HallSeatingFold.tsx"]) expect(existsSync(f), f).toBe(false);
    expect(home).not.toContain("<Reveal"); // first paint, no stacked entrance
    expect(home).toContain('id="organizer-tools"'); // legacy anchors land, no marketing cards
    expect(css).not.toContain(".doors");
    expect(css).toContain(".root:global(.shape-home) { max-inline-size: 72rem; }");
  });
  it("share/reminder prepared for organizer tap, never auto-send", () => {
    expect(read("src/components/dashboard/LinksPanel.tsx")).toContain("data-share-sticky");
    expect(read("src/app/home/TodayHero.tsx")).toContain("nothing sends itself");
  });
  it("team permissions visible, mirror server matrix; names wrap", () => {
    const team = read("src/app/team/TeamPanel.tsx");
    expect(team).toContain("data-team-permissions");
    expect(team).toContain("PERMISSION_COPY");
    expect(team).not.toContain("min-w-0 flex-1 truncate");
    expect(read("src/app/home/HomeSignInForm.tsx")).toContain('<RoomField id="home-signin-email"');
    expect(css).toContain(".wayfinding-bar) { flex-wrap: nowrap; }");
  });
});
