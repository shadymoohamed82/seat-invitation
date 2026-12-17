/**
 * Test-inventory gate (quality-proof slice, 2026-12-17).
 *
 * The inventory in scripts/test-inventory.ts is the honest map of
 * what runs on every push, what runs weekly/manual, and what is
 * unproven (k6 night-300, visual baselines, Neon PITR, alerting,
 * coverage, real phone). This test fails when reality drifts from
 * that map: a CI job/command removed, a package script or scripts/
 * file added unclassified, a new skipped/todo/only test parked, a
 * documented check whose command does not exist, or docs claiming
 * baselines/coverage the tree does not have.
 *
 * It proves the map is accurate — it does not prove any gate
 * passed. Thousands of green tests are not product readiness.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALLOWED_SKIPS, INVENTORY, REQUIRED_CI_JOBS } from "../scripts/test-inventory";
import { checkInventory } from "../scripts/test-inventory-check";

describe("test inventory gate", () => {
  it("inventory matches the tree (CI, scripts, skips, baselines, docs)", () => {
    const check = checkInventory(process.cwd());
    expect(check.problems).toEqual([]);
    expect(check.ok).toBe(true);
    expect(check.entries).toBe(INVENTORY.length);
    expect(check.ciJobs.sort()).toEqual(REQUIRED_CI_JOBS.map((j) => j.job).sort());
  });

  it("fails loudly on a tree that does not match (negative control)", () => {
    const bad = checkInventory("/nonexistent-root");
    expect(bad.ok).toBe(false);
    expect(bad.problems.length).toBeGreaterThan(3);
  });

  it("unproven stays unproven until a runnable proof exists", () => {
    const byId = new Map(INVENTORY.map((e) => [e.id, e]));
    // visual-baselines left this list 2026-12-17 (CI362 root fix):
    // its 48 baselines are committed, so it is partial/manual —
    // pinned explicitly below, never silently upgraded to proven.
    expect(byId.get("visual-baselines")?.status).toBe("partial");
    expect(byId.get("visual-baselines")?.where).toBe("manual-local");
    for (const id of [
      "load-k6-night-300",
      "backup-cadence-offsite",
      "neon-pitr-drill",
      "alerting-sentry-uptime",
      "coverage",
      "real-phone",
    ])
      expect(byId.get(id)?.status, id).toBe("unproven");
    // Screens is weekly/manual by decision, never a push gate claim.
    expect(byId.get("screens-matrix")?.where).toBe("ci-weekly-manual");
    // Lighthouse performance/SEO warn — tightening is a recorded
    // decision with baseline numbers, not a drive-by edit.
    const rc = JSON.parse(readFileSync(".lighthouserc.json", "utf8")) as {
      ci: { assert: { assertions: Record<string, [string, { minScore: number }]> } };
    };
    const a = rc.ci.assert.assertions;
    expect(a["categories:accessibility"]).toEqual(["error", { minScore: 0.9 }]);
    expect(a["categories:best-practices"]).toEqual(["error", { minScore: 0.85 }]);
    expect(a["categories:performance"][0]).toBe("warn");
    expect(a["categories:seo"][0]).toBe("warn");
  });

  it("exactly one named skip rides in the suite, with its reason", () => {
    const check = checkInventory(process.cwd());
    expect(check.skips).toHaveLength(ALLOWED_SKIPS.length);
    expect(ALLOWED_SKIPS[0].reason.length).toBeGreaterThan(20);
  });
});
