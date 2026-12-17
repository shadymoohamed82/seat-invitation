/**
 * Agentic7 slice C — comprehensive pre-marketing checks, executed.
 * Pins the scratch-only guards found missing while running the
 * gates locally: concurrency inheriting DATABASE_URL (which wins
 * over the scratch DATABASE_PATH in src/lib/db.ts), verify-screens /
 * verify-v25 writing to any BASE_URL, legacy verify-v251* defaulting
 * to the live site, the AR cookie domain hardcoding localhost, and
 * the screens harness being able to produce all 72 matrix cells.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertScratchConcurrencyEnv } from "../scripts/concurrency-test";
import {
  assertLoopbackLoadTarget,
  assertLoopbackTarget,
  assertScratchOrExplicitLiveProbe,
} from "../scripts/load-target-guard";
import { SCREENS, screensMatrix } from "../scripts/premarketing/plan";
import { checkPlan } from "../scripts/premarketing-check";

describe("scratch-only guards (no test data on live)", () => {
  it("concurrency refuses an inherited DATABASE_URL", () => {
    expect(() =>
      assertScratchConcurrencyEnv({ DATABASE_URL: "postgres://example.invalid/db" }),
    ).toThrow(/scratch-only, never live/);
    expect(() => assertScratchConcurrencyEnv({})).not.toThrow();
    const src = readFileSync("scripts/concurrency-test.ts", "utf8");
    expect(src).toContain("delete (env as Record<string, string | undefined>).DATABASE_URL");
  });

  it("verify-screens and verify-v25 refuse non-loopback before writing", () => {
    expect(() =>
      assertLoopbackTarget("https://seat-invitation.vercel.app", "run verify:screens against"),
    ).toThrow(/Refusing to run verify:screens against non-loopback/);
    expect(() => assertLoopbackTarget("http://127.0.0.1:3000")).not.toThrow();
    for (const f of ["scripts/verify-screens.ts", "scripts/verify-v25.ts"])
      expect(readFileSync(f, "utf8"), f).toContain("assertLoopbackTarget(BASE");
  });

  it("load guard message is unchanged for load scripts", () => {
    expect(() => assertLoopbackLoadTarget("https://seat-invitation.vercel.app")).toThrow(
      /Refusing to load-test non-loopback/,
    );
  });

  it("legacy live probes need explicit ALLOW_LIVE_PROBE=1", () => {
    const live = "https://seat-invitation.vercel.app";
    expect(() => assertScratchOrExplicitLiveProbe(live, {})).toThrow(/ALLOW_LIVE_PROBE=1/);
    expect(() => assertScratchOrExplicitLiveProbe(live, { ALLOW_LIVE_PROBE: "1" })).not.toThrow();
    expect(() => assertScratchOrExplicitLiveProbe("http://localhost:3000", {})).not.toThrow();
    for (const f of ["scripts/verify-v251.ts", "scripts/verify-v251-ui.ts"])
      expect(readFileSync(f, "utf8"), f).toContain("assertScratchOrExplicitLiveProbe(BASE)");
  });

  it("AR cookie domain follows BASE_URL host, not hardcoded localhost", () => {
    for (const f of ["scripts/verify-screens.ts", "scripts/verify-v25.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).toContain("domain: new URL(BASE).hostname");
      expect(src, f).not.toContain('domain: "localhost"');
    }
  });
});

describe("screens matrix is producible by the harness", () => {
  it("every matrix screen has EN and AR harness entries", () => {
    const harness = readFileSync("scripts/verify-screens.ts", "utf8");
    for (const s of SCREENS) {
      const en = s.id === "invite" ? "invite-${tag}" : `"${s.id}"`;
      expect(harness, `EN ${s.id}`).toContain(en);
      expect(harness, `AR ${s.id}`).toContain(`"${s.id}-ar"`);
    }
    expect(screensMatrix()).toHaveLength(72);
  });

  it("plan check passes on this tree and pins lighthouse floors", () => {
    expect(checkPlan(process.cwd()).ok).toBe(true);
    const src = readFileSync("scripts/premarketing-check.ts", "utf8");
    expect(src).toContain('"categories:accessibility": 0.9');
    expect(src).toContain('"categories:best-practices": 0.85');
  });
});

describe("load-test meal drift", () => {
  it("confirms with a meal the event offers, not hardcoded Meat", () => {
    const src = readFileSync("scripts/load-test.ts", "utf8");
    expect(src).toContain("mealOptions?.[0]");
    expect(src).not.toContain('meal: "Meat"');
    expect(src).toContain("First failure body");
  });
});
