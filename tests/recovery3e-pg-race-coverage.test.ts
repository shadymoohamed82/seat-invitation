/**
 * REC-3E — coverage honesty pins for the concurrency proofs.
 *
 * What CI actually proves, pinned so it cannot silently shrink:
 * - pg-race job (push/PR/dispatch): real Postgres 16, verified
 *   TLS, PG_RACE_REQUIRED=1, `npm run test:pg-race` = booking
 *   races + door races (scenario names pinned below).
 * - concurrency job: scripts/concurrency-test.ts, 24 processes
 *   racing one seat — on SQLite only. It refuses DATABASE_URL,
 *   so it can never be mistaken for Postgres proof; the same
 *   invariant on Postgres lives in tests/pg-race-seat-races.test.ts
 *   (local scratch proof until the pg-race job runs it — the
 *   workflow change is reported in the REC-3E package, workflows
 *   are outside that slice).
 * - The 300-guest night (scripts/k6/night-300.js) EXISTS but no
 *   CI job runs k6: it is a manual scratch-only scenario, and
 *   its shape is 300 guests arriving at 60 confirms/min — a
 *   night at event scale, NOT 300 concurrent requests. These
 *   pins keep that distinction true in the tree: if a future
 *   change wires k6 into CI, update this file in the same
 *   package and say what numbers it produced.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("REC-3E pg-race coverage pins", () => {
  it("test:pg-race runs booking races AND door races, required", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["test:pg-race"]).toContain("pg-race-booking.ts all");
    expect(pkg.scripts["test:pg-race"]).toContain("pg-race-door.ts all");
    expect(pkg.scripts["test:pg-race"]).toContain("PG_RACE_REQUIRED=1");
  });

  it("booking race registry keeps every decline/double scenario", () => {
    const src = read("scripts/pg-race-booking.ts");
    for (const name of [
      "party",
      "hold-decline",
      "confirm-decline",
      "confirm-decline-vip",
      "double-confirm",
      "change-decline",
      "double-change",
      "swap-decline",
      "assign-decline",
    ]) {
      expect(src, name).toMatch(new RegExp(`"?${name}"?:`));
    }
    expect(src).toContain("enforcePgRaceGate");
  });

  it("door race registry keeps its four scenarios", () => {
    const src = read("scripts/pg-race-door.ts");
    for (const name of [
      "checkin",
      "walkin-capacity",
      "admit-decline",
      "general-cap",
    ]) {
      expect(src, name).toMatch(new RegExp(`"?${name}"?:`));
    }
  });

  it("the same-seat/expiry/tenant/swap-swap proof file exists and is gated", () => {
    const src = read("tests/pg-race-seat-races.test.ts");
    for (const name of [
      "same-seat-hold",
      "same-seat-confirm",
      "expiry-race",
      "tenant-race",
      "swap-swap",
    ]) {
      expect(src, name).toContain(name);
    }
    expect(src).toContain("pgRaceGate");
    expect(src).toContain("skip = NOT a pass");
  });

  it("concurrency job is SQLite-only and refuses a live DATABASE_URL", () => {
    const src = read("scripts/concurrency-test.ts");
    expect(src).toContain("assertScratchConcurrencyEnv");
    expect(src).toContain("scratch-only");
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("npm run test:concurrency");
  });

  it("300-guest k6 night exists, is manual, and is not 300 concurrent", () => {
    const k6 = read("scripts/k6/night-300.js");
    expect(k6.length).toBeGreaterThan(0);
    const readme = read("scripts/k6/README.md");
    expect(readme).toContain("300 guests confirming");
    expect(readme).toContain("60/min");
    expect(readme).toContain("Never against the live site");
    // No CI job runs k6 today — claiming CI load proof would be
    // false. If this pin fails because k6 was wired in, update
    // the honesty notes with the numbers that run produced.
    const ci = read(".github/workflows/ci.yml");
    expect(ci).not.toContain("k6");
    expect(ci).not.toContain("night-300");
  });
});
