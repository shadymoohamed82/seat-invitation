/**
 * Check12 slice C — pre-marketing comprehensive testing plan.
 * Pins the plan as code: gates cover journeys/concurrency/backup/
 * load/lighthouse/screens/flag-on, every evidence file exists, the
 * screens matrix is the full EN/AR x 390/1280 x light/dark cross
 * product, percentile math is nearest-rank, the load preview is
 * read-only + loopback-guarded, and the doc states the safety
 * constants. No DB, no network, no server.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  GATES,
  SCREENS,
  allEvidence,
  percentile,
  screensMatrix,
  summarize,
} from "../scripts/premarketing/plan";
import { checkPlan } from "../scripts/premarketing-check";
import { PREVIEW_PATHS, previewVerdict } from "../scripts/load-preview-p95";
import { assertLoopbackLoadTarget } from "../scripts/load-target-guard";

describe("gate coverage", () => {
  it("covers every pre-marketing gate exactly once, in order", () => {
    expect(GATES.map((g) => g.id)).toEqual([
      "journeys",
      "concurrency",
      "backup-restore",
      "load-p95",
      "lighthouse",
      "screens-matrix",
      "flag-on",
    ]);
    for (const g of GATES) {
      expect(g.command.length).toBeGreaterThan(0);
      expect(g.evidence.length).toBeGreaterThan(0);
      expect(g.proves.length).toBeGreaterThan(40);
    }
  });

  it("every evidence file exists in the tree (plan cannot rot silently)", () => {
    for (const p of allEvidence()) expect(existsSync(p), p).toBe(true);
    expect(checkPlan(process.cwd()).ok).toBe(true);
  });

  it("checkPlan fails loudly on a tree missing evidence", () => {
    const bad = checkPlan("/nonexistent-root");
    expect(bad.ok).toBe(false);
    expect(bad.missing.length).toBe(allEvidence().length);
  });
});

describe("screens matrix EN/AR x 390/1280 x light/dark", () => {
  it("is the full cross product with unique shot names", () => {
    const cells = screensMatrix();
    expect(cells).toHaveLength(SCREENS.length * 2 * 2 * 2);
    expect(new Set(cells.map((c) => c.shot)).size).toBe(cells.length);
    expect(cells.map((c) => c.shot)).toContain("invite-ar-390-dark");
    expect(cells.map((c) => c.shot)).toContain("door-en-1280");
    for (const persona of ["stranger", "organizer", "guest", "door"])
      expect(cells.some((c) => c.persona === persona)).toBe(true);
  });
});

describe("latency math", () => {
  it("percentile is nearest-rank and empty-safe", () => {
    const s = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(s, 50)).toBe(50);
    expect(percentile(s, 95)).toBe(95);
    expect(percentile(s, 99)).toBe(99);
    expect(percentile([], 95)).toBe(0);
    expect(percentile([7], 95)).toBe(7);
  });

  it("summarize reports count/errors/p95/max", () => {
    const sum = summarize([10, 20, 30, 40], 1);
    expect(sum).toMatchObject({ count: 4, errors: 1, max: 40 });
    expect(sum.p95).toBe(40);
  });

  it("preview verdict fails on errors, empty samples, or p95 over budget", () => {
    const ok = { "/": summarize([10, 20], 0) };
    expect(previewVerdict(ok, 1000).ok).toBe(true);
    expect(previewVerdict({ "/": summarize([10], 1) }, 1000).ok).toBe(false);
    expect(previewVerdict({ "/": summarize([], 0) }, 1000).ok).toBe(false);
    expect(previewVerdict({ "/": summarize([2000], 0) }, 1000).failures[0]).toContain("p95");
  });
});

describe("load preview safety", () => {
  it("only previews public read-only paths", () => {
    expect([...PREVIEW_PATHS]).toEqual([
      "/",
      "/templates",
      "/templates/sample/wedding",
      "/api/health",
    ]);
    const src = readFileSync("scripts/load-preview-p95.ts", "utf8");
    expect(src).toContain('method: "GET"');
    expect(src).not.toMatch(/method:\s*"(POST|PUT|PATCH|DELETE)"/);
  });

  it("loopback guard refuses the live site before any request", () => {
    expect(() => assertLoopbackLoadTarget("https://seat-invitation.vercel.app")).toThrow(
      /Refusing to load-test non-loopback/,
    );
    expect(() => assertLoopbackLoadTarget("http://localhost:3000")).not.toThrow();
  });
});

describe("plan doc", () => {
  const doc = readFileSync("docs/comprehensive-testing.md", "utf8");
  it("states entry/exit criteria and every gate", () => {
    for (const needle of [
      "Entry criteria",
      "Exit criteria",
      "Persona journeys",
      "Concurrency",
      "Backup / restore drill",
      "Load p95 preview",
      "Lighthouse baseline",
      "Screens matrix EN/AR",
      "Flag-on readiness",
      "72 cells",
    ])
      expect(doc).toContain(needle);
  });

  it("keeps the constants and honest limits explicit", () => {
    for (const needle of [
      "no test data on live",
      "no automatic sending",
      "no flag flips",
      "CRON_SECRET",
      "Lighthouse is not load proof",
      "not drilled",
      "never loosen a threshold",
    ])
      expect(doc).toContain(needle);
  });
});
