import { describe, expect, it } from "vitest";
import { AGENT_MODEL_ALLOWLIST } from "@/lib/agent-brain";
import {
  decomposeGoal, expandPlaybook, nextSteps, outcomeReport,
  PLAN_TOOLS, reviewPlan, type PlanStep,
} from "@/lib/agent-plan";

describe("agent goal planning (AlphaCode patterns, our own code)", () => {
  it("plan tools mirror the brain allowlist exactly", () => {
    expect([...PLAN_TOOLS]).toEqual([...AGENT_MODEL_ALLOWLIST]);
  });
  it("big goal splits: reads parallel, write last + approval", () => {
    const r = decomposeGoal(
      "how many confirmed, check seating, analyze risks, rename it",
      "e1", "Gala Night");
    expect(r.kind).toBe("plan");
    if (r.kind !== "plan") return;
    expect(r.steps.map((s) => s.tool)).toEqual([
      "events.stats", "seating.analyze", "events.analyze",
      "events.rename"]);
    expect(r.steps.slice(0, 3).every((s) => s.parallelGroup === 0
      && !s.needsApproval)).toBe(true);
    const write = r.steps[3];
    expect(write.needsApproval).toBe(true);
    expect(write.parallelGroup).toBe(1);
    expect(write.dependsOn).toHaveLength(3);
    expect(reviewPlan(r.steps)).toEqual({ ok: true, issues: [] });
  });
  it("Arabic goal decomposes the same way", () => {
    const r = decomposeGoal("كام واحد أكد وحلل التوزيع", "e1");
    expect(r.kind).toBe("plan");
    if (r.kind === "plan") {
      expect(r.steps.map((s) => s.tool))
        .toEqual(["events.stats", "seating.analyze", "events.analyze"]);
    }
  });
  it("clarifies instead of guessing event or name", () => {
    expect(decomposeGoal("how many confirmed?"))
      .toEqual({ kind: "clarify", question: "which-event" });
    expect(decomposeGoal("rename it", "e1"))
      .toEqual({ kind: "clarify", question: "new-name" });
    expect(decomposeGoal("send invitations to everyone", "e1"))
      .toEqual({ kind: "clarify", question: "unknown" });
  });
  it("playbooks expand to reviewed step sets", () => {
    const r = expandPlaybook("night-readiness", "e1");
    expect(r.kind).toBe("plan");
    if (r.kind === "plan") {
      expect(r.steps).toHaveLength(3);
      expect(reviewPlan(r.steps).ok).toBe(true);
    }
    expect(expandPlaybook("rename-safely", "e1"))
      .toEqual({ kind: "clarify", question: "new-name" });
  });
  it("self-review refuses forbidden, unapproved, misordered plans", () => {
    const bad = (over: Partial<PlanStep>): PlanStep => ({
      id: "x", tool: "events.stats", input: { eventId: "e1" },
      needsApproval: false, parallelGroup: 0, dependsOn: [],
      evidence: "counts", ...over });
    expect(reviewPlan([]).issues).toContain("EMPTY");
    expect(reviewPlan([bad({
      tool: "guests.export" as PlanStep["tool"] })]).issues[0])
      .toMatch(/^FORBIDDEN_TOOL/);
    expect(reviewPlan([bad({
      tool: "events.rename", evidence: "renamed-event",
      input: { eventId: "e1", name: "N" } })]).issues)
      .toContain("WRITE_WITHOUT_APPROVAL");
    const writeFirst = reviewPlan([
      bad({ tool: "events.rename", needsApproval: true,
        evidence: "renamed-event",
        input: { eventId: "e1", name: "N" } }),
      bad({})]);
    expect(writeFirst.issues).toContain("WRITE_NOT_LAST");
    expect(reviewPlan([bad({}), bad({})]).issues)
      .toContain("DUPLICATE:events.stats");
  });
  it("resume never re-runs done steps; report never overclaims", () => {
    const r = decomposeGoal("how many confirmed, rename it",
      "e1", "New");
    if (r.kind !== "plan") throw new Error("plan expected");
    const outcomes = [
      { step: r.steps[0], status: "done" as const },
      { step: r.steps[1], status: "pending" as const },
    ];
    expect(nextSteps(outcomes).map((s) => s.tool))
      .toEqual(["events.rename"]);
    expect(outcomeReport(outcomes)).toEqual({
      changed: 0, checked: 1, remains: 1, verdict: "partial" });
    expect(outcomeReport(outcomes.map((o) => ({
      ...o, status: "done" as const })))).toEqual({
      changed: 1, checked: 1, remains: 0, verdict: "complete" });
  });
});
