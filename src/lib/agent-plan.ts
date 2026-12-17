/**
 * Goal planning for our own agent — patterns studied from
 * AlphaCode (dragonked2/alphacode, MIT, checked 2026-12-17):
 * understand -> plan -> execute -> observe -> verify -> report,
 * swarm-style decomposition of a big goal into parallel steps,
 * self-review before declaring done, resumable work, and
 * reusable playbooks (their "skills"). Study, never copy: this
 * is our own implementation for organizer goals. Planning only —
 * a plan never executes; every step still goes through the
 * runtime, human approval for writes, and business rules.
 * No guest PII in a plan: tool names, ids and counts only.
 *
 * Tool names, approval needs, evidence kinds and intent
 * vocabulary come from agent-catalog.ts — the same source the
 * brain, proposer, approvals and MCP manifest read, so a plan
 * can never name a tool the runtime does not know, or treat a
 * proposal write as a free read.
 */
import {
  AGENT_INTENTS, AGENT_TOOL_NAMES, agentToolMeta,
  type AgentToolName,
} from "./agent-catalog";

/** The plan tool list IS the catalog — one source, no copy. */
export const PLAN_TOOLS = AGENT_TOOL_NAMES;
export type PlanTool = AgentToolName;

export interface PlanStep {
  id: string;
  tool: PlanTool;
  input: Record<string, unknown>;
  needsApproval: boolean;
  /** Steps in the same group may run in parallel (swarm). */
  parallelGroup: number;
  dependsOn: string[];
  /** What proves this step done — evidence, not a claim. */
  evidence:
    | "counts" | "analysis" | "seating-report" | "event-list"
    | "renamed-event" | "design-proposals" | "layout-proposal"
    | "seating-proposal" | "guest-quality-report"
    | "readiness-report";
}
export type PlanResult =
  | { kind: "plan"; steps: PlanStep[] }
  | { kind: "clarify";
      question: "which-event" | "new-name" | "venue-spec" | "unknown" };

const READ_INTENTS: { tool: PlanTool; re: RegExp }[] = [
  { tool: "guests.quality", re: AGENT_INTENTS.guestQuality },
  { tool: "ops.readiness", re: AGENT_INTENTS.readiness },
  { tool: "events.stats", re: AGENT_INTENTS.stats },
  { tool: "seating.analyze", re: AGENT_INTENTS.seating },
  { tool: "events.analyze", re: AGENT_INTENTS.analyze },
  { tool: "events.list", re: AGENT_INTENTS.list },
];
export const MAX_PLAN_STEPS = 6;

function step(tool: PlanTool, eventId: string | null | undefined,
  group: number, dependsOn: string[] = [], name?: string): PlanStep {
  const meta = agentToolMeta(tool)!;
  return {
    id: tool, tool, evidence: meta.evidence,
    parallelGroup: group, dependsOn,
    needsApproval: meta.needsApproval,
    input: tool === "events.list" ? {}
      : tool === "events.rename" ? { eventId, name }
      : { eventId },
  };
}

/** Split one organizer goal into checkable steps: reads in
 *  parallel first, writes/proposals after them, each
 *  approval-bound and depending on the reads. A venue layout
 *  needs the organizer's own hall words/counts, so a goal naming
 *  one clarifies instead of inventing a hall. */
export function decomposeGoal(text: string,
  eventId?: string | null, newName?: string | null): PlanResult {
  const t = text.trim();
  if (!t) return { kind: "clarify", question: "unknown" };
  const wantsSeatingProposal = AGENT_INTENTS.seatingPropose.test(t);
  const wantsGuestQuality = AGENT_INTENTS.guestQuality.test(t);
  const reads = READ_INTENTS.filter((i) => i.re.test(t)
    // "propose a seating plan" is the proposal, not also analysis.
    && !(wantsSeatingProposal && i.tool === "seating.analyze")
    // "check the guest list" is quality, not "list my events".
    && !(wantsGuestQuality && i.tool === "events.list"));
  const writes: PlanTool[] = [];
  if (AGENT_INTENTS.design.test(t)) {
    writes.push("invitation.design-propose");
  }
  if (wantsSeatingProposal) writes.push("seating.propose");
  const wantsRename = AGENT_INTENTS.rename.test(t);
  if (wantsRename) writes.push("events.rename");
  if (!reads.length && !writes.length
    && !AGENT_INTENTS.venueLayout.test(t)) {
    return { kind: "clarify", question: "unknown" };
  }
  const needsEvent = writes.length > 0
    || AGENT_INTENTS.venueLayout.test(t)
    || reads.some((i) => i.tool !== "events.list");
  if (needsEvent && !eventId) {
    return { kind: "clarify", question: "which-event" };
  }
  if (AGENT_INTENTS.venueLayout.test(t)) {
    return { kind: "clarify", question: "venue-spec" };
  }
  if (wantsRename && !newName?.trim()) {
    return { kind: "clarify", question: "new-name" };
  }
  const steps = reads.map((i) => step(i.tool, eventId, 0));
  for (const tool of writes) {
    steps.push(step(tool, eventId, 1, reads.map((i) => i.tool),
      newName?.trim().slice(0, 120)));
  }
  return { kind: "plan", steps: steps.slice(0, MAX_PLAN_STEPS) };
}

/** Reusable organizer playbooks — named, reviewed step sets. */
export const PLAYBOOKS = {
  "night-readiness": ["events.stats", "seating.analyze", "events.analyze"],
  "seating-check": ["events.stats", "seating.analyze"],
  "event-overview": ["events.stats", "events.analyze"],
  "rename-safely": ["events.stats", "events.rename"],
  "design-refresh": ["events.stats", "invitation.design-propose"],
  "seating-proposal": ["seating.analyze", "seating.propose"],
  "ops-check": ["guests.quality", "ops.readiness"],
  "guest-list-cleanup": ["guests.quality", "events.stats"],
} as const satisfies Record<string, readonly PlanTool[]>;
export type PlaybookId = keyof typeof PLAYBOOKS;

export function expandPlaybook(id: PlaybookId,
  eventId?: string | null, newName?: string | null): PlanResult {
  if (!eventId) return { kind: "clarify", question: "which-event" };
  const tools: readonly PlanTool[] = PLAYBOOKS[id];
  if (tools.includes("events.rename") && !newName?.trim()) {
    return { kind: "clarify", question: "new-name" };
  }
  const reads = tools.filter(
    (t) => !agentToolMeta(t)!.needsApproval);
  const writes = tools.filter(
    (t) => agentToolMeta(t)!.needsApproval);
  const steps = reads.map((t) => step(t, eventId, 0));
  for (const tool of writes) {
    steps.push(step(tool, eventId, 1, [...reads],
      newName?.trim().slice(0, 120)));
  }
  return { kind: "plan", steps };
}

const FORBIDDEN = /(send|delete|export|payment|door|permission|secret|credential)/i;

/** Self-review: a plan that fails review must not run. */
export function reviewPlan(steps: readonly PlanStep[]):
  { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!steps.length) issues.push("EMPTY");
  if (steps.length > MAX_PLAN_STEPS) issues.push("TOO_MANY");
  const seen = new Set<string>();
  let seenWrite = false;
  steps.forEach((s) => {
    const meta = agentToolMeta(s.tool);
    if (FORBIDDEN.test(s.tool)) issues.push(`FORBIDDEN_TOOL:${s.tool}`);
    else if (!meta) issues.push(`UNKNOWN_TOOL:${s.tool}`);
    if (seen.has(s.tool)) issues.push(`DUPLICATE:${s.tool}`);
    seen.add(s.tool);
    if (s.tool !== "events.list" && !s.input.eventId) {
      issues.push(`MISSING_EVENT:${s.tool}`);
    }
    if (meta?.needsApproval) {
      seenWrite = true;
      if (!s.needsApproval) issues.push("WRITE_WITHOUT_APPROVAL");
      if (s.parallelGroup === 0) issues.push("WRITE_IN_READ_GROUP");
    } else if (seenWrite) {
      issues.push("WRITE_NOT_LAST");
    }
    if (s.tool === "events.rename") {
      const n = s.input.name;
      if (typeof n !== "string" || !n.trim()) issues.push("MISSING_NAME");
    }
    if (s.tool === "venue.layout-propose"
      && !s.input.description && !s.input.spec) {
      issues.push("MISSING_VENUE_SPEC");
    }
    for (const dep of s.dependsOn) {
      if (!steps.some((x) => x.id === dep)) {
        issues.push(`MISSING_DEPENDENCY:${dep}`);
      }
    }
  });
  return { ok: issues.length === 0, issues };
}

export type StepStatus = "pending" | "done" | "failed" | "blocked";
export interface StepOutcome { step: PlanStep; status: StepStatus }

/** Resumable work: after an interruption, exactly the pending
 *  steps whose dependencies are done may continue — done steps
 *  are never silently re-run. */
export function nextSteps(outcomes: readonly StepOutcome[]): PlanStep[] {
  const done = new Set(outcomes
    .filter((o) => o.status === "done").map((o) => o.step.id));
  return outcomes
    .filter((o) => o.status === "pending"
      && o.step.dependsOn.every((d) => done.has(d)))
    .map((o) => o.step);
}

/** Verify-then-report: changed / checked / remains, with a
 *  verdict that can never say complete while work remains.
 *  "Changed" counts approval-bound writes that ran — a rename
 *  applied, or a proposal generated for the human to apply. */
export function outcomeReport(outcomes: readonly StepOutcome[]) {
  const isWrite = (o: StepOutcome) =>
    agentToolMeta(o.step.tool)?.needsApproval === true;
  const changed = outcomes.filter(
    (o) => o.status === "done" && isWrite(o)).length;
  const checked = outcomes.filter(
    (o) => o.status === "done" && !isWrite(o)).length;
  const remains = outcomes.filter((o) => o.status !== "done").length;
  const failed = outcomes.some((o) => o.status === "failed");
  return {
    changed, checked, remains,
    verdict: remains === 0 ? "complete" as const
      : failed ? "blocked" as const : "partial" as const,
  };
}
