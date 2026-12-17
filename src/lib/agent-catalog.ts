/**
 * Agent tool catalog — the ONE allowlist every AI surface reads.
 *
 * Before this file the same five tool names were copied into the
 * brain allowlist and the plan tool list (pinned equal by a test,
 * but two sources), the intent regexes were duplicated verbatim in
 * both, the proposer kept its own single-tool set, the approval
 * surface kept its own summary switch, and the design studio was
 * reachable from none of them. A tool added in one place silently
 * did not exist in the others — and a write tool added to the
 * brain alone would have been sanitized as a no-approval read.
 *
 * Now: brain, plan, proposer, approvals and the MCP proposal
 * manifest all derive from this catalog, and tests pin the
 * registry, the catalog and the MCP write manifest together.
 * Pure leaf (no DB, model or clock) so client-safe code and the
 * MCP contract can import it. Registration in agent-tools.ts is
 * still what makes a tool real; this catalog is what makes it
 * *known* consistently. AGENT_TOOLS stays off — knowing a tool
 * name exposes nothing.
 */
import type { AgentRisk } from "./agent-types";

export interface AgentToolMeta {
  name: string;
  risk: AgentRisk;
  /** Write tools here always wait for a human (no auto-approve). */
  needsApproval: boolean;
  /** May the organizer assistant propose it for approval? */
  proposable: boolean;
  /** Proposal-only: the handler computes, a human applies elsewhere. */
  proposalOnly: boolean;
  /** What proves a plan step done — evidence, not a claim. */
  evidence:
    | "counts" | "analysis" | "seating-report" | "event-list"
    | "renamed-event" | "design-proposals" | "layout-proposal"
    | "seating-proposal" | "guest-quality-report"
    | "readiness-report";
  /** MCP write-tool mirror name, when one exists (seat:create). */
  mcpName: string | null;
}

export const AGENT_TOOL_CATALOG = [
  { name: "events.list", risk: "read", needsApproval: false,
    proposable: false, proposalOnly: false, evidence: "event-list",
    mcpName: null },
  { name: "events.stats", risk: "read", needsApproval: false,
    proposable: false, proposalOnly: false, evidence: "counts",
    mcpName: null },
  { name: "events.analyze", risk: "read", needsApproval: false,
    proposable: false, proposalOnly: false, evidence: "analysis",
    mcpName: null },
  { name: "seating.analyze", risk: "read", needsApproval: false,
    proposable: false, proposalOnly: false,
    evidence: "seating-report", mcpName: null },
  { name: "guests.quality", risk: "read", needsApproval: false,
    proposable: false, proposalOnly: false,
    evidence: "guest-quality-report", mcpName: null },
  { name: "ops.readiness", risk: "read", needsApproval: false,
    proposable: false, proposalOnly: false,
    evidence: "readiness-report", mcpName: null },
  { name: "events.rename", risk: "write", needsApproval: true,
    proposable: true, proposalOnly: false,
    evidence: "renamed-event", mcpName: null },
  { name: "invitation.design-propose", risk: "write",
    needsApproval: true, proposable: true, proposalOnly: true,
    evidence: "design-proposals",
    mcpName: "propose_invitation_design" },
  { name: "venue.layout-propose", risk: "write",
    needsApproval: true, proposable: true, proposalOnly: true,
    evidence: "layout-proposal", mcpName: "propose_venue_layout" },
  { name: "seating.propose", risk: "write", needsApproval: true,
    proposable: true, proposalOnly: true,
    evidence: "seating-proposal", mcpName: "propose_seating_plan" },
] as const satisfies readonly AgentToolMeta[];

export type AgentToolName = typeof AGENT_TOOL_CATALOG[number]["name"];

export const AGENT_TOOL_NAMES = AGENT_TOOL_CATALOG.map(
  (t) => t.name,
) as unknown as readonly AgentToolName[];

const BY_NAME = new Map<string, AgentToolMeta>(
  AGENT_TOOL_CATALOG.map((t) => [t.name, t]),
);

export function agentToolMeta(name: string): AgentToolMeta | undefined {
  return BY_NAME.get(name);
}

export function isAgentToolName(name: unknown): name is AgentToolName {
  return typeof name === "string" && BY_NAME.has(name);
}

/** Tools the assistant may propose: approval-gated writes only. */
export const PROPOSABLE_AGENT_TOOLS: ReadonlySet<string> = new Set(
  AGENT_TOOL_CATALOG.filter((t) => t.proposable).map((t) => t.name),
);

/**
 * Intent vocabulary, once. Brain (single intent) and plan (goal
 * decomposition) read the same patterns, so "حلل التوزيع" cannot
 * mean seating in one and analytics in the other. Proposal
 * intents are checked before their read cousins: "propose a
 * seating plan" is not "analyze seating", and "another design"
 * is not a stats question. No send/delete/export/door intent
 * exists here — those tools do not exist, by design.
 */
export const AGENT_INTENTS = {
  rename: /(rename|change (the )?name|سمي|غيّر الاسم|غير الاسم)/i,
  design:
    /(design|invitation look|another look|don'?t like|تصميم|شكل الدعوة|مش عاجب|غير الشكل)/i,
  venueLayout:
    /(venue layout|hall layout|layout (for|of) the (hall|venue)|propose (a )?layout|تخطيط القاعة|شكل القاعة|رسم القاعة)/i,
  seatingPropose:
    /(propose|suggest|plan) (the )?seating|seating (plan|proposal)|اقترح (التوزيع|توزيع)|خطة (التوزيع|المقاعد)/i,
  guestQuality:
    /(guest list|duplicates?|missing phones?|data quality|clean (up )?(the )?list|قائمة الضيوف|مكرر|تكرار|أرقام ناقصة|جودة البيانات)/i,
  readiness:
    /(are we ready|readiness|what('s| is) wrong|problems?|check everything|جاهزين|جاهزية|مشاكل|في مشكلة)/i,
  seating: /(seat|seating|table|كراسي|مقاعد|طاولات|توزيع)/i,
  analyze: /(analy[sz]e|insight|risk|حلل|تحليل|مخاطر)/i,
  stats: /(stats|how many|count|confirmed|arrived|كام|عدد|أكد|وصل)/i,
  list: /(list|my events|فعالياتي|مناسباتي|قائمة)/i,
} as const;
