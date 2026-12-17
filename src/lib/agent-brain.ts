/**
 * Our own agent brain — deterministic first, model last.
 * Most organizer intents are structured; a keyword planner maps
 * them to an allowlisted tool proposal at zero model cost. Only
 * unmatched text may reach a model, and only when AGENT_MODEL=on
 * with a daily budget cap; the model can only PROPOSE a tool from
 * the same allowlist — execution stays with runtime + approval.
 * No guest PII ever enters a prompt: ids and counts only.
 */
export const AGENT_MODEL_ALLOWLIST = [
  "events.list", "events.stats", "events.analyze",
  "seating.analyze", "events.rename",
] as const;
export type AgentBrainTool = typeof AGENT_MODEL_ALLOWLIST[number];

export interface BrainProposal {
  tool: AgentBrainTool;
  input: Record<string, unknown>;
  source: "deterministic" | "model";
  needsApproval: boolean;
}
export type BrainResult =
  | { kind: "proposal"; proposal: BrainProposal }
  | { kind: "clarify"; question: "which-event" | "new-name" | "unknown" };

const RENAME = /(rename|change (the )?name|سمي|غيّر الاسم|غير الاسم)/i;
const SEATING = /(seat|seating|table|كراسي|مقاعد|طاولات|توزيع)/i;
const ANALYZE = /(analy[sz]e|insight|risk|حلل|تحليل|مخاطر)/i;
const STATS = /(stats|how many|count|confirmed|arrived|كام|عدد|أكد|وصل)/i;
const LIST = /(list|my events|فعالياتي|مناسباتي|قائمة)/i;

export function planDeterministic(
  text: string, eventId?: string | null, newName?: string | null,
): BrainResult {
  const t = text.trim();
  if (!t) return { kind: "clarify", question: "unknown" };
  if (RENAME.test(t)) {
    if (!eventId) return { kind: "clarify", question: "which-event" };
    if (!newName?.trim()) return { kind: "clarify", question: "new-name" };
    return { kind: "proposal", proposal: {
      tool: "events.rename",
      input: { eventId, name: newName.trim().slice(0, 120) },
      source: "deterministic", needsApproval: true } };
  }
  const read = (tool: AgentBrainTool): BrainResult => eventId
    ? { kind: "proposal", proposal: {
        tool, input: { eventId }, source: "deterministic",
        needsApproval: false } }
    : { kind: "clarify", question: "which-event" };
  if (SEATING.test(t)) return read("seating.analyze");
  if (ANALYZE.test(t)) return read("events.analyze");
  if (STATS.test(t)) return read("events.stats");
  if (LIST.test(t)) return { kind: "proposal", proposal: {
    tool: "events.list", input: {}, source: "deterministic",
    needsApproval: false } };
  return { kind: "clarify", question: "unknown" };
}

/** Model output is untrusted: only an allowlisted tool + exact
 *  eventId shape survives; anything else is a clarification. */
export function sanitizeModelProposal(
  raw: unknown, eventId?: string | null,
): BrainResult {
  if (!raw || typeof raw !== "object") {
    return { kind: "clarify", question: "unknown" };
  }
  const tool = (raw as { tool?: unknown }).tool;
  if (typeof tool !== "string"
    || !(AGENT_MODEL_ALLOWLIST as readonly string[]).includes(tool)) {
    return { kind: "clarify", question: "unknown" };
  }
  const name = tool as AgentBrainTool;
  if (name === "events.list") return { kind: "proposal", proposal: {
    tool: name, input: {}, source: "model", needsApproval: false } };
  if (!eventId) return { kind: "clarify", question: "which-event" };
  if (name === "events.rename") {
    const n = (raw as { name?: unknown }).name;
    if (typeof n !== "string" || !n.trim()) {
      return { kind: "clarify", question: "new-name" };
    }
    return { kind: "proposal", proposal: {
      tool: name, input: { eventId, name: n.trim().slice(0, 120) },
      source: "model", needsApproval: true } };
  }
  return { kind: "proposal", proposal: {
    tool: name, input: { eventId }, source: "model",
    needsApproval: false } };
}

/** Cheapest-first model table (USD / 1M tokens, checked
 *  2026-12-17; see docs/agent-model-costs.md). Free tier first:
 *  the model we already run costs $0 within free limits. */
export const MODEL_COSTS = [
  { id: "gemini-3.5-flash-lite", input: 0.30, output: 2.50, freeTier: true },
  { id: "gemini-3.1-flash-lite", input: 0.25, output: 1.50, freeTier: true },
  { id: "gemini-2.5-flash-lite", input: 0.10, output: 0.40, freeTier: true },
] as const;

export function estimateCostUsd(
  modelId: string, inputTokens: number, outputTokens: number,
): number | null {
  const m = MODEL_COSTS.find((x) => x.id === modelId);
  if (!m) return null;
  return (inputTokens * m.input + outputTokens * m.output) / 1_000_000;
}

export interface AgentActivation {
  ready: boolean;
  blockers: string[];
}
/** Activation conditions, checked in code not memory. The flag
 *  alone never suffices: budget cap + model gate + ack required. */
export function agentActivation(
  env: Record<string, string | undefined> = process.env,
): AgentActivation {
  const blockers: string[] = [];
  if (env.AGENT_TOOLS !== "on") blockers.push("AGENT_TOOLS is not on");
  if (env.AGENT_ACTIVATION_ACK !== "approvals-budget-audit-reviewed") {
    blockers.push("activation acknowledgement missing");
  }
  const cap = Number(env.AGENT_DAILY_BUDGET_USD ?? "");
  if (!Number.isFinite(cap) || cap <= 0 || cap > 5) {
    blockers.push("AGENT_DAILY_BUDGET_USD must be >0 and <=5");
  }
  if (env.AGENT_MODEL === "on" && !env.GEMINI_API_KEY?.trim()) {
    blockers.push("AGENT_MODEL on without GEMINI_API_KEY");
  }
  return { ready: blockers.length === 0, blockers };
}
