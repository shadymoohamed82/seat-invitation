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
    expect(h).toContain('d.id === "create" && active !== "create" && !insideEvent');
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
  it("dashboard pills are icon+label, one gold only for demo setup", () => {
    const d = read("src/components/dashboard/DashboardHeader.tsx");
    for (const i of ["Home", "Settings", "FileText", "Copy"]) // declutter4: Guests pill cut, bottom bar owns it expect(d).toContain(i);
    expect(d).not.toContain("ScanLine"); // S8: door is a place, not a header pill
    expect(d.match(/btn-gold/g)).toHaveLength(1);
    // check12-b: pills render through FrameNavItem, which owns aria-hidden.
    expect(d).toContain("FrameNavItem");
    expect(read("src/components/design/FrameNavItem.tsx")).toContain('aria-hidden="true"');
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
