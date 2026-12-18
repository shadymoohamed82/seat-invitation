import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("check11-c design depth: frame, single gold, event breadcrumb, skeleton wayfinding", () => {
  it("arch mark is one shared component, HostHeader no longer inlines it", () => {
    expect(existsSync("src/components/design/ArchMark.tsx")).toBe(true);
    const h = read("src/components/HostHeader.tsx");
    expect(h).toContain("ArchMark");
    expect(h).not.toContain("M5 21V11");
    expect(read("src/components/design/ArchMark.tsx")).toContain("M5 21V11");
  });
  it("nav pill is single-gold: next-step ring only when nothing is active", () => {
    const h = read("src/components/HostHeader.tsx");
    expect(h).toContain("anyActive");
    expect(h).toContain('href === "/events/new" && !anyActive');
    const css = read("src/app/frame-unify.css");
    expect(css).toContain(".wayfinding-link.is-active.is-next");
  });
  it("breadcrumb carries the event parent on guests/settings/duplicate", () => {
    const h = read("src/components/HostHeader.tsx");
    expect(h).toContain("parent");
    expect(h).toContain("wayfinding-crumb-parent");
    expect(read("src/components/GuestManager.tsx")).toContain("parent={event ?");
    expect(read("src/components/settings/SettingsHeaderSection.tsx")).toContain("parent={{ href: `/events/${eventId}`, label: eventName }}");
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
    for (const i of ["Home", "Users", "ScanLine", "Settings", "FileText", "Copy"]) expect(d).toContain(i);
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
