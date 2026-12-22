import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Cohesion system slice (2026-12-22): one share-card helper for
 * every metadata surface that forwards a link (root, templates,
 * solutions, invite) and no orphan CSS for surfaces that no
 * longer exist. Fail-first: both assertions failed at base —
 * eight hand-rolled openGraph blocks and 57 dead classes in
 * globals.css (7 in identity.css) named no live component.
 */
const read = (p: string) => readFileSync(p, "utf8");

const SHARE_SURFACES = [
  "src/app/layout.tsx",
  "src/app/templates/page.tsx",
  "src/app/solutions/page.tsx",
  "src/app/solutions/[slug]/page.tsx",
  "src/app/solutions/egypt/page.tsx",
  "src/app/solutions/egypt/[occasion]/page.tsx",
  "src/app/invite/[token]/page.tsx",
  "src/app/invite/general/[eventId]/page.tsx",
];

describe("cohesion22 system", () => {
  it("every share surface uses the one helper, never a hand-rolled card", () => {
    for (const p of SHARE_SURFACES) {
      const src = read(p);
      expect(src, p).toContain("publicShareMetadata(");
      expect(src, p).not.toContain("openGraph: {");
      expect(src, p).not.toContain('url: "/og-seal.png"');
    }
  });

  it("globals/identity carry no CSS for deleted surfaces", () => {
    const css = read("src/app/globals.css") + read("src/app/identity.css");
    for (const dead of [
      ".ds-occ-card", ".ds-occasion-row", ".ds-door-body",
      ".host-actions", ".host-keep-card", ".host-menu-sheet",
      ".night-seal-draw", ".night-viz-donut", ".night-viz-legend",
      ".shape-agent", ".shape-doors-grid", ".stat-share",
      ".template-live-preview", ".template-live-steps",
      ".world-ghost", ".chrome-border-strong",
    ]) {
      expect(css, dead).not.toContain(dead);
    }
  });

  it("nowhere-referenced dictionary keys are gone from both dicts", () => {
    const dicts = read("src/lib/i18n/en.ts") + read("src/lib/i18n/ar.ts");
    for (const dead of [
      "checkinsStarted", "bulkWhat", "statUnitPeople",
      "attendanceArrivedOf", "homeConfirmed", "homeArrived",
      "homeNoVenue", "rushInsideNow", "rushLast10", "rushQueued",
      "rushOffline",
    ]) {
      expect(dicts, dead).not.toContain(`${dead}:`);
    }
  });

  it("pricing is a gated money route in the bundle budgets", () => {
    const budgets = JSON.parse(read("scripts/bundle-budgets.json")) as {
      routes: { route: string; budgetKb: number }[];
    };
    const pricing = budgets.routes.find((r) => r.route === "/pricing");
    expect(pricing).toBeDefined();
    expect(pricing!.budgetKb).toBeGreaterThan(0);
  });
});
