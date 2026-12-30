import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(process.cwd(), p));

// Slice C — audit F7 (no route loading) + F10/P1-7 (home business
// nav + settings group nav have no active state / scroll-spy).
const ROUTES: [string, string][] = [
  ["src/app/home/loading.tsx", "home"],
  ["src/app/events/[id]/loading.tsx", "dashboard"],
  ["src/app/events/[id]/guests/loading.tsx", "guests"],
  ["src/app/events/[id]/settings/loading.tsx", "settings"],
  ["src/app/events/[id]/duplicate/loading.tsx", "duplicate"],
  ["src/app/events/[id]/report/loading.tsx", "report"],
  ["src/app/templates/loading.tsx", "templates"],
  ["src/app/halls/new/loading.tsx", "hall-new"],
  ["src/app/help/loading.tsx", "trust"],
  ["src/app/privacy/loading.tsx", "trust"],
];

describe("clarity3 slice C — per-route loading skeletons", () => {
  it("every named route has a shaped loading.tsx delegating to RouteSkeleton", () => {
    for (const [file, variant] of ROUTES) {
      expect(exists(file), file).toBe(true);
      const src = read(file);
      expect(src).toContain("RouteSkeleton");
      expect(src).toContain(`variant="${variant}"`);
    }
  });

  it("guest/door surfaces get their own shape, never the organizer skeleton (persona-true)", () => {
    // Detail30: guest = sealed arch card, door = scan card + rows.
    // Copy-free, aria-busy, no RouteSkeleton/wayfinding bleed.
    for (const file of [
      "src/app/invite/[token]/loading.tsx",
      "src/app/invite/general/[eventId]/loading.tsx",
      "src/app/door/loading.tsx",
    ]) {
      expect(exists(file), file).toBe(true);
      const src = read(file);
      expect(src, file).not.toContain("RouteSkeleton");
      expect(src, file).not.toContain("data-skeleton-wayfinding");
      expect(src, file).toContain('aria-busy="true"');
      expect(src, file).not.toContain("dict.");
    }
    expect(exists("src/app/checkin/loading.tsx")).toBe(false); // 308 to /door
  });

  it("skeleton is content-shaped, aria-busy, copy-free, reduced-motion still", () => {
    const src = read("src/components/shared/RouteSkeleton.tsx");
    expect(src).toContain('aria-busy="true"');
    expect(src).toContain('aria-hidden="true"');
    expect(src).toContain("skeleton");
    // No language copy: shell language may be unknown at loading time.
    expect(src).not.toContain("useLang");
    expect(src).not.toContain("dict.");
    expect(src).not.toMatch(/>[A-Za-z\u0600-\u06FF][^<{]*</);
    // Wrapper widths match the real pages (no layout shift on swap).
    expect(src).toContain("max-w-3xl");
    expect(src).toContain("max-w-5xl");
    expect(src).toContain("max-w-6xl");
    expect(src).toContain("lg:ps-72");
    // Existing .skeleton sweep is static under reduced motion.
    expect(read("src/app/globals.css")).toMatch(
      /prefers-reduced-motion: reduce\) \{\s*\.rise,\s*\.skeleton/,
    );
  });
});

describe("clarity3 slice C — active-state organization", () => {
  it("shared scroll-spy hook mirrors HostMenu's band, click sets active", () => {
    const src = read("src/components/shared/useScrollSpy.ts");
    expect(src).toContain("IntersectionObserver");
    expect(src).toContain('rootMargin: "-15% 0px -70% 0px"');
    expect(src).toContain("disconnect");
  });

  it("home business assets are rows, nav chips deleted (Design42 S5)", () => {
    // The scroll-spy chip row duplicated the sections it jumped
    // to; asset disclosure rows carry the anchors themselves.
    const biz = read("src/app/home/HomeBusiness.tsx");
    expect(biz).not.toContain("<HomeBusinessNav");
    expect(biz).not.toContain('from "./HomeBusinessNav"');
    for (const id of ['id="calendar"', 'id="clients"', 'id="team"', 'id="repeat"']) {
      expect(biz, id).toContain(id);
    }
  });

  it("no settings group nav — rooms light the current place (Transform4)", () => {
    const src = read("src/components/settings/SettingsHeaderSection.tsx");
    expect(src).not.toContain("useScrollSpy");
    expect(read("src/components/dashboard/DashboardPlace.tsx")).toContain("hidden={!active}");
  });

  it("active pill is unmistakable in CSS and shift-free (same box)", () => {
    const css = read("src/app/identity.css");
    expect(css).toContain(".anchor-nav-link.is-active");
    expect(css).toContain(".anchor-nav-link:focus-visible");
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\.anchor-nav-link\{transition:none\}\}/);
  });
});
