/**
 * Our own agent brain — deterministic first, model last.
 * Most organizer intents are structured; a keyword planner maps
 * them to an allowlisted tool proposal at zero model cost. Only
 * unmatched text may reach a model, and only when AGENT_MODEL=on
 * with a daily budget cap; the model can only PROPOSE a tool from
 * the same allowlist — execution stays with runtime + approval.
 * No guest PII ever enters a prompt: ids and counts only.
 */
import {
  AGENT_INTENTS, AGENT_TOOL_NAMES, agentToolMeta,
  type AgentToolName,
} from "./agent-catalog";
import { stripPII } from "./ai-strip";

/** The model allowlist IS the catalog — one source, no copy. */
export const AGENT_MODEL_ALLOWLIST = AGENT_TOOL_NAMES;
export type AgentBrainTool = AgentToolName;

export interface BrainProposal {
  tool: AgentBrainTool;
  input: Record<string, unknown>;
  source: "deterministic" | "model";
  needsApproval: boolean;
}
export type BrainResult =
  | { kind: "proposal"; proposal: BrainProposal }
  | { kind: "clarify";
      question: "which-event" | "new-name" | "venue-spec" | "unknown" };


export function planDeterministic(
  text: string, eventId?: string | null, newName?: string | null,
): BrainResult {
  const t = text.trim();
  if (!t) return { kind: "clarify", question: "unknown" };
  if (AGENT_INTENTS.rename.test(t)) {
    if (!eventId) return { kind: "clarify", question: "which-event" };
    if (!newName?.trim()) return { kind: "clarify", question: "new-name" };
    return { kind: "proposal", proposal: {
      tool: "events.rename",
      input: { eventId, name: newName.trim().slice(0, 120) },
      source: "deterministic", needsApproval: true } };
  }
  const eventBound = (tool: AgentBrainTool): BrainResult => eventId
    ? { kind: "proposal", proposal: {
        tool, input: { eventId }, source: "deterministic",
        needsApproval: agentToolMeta(tool)!.needsApproval } }
    : { kind: "clarify", question: "which-event" };
  // Proposal intents before their read cousins: "propose a
  // seating plan" must not degrade into seating analysis, and
  // "another design" reaches the design studio at last.
  if (AGENT_INTENTS.design.test(t)) {
    return eventBound("invitation.design-propose");
  }
  if (AGENT_INTENTS.venueLayout.test(t)) {
    // A layout needs the hall in the organizer's words or counts;
    // the brain never invents a hall.
    return eventId
      ? { kind: "clarify", question: "venue-spec" }
      : { kind: "clarify", question: "which-event" };
  }
  if (AGENT_INTENTS.seatingPropose.test(t)) {
    return eventBound("seating.propose");
  }
  // Quality/readiness before their read cousins: "how many
  // duplicates in the guest list" is not a stats question, and
  // "what's wrong with seating" asks for the verdict, not counts.
  if (AGENT_INTENTS.guestQuality.test(t)) {
    return eventBound("guests.quality");
  }
  if (AGENT_INTENTS.readiness.test(t)) return eventBound("ops.readiness");
  if (AGENT_INTENTS.seating.test(t)) return eventBound("seating.analyze");
  if (AGENT_INTENTS.analyze.test(t)) return eventBound("events.analyze");
  if (AGENT_INTENTS.stats.test(t)) return eventBound("events.stats");
  if (AGENT_INTENTS.list.test(t)) return { kind: "proposal", proposal: {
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
  if (name === "venue.layout-propose") {
    // The model may not invent a hall spec; the organizer's own
    // description/counts are required (deterministic parsing).
    return { kind: "clarify", question: "venue-spec" };
  }
  if (name === "events.rename") {
    const n = (raw as { name?: unknown }).name;
    // A model-invented phone/entry-code must not ride into the
    // approval/task store inside a rename proposal.
    const clean = typeof n === "string"
      ? stripPII(n).replace(/\[removed\]/g, " ").replace(/\s+/g, " ").trim()
      : "";
    if (!clean) {
      return { kind: "clarify", question: "new-name" };
    }
    return { kind: "proposal", proposal: {
      tool: name, input: { eventId, name: clean.slice(0, 120) },
      source: "model", needsApproval: true } };
  }
  // Approval comes from the catalog, never from the model's say-so:
  // a proposal write sanitized here still waits for a human.
  return { kind: "proposal", proposal: {
    tool: name, input: { eventId }, source: "model",
    needsApproval: agentToolMeta(name)!.needsApproval } };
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

export { agentActivation, type AgentActivation } from "./agent-registry";

export * from "./agent-plan";

export * from "./agent-design";

