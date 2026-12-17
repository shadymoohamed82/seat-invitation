/**
 * Ops readiness / problem detection — one deterministic verdict.
 *
 * Before this, problem detection was scattered: analytics risks
 * (funnel, capacity, meals), seating analysis (shortfall,
 * breaches) and nothing at all for guest-list quality or event
 * configuration (a QR door whose confirmed guests hold no entry
 * code, a date already past). An organizer asking their agent
 * "are we ready? what's wrong?" got three partial answers.
 *
 * This module COMPOSES the existing computations — it does not
 * re-derive them (no parallel system): the handler runs
 * analyzeEvent + analyzeGuestListQuality once over one fetch,
 * and this pure combiner merges their risks/issues with the
 * configuration checks only it can see, into one verdict and
 * one ordered human task list. Persona-true: a confirmation-
 * only wedding (no hall, no tables, name-list door) is a valid
 * shape, reported as such — never flagged as "missing seating".
 *
 * Nothing here sends, approves, edits or alerts anyone: tasks
 * are for the human, autoApply is false on every row. Pure
 * leaf (caller supplies asOf), zero model cost.
 */
import type { EventAnalytics } from "./shared/analytics-intelligence";
import type { GuestQualityReport } from "./agent-guest-quality";

export type ReadinessStatus = "ok" | "warn" | "block" | "info";
export type ReadinessVerdict = "ready" | "attention" | "blocked";

export interface ReadinessInput {
  /** Caller-supplied "now" (ISO). The library reads no clock. */
  asOf: string;
  eventDate: string;
  numbersDeadline: string | null;
  hasVenue: boolean;
  tableCount: number;
  doorMode: string;
  linkMode: string;
  mealOptionsCount: number;
  /** Confirmed/arrived parties holding no entry code (count only). */
  confirmedMissingEntryCodeParties: number;
  analytics: EventAnalytics;
  quality: GuestQualityReport;
}

export interface ReadinessCheck {
  kind:
    | "event_date" | "guest_list_quality" | "capacity"
    | "responses" | "pending_approvals" | "meals"
    | "seating" | "door_credentials" | "shape";
  status: ReadinessStatus;
  /** The count behind the status (parties/people/seats), 0 when n/a. */
  count: number;
}

export interface ReadinessTask {
  /** Stable action id; the surface words it through the dictionary. */
  action: string;
  severity: "hard" | "soft" | "info";
  count: number;
  requiresHumanAction: true;
  autoApply: false;
}

export interface ReadinessReport {
  verdict: ReadinessVerdict;
  /** e.g. "confirmation-only" | "hall-view" | "seated" — data, not label. */
  shape: "confirmation-only" | "hall-view" | "seated";
  daysUntilEvent: number | null;
  checks: ReadinessCheck[];
  /** Ordered: hard first, then by count. Deduped by action. */
  tasks: ReadinessTask[];
  summary: { blocks: number; warnings: number; tasks: number };
  requiresHumanAction: true;
  autoApply: false;
}

const DAY_MS = 24 * 3600 * 1000;
const SEVERITY_RANK = { hard: 0, soft: 1, info: 2 } as const;

function timeOf(value: string | null): number | null {
  if (!value) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : null;
}

export function assessReadiness(input: ReadinessInput): ReadinessReport {
  const { analytics, quality } = input;
  const checks: ReadinessCheck[] = [];
  const tasks = new Map<string, ReadinessTask>();
  const addTask = (
    action: string, severity: ReadinessTask["severity"], count: number,
  ) => {
    const existing = tasks.get(action);
    if (!existing
      || SEVERITY_RANK[severity] < SEVERITY_RANK[existing.severity]) {
      tasks.set(action, {
        action, severity, count,
        requiresHumanAction: true, autoApply: false,
      });
    }
  };

  const shape: ReadinessReport["shape"] = input.tableCount > 0
    ? "seated" : input.hasVenue ? "hall-view" : "confirmation-only";

  // --- Date -------------------------------------------------
  const asOf = timeOf(input.asOf);
  const eventAt = timeOf(input.eventDate);
  const daysUntilEvent = asOf !== null && eventAt !== null
    ? Math.floor((eventAt - asOf) / DAY_MS) : null;
  const pendingParties = analytics.response.pendingParties
    + analytics.response.pendingApprovalParties;
  if (eventAt === null) {
    checks.push({ kind: "event_date", status: "block", count: 0 });
    addTask("fix_event_date_yourself", "hard", 0);
  } else if (daysUntilEvent !== null && daysUntilEvent < 0
    && analytics.arrival.arrivedParties === 0) {
    // A past date nobody arrived at is almost always a typo'd
    // year. Once people have arrived it is history, not a problem.
    checks.push({ kind: "event_date", status: "block", count: 0 });
    addTask("fix_event_date_yourself", "hard", 0);
  } else if (daysUntilEvent !== null && daysUntilEvent <= 2
    && pendingParties > 0) {
    checks.push({
      kind: "event_date", status: "warn", count: pendingParties,
    });
  } else {
    checks.push({ kind: "event_date", status: "ok", count: 0 });
  }

  // --- Guest-list quality -----------------------------------
  const q = quality.summary;
  checks.push({
    kind: "guest_list_quality",
    status: q.hardIssues > 0 ? "block"
      : q.softIssues > 0 ? "warn" : "ok",
    count: q.partiesNeedingReview,
  });
  for (const issue of quality.issues) {
    addTask(issue.action, issue.severity, issue.parties);
  }

  // --- Analytics risks, composed not re-derived -------------
  const risk = (kind: string) =>
    analytics.risks.find((r) => r.kind === kind);
  const overCapacity = risk("over_capacity");
  const projectedOver = risk("projected_over_capacity");
  const nearFull = risk("capacity_near_full");
  checks.push({
    kind: "capacity",
    status: overCapacity ? "block"
      : projectedOver || nearFull ? "warn" : "ok",
    count: analytics.capacity.overCapacityBy
      || analytics.capacity.projectedOverBy,
  });

  const lowResponse = risk("low_response_rate")
    ?? risk("no_responses") ?? risk("no_guests");
  checks.push({
    kind: "responses",
    status: lowResponse
      ? (lowResponse.severity === "hard" ? "block" : "warn") : "ok",
    count: analytics.response.pendingParties,
  });

  const pendingApprovals = risk("pending_approvals_waiting");
  checks.push({
    kind: "pending_approvals",
    status: pendingApprovals ? "warn" : "ok",
    count: analytics.response.pendingApprovalParties,
  });

  const mealsMissing = risk("meal_choices_missing");
  checks.push({
    kind: "meals",
    status: input.mealOptionsCount === 0 ? "info"
      : mealsMissing ? "warn" : "ok",
    count: analytics.meals.missingParties,
  });

  const seatingShortfall = risk("seating_shortfall");
  const unassigned = risk("unassigned_confirmed_guests");
  checks.push({
    kind: "seating",
    // No tables is a chosen shape (confirmation-only / hall
    // view), never a defect. Only a seated event can fall short.
    status: shape !== "seated" ? "info"
      : seatingShortfall ? "block" : unassigned ? "warn" : "ok",
    count: analytics.seating.shortfallSeats
      || analytics.seating.unassignedConfirmedParties,
  });

  // Analytics suggestions become tasks verbatim (their actions
  // are already human-worded ids); quality tasks above merge in.
  for (const suggestion of analytics.suggestions) {
    const forRisk = risk(suggestion.forKind);
    addTask(suggestion.action, forRisk?.severity ?? "info",
      forRisk ? Math.max(0, ...Object.values(forRisk.counts)) : 0);
  }

  // --- Door credentials --------------------------------------
  // QR door + confirmed guests with no entry code = people
  // turned away. Name-list door needs no codes: info, by design.
  if (input.doorMode === "qr"
    && input.confirmedMissingEntryCodeParties > 0) {
    checks.push({
      kind: "door_credentials", status: "block",
      count: input.confirmedMissingEntryCodeParties,
    });
    addTask("issue_missing_entry_codes_yourself", "hard",
      input.confirmedMissingEntryCodeParties);
  } else {
    checks.push({
      kind: "door_credentials",
      status: input.doorMode === "qr" ? "ok" : "info", count: 0,
    });
  }

  // --- Shape (persona-true, informational) -------------------
  checks.push({ kind: "shape", status: "info", count: input.tableCount });

  const blocks = checks.filter((c) => c.status === "block").length;
  const warnings = checks.filter((c) => c.status === "warn").length;
  const orderedTasks = [...tasks.values()].sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || b.count - a.count
    || a.action.localeCompare(b.action));

  return {
    verdict: blocks > 0 ? "blocked"
      : warnings > 0 ? "attention" : "ready",
    shape,
    daysUntilEvent,
    checks,
    tasks: orderedTasks,
    summary: { blocks, warnings, tasks: orderedTasks.length },
    requiresHumanAction: true,
    autoApply: false,
  };
}
