/**
 * Bundle budget gate — tests/bundle-budget.test.ts (GAP 3.7)
 *
 * `scripts/check-bundle-budget.mjs` measures first-load JS (gzip)
 * per money route from the production build output and fails when
 * a route grows past scripts/bundle-budgets.json. CI runs it as
 * `npm run check:bundle` right after `npm run build`.
 *
 * These tests run the checker against small throwaway fixture
 * builds (a fake `.next` dir) — never the real `.next`, because
 * the suite runs before the build in CI. They prove the gate
 * PASSES within budget and FAILS (exit 1) on an artificially
 * lowered budget and on a missing route, so a green CI step means
 * the gate actually bites.
 */
import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECKER = path.join(REPO_ROOT, "scripts", "check-bundle-budget.mjs");

/** Deterministic incompressible bytes (xorshift32), gzip ≈ raw size. */
function pseudoRandomBytes(n: number): Buffer {
  const buf = Buffer.alloc(n);
  let state = 0x12345678;
  for (let i = 0; i < n; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    buf[i] = (state >>> 24) & 0xff;
  }
  return buf;
}

interface Fixture {
  root: string;
  nextDir: string;
  budgetsPath: string;
}

const fixtureRoots: string[] = [];
afterEach(() => {
  for (const root of fixtureRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

/** Fake build: one route (~40 kB page JS + CSS) + ~10 kB root-layout
 * JS, so first load is ~50 kB — a budget of 45 must FAIL, proving
 * the layout chunks are counted, not just the page entry. */
function makeFixture(budgetKb: number, manifestKey = "/invite/[token]/page"): Fixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-budget-"));
  fixtureRoots.push(root);
  const nextDir = path.join(root, ".next");
  const chunkDir = path.join(nextDir, "static", "chunks");
  fs.mkdirSync(chunkDir, { recursive: true });
  fs.writeFileSync(path.join(chunkDir, "page.js"), pseudoRandomBytes(40 * 1024));
  fs.writeFileSync(path.join(chunkDir, "page.css"), pseudoRandomBytes(4 * 1024));
  fs.mkdirSync(path.join(chunkDir, "app"), { recursive: true });
  fs.writeFileSync(path.join(chunkDir, "app", "layout-fixture.js"), pseudoRandomBytes(10 * 1024));
  fs.writeFileSync(
    path.join(nextDir, "app-build-manifest.json"),
    JSON.stringify({
      pages: {
        [manifestKey]: ["static/chunks/page.js", "static/chunks/page.css"],
        "/layout": ["static/chunks/app/layout-fixture.js", "static/chunks/async-assistant.js"],
      },
    }),
  );
  const budgetsPath = path.join(root, "budgets.json");
  fs.writeFileSync(
    budgetsPath,
    JSON.stringify({
      routes: [
        {
          route: "/invite/[token]",
          manifestKey: "/invite/[token]/page",
          baselineKb: 40,
          budgetKb,
        },
      ],
    }),
  );
  return { root, nextDir, budgetsPath };
}

function runChecker(fixture: Fixture): { status: number; stdout: string } {
  try {
    const stdout = execFileSync(
      process.execPath,
      [CHECKER, "--next-dir", fixture.nextDir, "--budgets", fixture.budgetsPath],
      { encoding: "utf8" },
    );
    return { status: 0, stdout };
  } catch (err) {
    const e = err as { status?: number; stdout?: string };
    return { status: e.status ?? -1, stdout: e.stdout ?? "" };
  }
}

describe("bundle budget gate", () => {
  it("passes when first-load JS is within budget", () => {
    const { status, stdout } = runChecker(makeFixture(60));
    expect(status).toBe(0);
    expect(stdout).toContain("ok");
    expect(stdout).toContain("/invite/[token]");
    expect(stdout).toContain("All routes within budget.");
  });

  it("fails (exit 1) on an artificially lowered budget", () => {
    // Same ~50 kB first load (40 page + 10 layout), budget squeezed
    // to 45 kB: passes only if layout JS is wrongly ignored.
    const { status, stdout } = runChecker(makeFixture(45));
    expect(status).toBe(1);
    expect(stdout).toContain("FAIL");
    expect(stdout).toContain("OVER");
    expect(stdout).toContain("BUDGET EXCEEDED");
  });

  it("fails (exit 1) when a budgeted route is missing from the build", () => {
    // Manifest has a different route than the budgets file expects:
    // a renamed route must fail loudly, never silently skip.
    const { status, stdout } = runChecker(makeFixture(60, "/renamed/page"));
    expect(status).toBe(1);
    expect(stdout).toContain("not in build output");
  });

  it("exits 2 with a clear message when there is no build output", () => {
    const fixture = makeFixture(60);
    fs.rmSync(path.join(fixture.nextDir, "app-build-manifest.json"));
    try {
      execFileSync(
        process.execPath,
        [CHECKER, "--next-dir", fixture.nextDir, "--budgets", fixture.budgetsPath],
        { encoding: "utf8" },
      );
      expect.unreachable("checker should have exited non-zero");
    } catch (err) {
      const e = err as { status?: number; stderr?: string };
      expect(e.status).toBe(2);
      expect(e.stderr ?? "").toContain("npm run build");
    }
  });

  it("recorded budgets cover the money routes with sane headroom", () => {
    const budgets = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "scripts", "bundle-budgets.json"), "utf8"),
    ) as {
      routes: { route: string; baselineKb: number; budgetKb: number }[];
    };
    expect(budgets.routes.map((r) => r.route)).toEqual([
      "/",
      "/invite/[token]",
      "/door",
      "/templates/sample/[key]",
      "/pricing",
      // REC-6E: heaviest self-serve + organizer routes, gated at
      // their measured 2026-12-28 baselines (existing zero raise).
      "/studio",
      "/events/[id]",
    ]);
    for (const route of budgets.routes) {
      // Budget must leave real headroom over the recorded baseline…
      expect(route.budgetKb).toBeGreaterThan(route.baselineKb);
      // …but not so much that the gate stops meaning anything.
      expect(route.budgetKb).toBeLessThanOrEqual(route.baselineKb * 1.25);
    }
  });
});
