/**
 * Pure view-model for the visible organizer agent surface
 * (/agent). No fetch, no clock, no random.
 *
 * The capability cards derive from the ONE tool catalog
 * (agent-catalog.ts): every catalog tool appears exactly once,
 * grouped only where one card honestly covers a read and its
 * proposal cousin (seating) or the counts family (analytics).
 * A tool added to the catalog without a card fails the tests —
 * the surface can neither promise what does not exist nor hide
 * what does. That invisibility is the defect this slice fixes.
 *
 * Proposal requests build exact-keys input for the existing
 * propose API, mirroring the proposal contracts, so the
 * organizer hears about bad input in plain words before
 * anything is created. There is no apply/send/publish field
 * to smuggle: the builders cannot produce one.
 *
 * Checks render from kind + counts through local copy; the
 * analyzers' English action ids never reach the page.
 */
import type { Lang } from "@/lib/i18n-core";
import type { AgentToolName } from "@/lib/agent-catalog";
import {
  DESIGN_MOODS, type DesignProposalInput,
  type SeatingProposalInput, type VenueLayoutProposalInput,
} from "@/lib/agent-proposal-contracts";
import type { PaletteMood } from "@/lib/agent-design";
import { MAX_VENUE_DESCRIPTION_CHARS } from "@/lib/shared/venue-parsing";
import { agentCopy, type AgentCapabilityId } from "./agent-copy";
import { fillTemplate, formatCount } from "./approvals/agent-panel-view";

export interface AgentCapability {
  id: AgentCapabilityId;
  kind: "proposal" | "check";
  tools: readonly AgentToolName[];
  /** In-page destination of the card's one next step. */
  anchor: string;
}

export const AGENT_CAPABILITIES: readonly AgentCapability[] = [
  { id: "design", kind: "proposal", anchor: "agent-request",
    tools: ["invitation.design-propose"] },
  { id: "venue", kind: "proposal", anchor: "agent-request",
    tools: ["venue.layout-propose"] },
  { id: "seating", kind: "proposal", anchor: "agent-request",
    tools: ["seating.propose", "seating.analyze"] },
  { id: "guestQuality", kind: "check", anchor: "agent-checks",
    tools: ["guests.quality"] },
  { id: "readiness", kind: "check", anchor: "agent-checks",
    tools: ["ops.readiness"] },
  { id: "analytics", kind: "check", anchor: "agent-analytics",
    tools: ["events.analyze", "events.stats", "events.list"] },
  { id: "rename", kind: "proposal", anchor: "agent-rename",
    tools: ["events.rename"] },
];

export type ProposalKind = "design" | "venue" | "seating";

export type ProposalRequest =
  | { kind: "design"; eventId: string; mood?: PaletteMood }
  | { kind: "venue"; eventId: string; description: string }
  | { kind: "seating"; eventId: string };

export type BuiltProposal =
  | { ok: true; toolName: "invitation.design-propose";
      input: DesignProposalInput }
  | { ok: true; toolName: "venue.layout-propose";
      input: VenueLayoutProposalInput }
  | { ok: true; toolName: "seating.propose";
      input: SeatingProposalInput }
  | { ok: false; reason: "event" | "mood" | "description" };

const MAX_ID = 128;

/** Mirror of the proposal contracts, in the organizer's words. */
export function buildProposalRequest(
  request: ProposalRequest,
): BuiltProposal {
  const eventId = request.eventId.trim();
  if (!eventId || eventId.length > MAX_ID) {
    return { ok: false, reason: "event" };
  }
  if (request.kind === "design") {
    if (request.mood !== undefined
      && !DESIGN_MOODS.includes(request.mood)) {
      return { ok: false, reason: "mood" };
    }
    return {
      ok: true,
      toolName: "invitation.design-propose",
      input: {
        eventId,
        ...(request.mood ? { mood: request.mood } : {}),
        count: 3,
      },
    };
  }
  if (request.kind === "venue") {
    const description = request.description.trim();
    if (!description
      || description.length > MAX_VENUE_DESCRIPTION_CHARS) {
      return { ok: false, reason: "description" };
    }
    return {
      ok: true,
      toolName: "venue.layout-propose",
      input: { eventId, description },
    };
  }
  return {
    ok: true, toolName: "seating.propose", input: { eventId },
  };
}

/** One idempotency key per prepare intent (panel precedent). */
export function proposalRequestKey(
  kind: ProposalKind, randomPart: string,
): string {
  const safe = randomPart.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 80);
  return `surface-${kind}-${safe || "intent"}`;
}

// --- Guest-quality + readiness checks --------------------------

export interface EventChecks {
  quality: {
    issues: {
      kind: string; severity: string; parties: number;
      people: number; extraRows?: number;
    }[];
    summary: { grade: string; partiesNeedingReview: number };
  };
  readiness: {
    verdict: "ready" | "attention" | "blocked";
    daysUntilEvent: number | null;
    summary: { blocks: number; warnings: number; tasks: number };
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Shape-check the checks read before it reaches the panel.
 * An issue kind with no plain wording refuses the whole
 * payload: the panel stays absent rather than rendering an
 * English action id or a broken shell.
 */
export function parseEventChecks(data: unknown): EventChecks | null {
  if (!isRecord(data) || !isRecord(data.checks)) return null;
  const { quality, readiness } = data.checks as Record<string, unknown>;
  if (!isRecord(quality) || !isRecord(readiness)) return null;
  if (!Array.isArray(quality.issues) || !isRecord(quality.summary)) {
    return null;
  }
  const known = agentCopy.en.issueLines;
  const issuesOk = quality.issues.every((issue) =>
    isRecord(issue)
    && typeof issue.kind === "string" && issue.kind in known
    && typeof issue.severity === "string"
    && isCount(issue.parties) && isCount(issue.people)
    && (issue.extraRows === undefined || isCount(issue.extraRows)));
  if (!issuesOk) return null;
  if (!["ready", "attention", "blocked"].includes(
    readiness.verdict as string)) return null;
  if (!(readiness.daysUntilEvent === null
    || isCount(readiness.daysUntilEvent))) return null;
  if (!isRecord(readiness.summary)) return null;
  return data.checks as unknown as EventChecks;
}

export interface ChecksView {
  verdictLine: string;
  daysLine: string | null;
  cleanLine: string | null;
  issueLines: string[];
}

export function checksView(lang: Lang, checks: EventChecks): ChecksView {
  const copy = agentCopy[lang];
  const days = checks.readiness.daysUntilEvent;
  return {
    verdictLine: checks.readiness.verdict === "ready"
      ? copy.verdictReady
      : checks.readiness.verdict === "attention"
        ? copy.verdictAttention
        : copy.verdictBlocked,
    daysLine: days === null ? null
      : days > 0
        ? fillTemplate(copy.daysUntil, { days: formatCount(lang, days) })
        : days === 0 ? copy.daysToday : copy.daysPast,
    cleanLine: checks.quality.issues.length === 0
      ? copy.cleanLine : null,
    issueLines: checks.quality.issues.map((issue) =>
      fillTemplate(copy.issueLines[issue.kind], {
        parties: formatCount(lang, issue.parties),
        people: formatCount(lang, issue.people),
        extraRows: formatCount(lang, issue.extraRows ?? 0),
      })),
  };
}
