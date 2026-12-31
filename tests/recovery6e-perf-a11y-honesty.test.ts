/**
 * REC-6E honesty pins: performance/load claims must match what
 * actually runs, and the axe gate must cover the door + organizer
 * surfaces it is cited for (landing/studio/guest/door/organizer).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("REC-6E perf/a11y honesty", () => {
  it("k6 night-300 is a manual scenario, not a recorded load proof or CI gate", () => {
    const readme = read("scripts/k6/README.md");
    expect(readme).not.toContain("is the load proof");
    expect(readme).not.toContain("Until this scenario lands");
    expect(readme).toContain("no CI job runs");
    expect(readme).toContain("not 300 concurrent");
    const ci = read(".github/workflows/ci.yml");
    expect(ci).not.toContain("night-300");
  });

  it("perf-budget doc names the CI job that actually runs the bundle gate", () => {
    const doc = read("docs/perf-budget.md");
    expect(doc).not.toContain("CI runs the gate in the `test` job");
    expect(doc).toContain("CI runs the gate in the `build` job");
  });

  it("axe spec covers door and organizer in EN + AR at 390px", () => {
    const spec = read("tests/visual/axe-a11y.spec.ts");
    expect(spec).toContain("axe door");
    expect(spec).toContain("axe organizer");
    expect(spec).toContain("BASELINE_DOOR_LINK");
    expect(spec).toContain("BASELINE_EVENT_ID");
  });
});

import { homeFactLine } from "@/components/dashboard/dashboardPlaces";

describe("REC-6E organizer fact line singular (screenshot-found)", () => {
  const s = { invited: 2, confirmed: 1, pending: 1, declined: 0, arrived: 1, pendingApproval: 0 };
  it("EN uses person/hasn't for one", () => {
    const line = homeFactLine(s, en);
    expect(line).toContain("1 person confirmed");
    expect(line).toContain("1 person hasn't replied");
    expect(line).toContain("1 person arrived");
    expect(line).not.toContain("1 people");
  });
  it("AR uses singular verb for one", () => {
    const line = homeFactLine(s, ar);
    expect(line).toContain("شخص واحد أكّد الحضور");
    expect(line).toContain("شخص واحد لسه ما ردّش");
    expect(line).toContain("شخص واحد وصل");
  });
});
