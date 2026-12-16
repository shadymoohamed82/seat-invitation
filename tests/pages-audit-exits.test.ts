import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { winterEditionInSeason } from "@/lib/shared/edition-season";

const read = (p: string) => readFileSync(p, "utf8");

describe("pages audit — no stranded screens, no orphan public pages", () => {
  it("dashboard header exits home and reaches the counts report", () => {
    const h = read("src/components/dashboard/DashboardHeader.tsx");
    // Frame unification (check11): destinations are data rendered
    // through the one FrameNavItem — the home exit is the first
    // destination, not hand-rolled markup.
    expect(h).toContain('href: "/home"');
    expect(h).toContain("FrameNavItem");
    expect(h).toContain("href: `/events/${event.id}/report`");
  });
  it("deleted/load-error/guest-closed/gate screens all carry an exit", () => {
    expect(read("src/components/dashboard/DashboardStates.tsx")).toContain('href="/home"');
    const invite = read("src/components/invite/InviteFlowStates.tsx");
    expect(invite.match(/href="\/" /g)?.length ?? invite.split('href="/"').length - 1).toBeGreaterThanOrEqual(3);
    expect(read("src/components/dashboard/HostGate.tsx")).toContain('href="/home"');
  });
  it("operator surface is reachable by the operator only", () => {
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("isOperatorAccount(accountId)");
    expect(home).toContain('href="/operator"');
  });
  it("docs is linked, titled, and sample carries wayfinding", () => {
    expect(read("src/app/help/page.tsx")).toContain('href: "/docs"');
    expect(read("src/app/docs/layout.tsx")).toContain("generateMetadata");
    expect(read("src/app/templates/sample/[key]/page.tsx")).toContain("wayfinding");
  });
  it("demo report badges its sample counts", () => {
    expect(read("src/app/events/[id]/report/page.tsx")).toContain("demoSampleCountsNote");
  });
  it("christmas edition is seasonal, design stays selectable", () => {
    expect(winterEditionInSeason(new Date(2026, 11, 16))).toBe(true);
    expect(winterEditionInSeason(new Date(2026, 6, 16))).toBe(false);
    expect(winterEditionInSeason(new Date(2027, 0, 10))).toBe(true);
    expect(read("src/components/design/EditionRibbon.tsx")).toContain("winterEditionInSeason()");
    expect(read("src/components/design/ChristmasEdition.tsx")).toContain("winterEditionInSeason()");
  });
});
