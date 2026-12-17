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
 */
export const PLAN_TOOLS = [
  "events.list", "events.stats", "events.analyze",
  "seating.analyze", "events.rename",
] as const;
export type PlanTool = typeof PLAN_TOOLS[number];

export interface PlanStep {
  id: string;
  tool: PlanTool;
  input: Record<string, unknown>;
  needsApproval: boolean;
  /** Steps in the same group may run in parallel (swarm). */
  parallelGroup: number;
  dependsOn: string[];
  /** What proves this step done — evidence, not a claim. */
  evidence: "counts" | "analysis" | "seating-report"
    | "event-list" | "renamed-event";
}
export type PlanResult =
  | { kind: "plan"; steps: PlanStep[] }
  | { kind: "clarify"; question: "which-event" | "new-name" | "unknown" };

const INTENTS: { tool: PlanTool; re: RegExp; evidence: PlanStep["evidence"] }[] = [
  { tool: "events.stats", evidence: "counts",
    re: /(stats|how many|count|confirmed|arrived|كام|عدد|أكد|وصل)/i },
  { tool: "seating.analyze", evidence: "seating-report",
    re: /(seat|seating|table|كراسي|مقاعد|طاولات|توزيع)/i },
  { tool: "events.analyze", evidence: "analysis",
    re: /(analy[sz]e|insight|risk|حلل|تحليل|مخاطر)/i },
  { tool: "events.list", evidence: "event-list",
    re: /(list|my events|فعالياتي|مناسباتي|قائمة)/i },
];
const RENAME = /(rename|change (the )?name|سمي|غيّر الاسم|غير الاسم)/i;
export const MAX_PLAN_STEPS = 5;

function step(tool: PlanTool, eventId: string | null | undefined,
  evidence: PlanStep["evidence"], group: number,
  dependsOn: string[] = [], name?: string): PlanStep {
  return {
    id: tool, tool, evidence, parallelGroup: group, dependsOn,
    needsApproval: tool === "events.rename",
    input: tool === "events.list" ? {}
      : tool === "events.rename" ? { eventId, name }
      : { eventId },
  };
}

/** Split one organizer goal into checkable steps: reads in
 *  parallel first, the single write last and approval-bound. */
export function decomposeGoal(text: string,
  eventId?: string | null, newName?: string | null): PlanResult {
  const t = text.trim();
  if (!t) return { kind: "clarify", question: "unknown" };
  const reads = INTENTS.filter((i) => i.re.test(t));
  const wantsRename = RENAME.test(t);
  if (!reads.length && !wantsRename) {
    return { kind: "clarify", question: "unknown" };
  }
  const needsEvent = wantsRename
    || reads.some((i) => i.tool !== "events.list");
  if (needsEvent && !eventId) {
    return { kind: "clarify", question: "which-event" };
  }
  if (wantsRename && !newName?.trim()) {
    return { kind: "clarify", question: "new-name" };
  }
  const steps = reads.map((i) => step(i.tool, eventId, i.evidence, 0));
  if (wantsRename) {
    steps.push(step("events.rename", eventId, "renamed-event", 1,
      reads.map((i) => i.tool), newName!.trim().slice(0, 120)));
  }
  return { kind: "plan", steps: steps.slice(0, MAX_PLAN_STEPS) };
}

/** Reusable organizer playbooks — named, reviewed step sets. */
export const PLAYBOOKS = {
  "night-readiness": ["events.stats", "seating.analyze", "events.analyze"],
  "seating-check": ["events.stats", "seating.analyze"],
  "event-overview": ["events.stats", "events.analyze"],
  "rename-safely": ["events.stats", "events.rename"],
} as const satisfies Record<string, readonly PlanTool[]>;
export type PlaybookId = keyof typeof PLAYBOOKS;

export function expandPlaybook(id: PlaybookId,
  eventId?: string | null, newName?: string | null): PlanResult {
  if (!eventId) return { kind: "clarify", question: "which-event" };
  const tools: readonly PlanTool[] = PLAYBOOKS[id];
  if (tools.includes("events.rename") && !newName?.trim()) {
    return { kind: "clarify", question: "new-name" };
  }
  const evidence = (tool: PlanTool): PlanStep["evidence"] =>
    INTENTS.find((i) => i.tool === tool)?.evidence ?? "renamed-event";
  const reads = tools.filter((t) => t !== "events.rename");
  const steps = reads.map((t) => step(t, eventId, evidence(t), 0));
  if (tools.includes("events.rename")) {
    steps.push(step("events.rename", eventId, "renamed-event", 1,
      [...reads], newName!.trim().slice(0, 120)));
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
  steps.forEach((s, idx) => {
    if (FORBIDDEN.test(s.tool)) issues.push(`FORBIDDEN_TOOL:${s.tool}`);
    else if (!(PLAN_TOOLS as readonly string[]).includes(s.tool)) {
      issues.push(`UNKNOWN_TOOL:${s.tool}`);
    }
    if (seen.has(s.tool)) issues.push(`DUPLICATE:${s.tool}`);
    seen.add(s.tool);
    if (s.tool !== "events.list" && !s.input.eventId) {
      issues.push(`MISSING_EVENT:${s.tool}`);
    }
    if (s.tool === "events.rename") {
      if (!s.needsApproval) issues.push("WRITE_WITHOUT_APPROVAL");
      if (idx !== steps.length - 1) issues.push("WRITE_NOT_LAST");
      const n = s.input.name;
      if (typeof n !== "string" || !n.trim()) issues.push("MISSING_NAME");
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
 *  verdict that can never say complete while work remains. */
export function outcomeReport(outcomes: readonly StepOutcome[]) {
  const changed = outcomes.filter((o) => o.status === "done"
    && o.step.tool === "events.rename").length;
  const checked = outcomes.filter((o) => o.status === "done"
    && o.step.tool !== "events.rename").length;
  const remains = outcomes.filter((o) => o.status !== "done").length;
  const failed = outcomes.some((o) => o.status === "failed");
  return {
    changed, checked, remains,
    verdict: remains === 0 ? "complete" as const
      : failed ? "blocked" as const : "partial" as const,
  };
}
