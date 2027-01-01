import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("check11-c design depth: frame, single gold, event breadcrumb, skeleton wayfinding", () => {
  it("arch mark is one shared component, HostHeader no longer inlines it", () => {
    expect(existsSync("src/components/design/ArchMark.tsx")).toBe(true);
    const h = read("src/components/NavSpine.tsx");
    expect(h).toContain("ArchMark");
    expect(h).not.toContain("M5 21V11");
    expect(read("src/components/design/ArchMark.tsx")).toContain("M5 21V11");
  });
  it("nav pill is single-gold: Create ring yields when Create is active or inside an event", () => {
    const h = read("src/components/NavSpine.tsx");
    expect(h).not.toContain("vividNext"); // Design40: nav is quiet chrome, page owns vivid
    const css = read("src/app/globals.css");
    expect(css).toContain(".wayfinding-link.is-active.is-next");
  });
  it("breadcrumb carries the event parent on guests/duplicate (settings in rooms)", () => {
    const h = read("src/components/NavSpine.tsx");
    expect(h).toContain("parent");
    expect(h).toContain("wayfinding-crumb-parent");
    expect(read("src/components/GuestManager.tsx")).toContain("parent={event ?");
    // Transform4: no settings page/header — rooms carry wayfinding.
    expect(read("src/components/settings/SettingsHeaderSection.tsx")).not.toContain("parent={{");
    expect(read("src/components/DuplicateForm.tsx")).toContain("parent={{ href: `/events/${event.id}`, label: event.name }}");
  });
  it("skeleton header mirrors the wayfinding bar and deep crumbs, copy-free", () => {
    const s = read("src/components/shared/RouteSkeleton.tsx");
    expect(s).toContain("data-skeleton-wayfinding");
    expect(s).toContain("data-skeleton-crumbs");
    expect(s).not.toContain("useLang");
    expect(s).not.toContain("dict.");
  });
  it("occasion bar: back home, one quiet More, zero gold (pills deleted)", () => {
    // Design transformation B deleted the masthead action pills
    // that filled a phone screen. Stronger than "one gold pill":
    // the bar spends no gold at all — the room below owns the one
    // next step — and Settings/Report/Duplicate (demo: setup)
    // live in one quiet More, each a 44px target.
    const d = read("src/components/dashboard/DashboardHeader.tsx");
    expect(d).toContain('href={localizedHref("/home", lang)}');
    expect(d).toContain("dict.menuMyEvents");
    expect(d).toContain("<details");
    expect(d).toContain('id="settings-link"');
    expect(d).toContain("href={settingsHref}");
    expect(d).toContain("dict.eventSettings");
    expect(d).toContain("`/events/${event.id}/report`");
    expect(d).toContain("dict.reportTitle");
    expect(d).toContain("href={duplicateHref}");
    expect(d).toContain("isDemo ? dict.demoUseSetup : dict.duplicateEvent");
    expect(d).toContain("min-h-11");
    expect(d.match(/btn-primary/g) ?? []).toHaveLength(0);
    expect(d).not.toContain("FrameNavItem");
    expect(d).not.toContain("host-action-pill");
    expect(d).not.toContain("ScanLine"); // door is a room, not a header pill
    expect(d).not.toContain("PersonaPhoto"); // no masthead photo
  });
  it("no new copy, price, lock or bear on these surfaces", () => {
    for (const p of ["src/components/HostHeader.tsx", "src/components/shared/RouteSkeleton.tsx", "src/components/dashboard/DashboardHeader.tsx"]) {
      const s = read(p).toLowerCase();
      expect(s).not.toContain("seatmascot");
      expect(s).not.toContain("price");
    }
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
  });
});
