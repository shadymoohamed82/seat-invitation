import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { winterEditionInSeason } from "@/lib/shared/edition-season";

const read = (p: string) => readFileSync(p, "utf8");

describe("pages audit — no stranded screens, no orphan public pages", () => {
  it("dashboard header exits home and reaches settings, report, duplicate", () => {
    // Occasion bar (design transformation B): back arrow exits to
    // the account home; the quiet More holds every other exit —
    // settings (stable id), the counts report, duplicate/demo
    // setup. No pill renderer, no stranded screen.
    const h = read("src/components/dashboard/DashboardHeader.tsx");
    expect(h).toContain('href={localizedHref("/home", lang)}');
    expect(h).toContain("dict.menuMyEvents");
    expect(h).toContain("<details");
    expect(h).toContain('id="settings-link"');
    expect(h).toContain("href={settingsHref}");
    expect(h).toContain("`/events/${event.id}/report`");
    expect(h).toContain("dict.reportTitle");
    expect(h).toContain("href={duplicateHref}");
    expect(h).not.toContain("FrameNavItem");
  });
  it("deleted/load-error/guest-closed/gate screens all carry an exit", () => {
    expect(read("src/components/dashboard/DashboardStates.tsx")).toContain('href="/home"');
    const invite = read("src/components/invite/InviteFlowStates.tsx");
    // Design29: one shared BrandExit carries the exit for every state.
    expect(invite).toContain("function BrandExit");
    expect(invite.split("<BrandExit />").length - 1).toBeGreaterThanOrEqual(3);
    expect(invite).toContain('href="/"');
    expect(read("src/components/dashboard/HostGate.tsx")).toContain('href="/home"');
  });
  it("operator surface is reachable by the operator only", () => {
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("isOperatorAccount(accountId)");
    expect(home).toContain('href="/operator"');
  });
  it("docs is linked, titled, and sample carries the public frame", () => {
    // Lane C (Eleven22): help links preserve the visitor's language —
    // the docs exit is localized, never a bare "/docs" that drops it.
    const help = read("src/app/help/page.tsx");
    expect(help).toContain('href: localizedHref("/docs", lang)');
    expect(help).not.toContain('href: "/docs"');
    expect(read("src/app/docs/layout.tsx")).toContain("generateMetadata");
    // Design40: sample wayfinding = one slim 48px bar (back to
    // its own door + make-it-yours), invitation owns the screen;
    // trust doors below the art, never the signed-in spine.
    const sample = read("src/app/templates/sample/[key]/page.tsx");
    expect(sample).toContain("data-sample-honesty");
    expect(sample).toContain("data-sample-make-yours");
    expect(sample).toContain('localizedHref("/help", lang)');
    expect(sample).toContain('localizedHref("/privacy", lang)');
    expect(sample).not.toContain("<PublicHeader");
    expect(sample).not.toContain("HostHeader");
    expect(read("src/components/design/PublicHeader.tsx")).toContain("data-public-header");
    expect(read("src/components/design/PublicFooter.tsx")).toContain("data-public-footer");
  });
  it("demo report badges its sample counts", () => {
    expect(read("src/app/events/[id]/report/page.tsx")).toContain("demoSampleCountsNote");
  });
  it("christmas edition is seasonal, design stays selectable", () => {
    expect(winterEditionInSeason(new Date(2026, 11, 16))).toBe(true);
    expect(winterEditionInSeason(new Date(2026, 6, 16))).toBe(false);
    expect(winterEditionInSeason(new Date(2027, 0, 10))).toBe(true);
    expect(() => read("src/components/design/EditionRibbon.tsx")).toThrow(); // dead file deleted
    expect(read("src/components/design/ChristmasEdition.tsx")).toContain("winterEditionInSeason()");
  });
});
