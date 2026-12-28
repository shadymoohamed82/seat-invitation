/**
 * Pure view-model for the organizer agent panels (flag AGENT_TOOLS
 * deterministic core on by default — the page 404s while explicitly off). No fetch, no clock, no
 * random: the same input always reads the same way, in either
 * language, so tests can pin every line without a DOM.
 *
 * Two honesty rules live here:
 * - A proposal is only ever *prepared*. Validation mirrors the
 *   events.rename tool (1–120 chars, no control characters) so the
 *   organizer hears about a bad name before anything is created;
 *   the server and the domain function stay final either way.
 * - Analytics risk/suggestion `message` strings from the analysis
 *   library are English agent-facing text and are NEVER rendered.
 *   The panel re-words each risk from its `kind` + `counts` and
 *   each suggestion from its `action`, through the dictionary —
 *   that is what keeps the Arabic surface Arabic-only.
 */
import type { Dict, Lang } from "@/lib/i18n-core";
import { agentCopy } from "@/app/agent/agent-copy";
import type {
  AnalyticsRiskKind, AnalyticsSeverity, AnalyticsSuggestion,
  EventAnalytics,
} from "@/lib/shared/analytics-intelligence";

export interface OwnedEventOption {
  id: string;
  name: string;
  date?: string;
}

/**
 * The one own-events load + occasion selection for a surface,
 * owned by its parent (the Prepared room) and passed down:
 * every region reads and moves the same occasion, and no child
 * re-fetches /api/auth/me for itself. `events: null` = still
 * loading; `loadError` = the load failed (never "no events").
 */
export interface OwnedEventSelection {
  events: OwnedEventOption[] | null;
  loadError: boolean;
  eventId: string;
  onEventChange: (eventId: string) => void;
}

export type RenameProposalCheck =
  | { ok: true; eventId: string; name: string }
  | { ok: false; reason: "event" | "name" | "same" };

const MAX_NAME = 120;

/** Mirror of the events.rename tool validation, plus same-name. */
export function checkRenameProposal(input: {
  eventId: string;
  newName: string;
  currentName?: string | null;
}): RenameProposalCheck {
  const eventId = input.eventId.trim();
  if (!eventId || eventId.length > 128) {
    return { ok: false, reason: "event" };
  }
  const name = input.newName.trim();
  if (!name || name.length > MAX_NAME
    || /[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false, reason: "name" };
  }
  if (input.currentName && name === input.currentName.trim()) {
    return { ok: false, reason: "same" };
  }
  return { ok: true, eventId, name };
}

/**
 * Idempotency key for one prepare intent. The caller mints the
 * random part once per intent and reuses it across retries of the
 * same intent, so a double tap or a retried request replays the
 * original pending proposal instead of preparing a second one.
 */
export function proposalIdempotencyKey(randomPart: string): string {
  const safe = randomPart.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 96);
  return `panel-rename-${safe || "intent"}`;
}

/** Fill `{name}` placeholders; unknown placeholders stay visible. */
export function fillTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole);
}

const localeOf = (lang: Lang) => (lang === "ar" ? "ar-EG" : "en-GB");

export function formatCount(lang: Lang, value: number): string {
  return new Intl.NumberFormat(localeOf(lang)).format(value);
}

export function formatPct(lang: Lang, value: number): string {
  return new Intl.NumberFormat(localeOf(lang), {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value / 100);
}

/** Localize every count in a risk, percentages as percentages. */
function localizedCounts(
  lang: Lang,
  counts: Record<string, number>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(counts)) {
    out[key] = key.endsWith("Pct")
      ? formatPct(lang, value)
      : formatCount(lang, value);
  }
  return out;
}

export const RISK_DICT_KEY: Record<AnalyticsRiskKind, keyof Dict> = {
  no_guests: "agentRiskNoGuests",
  no_responses: "agentRiskNoResponses",
  low_response_rate: "agentRiskLowResponse",
  high_decline_rate: "agentRiskHighDecline",
  pending_approvals_waiting: "agentRiskPendingApprovals",
  invite_send_not_recorded: "agentRiskInviteNotRecorded",
  opened_not_responded: "agentRiskOpenedNotResponded",
  general_link_opens_without_requests: "agentRiskGeneralOpens",
  over_capacity: "agentRiskOverCapacity",
  projected_over_capacity: "agentRiskProjectedOver",
  capacity_near_full: "agentRiskNearFull",
  meal_choices_missing: "agentRiskMealMissing",
  seating_shortfall: "agentRiskSeatingShortfall",
  unassigned_confirmed_guests: "agentRiskUnassigned",
  held_seats_blocking: "agentRiskHeldBlocking",
  arrival_gap: "agentRiskArrivalGap",
};

export const ACTION_DICT_KEY:
  Record<AnalyticsSuggestion["action"], keyof Dict> = {
    add_guests_or_share_link_yourself: "agentActionAddGuests",
    remind_pending_guests_yourself: "agentActionRemindPending",
    review_guest_list_and_capacity: "agentActionReviewList",
    decide_pending_approvals: "agentActionDecideApprovals",
    check_invites_were_sent: "agentActionCheckInvites",
    follow_up_opened_invitations_yourself: "agentActionFollowUpOpened",
    review_general_link_sharing: "agentActionReviewSharing",
    raise_capacity_or_trim_list: "agentActionRaiseOrTrim",
    plan_for_pending_confirmations: "agentActionPlanPending",
    watch_remaining_capacity: "agentActionWatchCapacity",
    collect_missing_meal_choices: "agentActionCollectMeals",
    add_seats_or_trim_list: "agentActionAddSeatsOrTrim",
    assign_unassigned_guests: "agentActionAssignGuests",
    review_held_seats: "agentActionReviewHeld",
    review_arrival_list_at_door: "agentActionReviewArrival",
  };

export const SEVERITY_DICT_KEY: Record<AnalyticsSeverity, keyof Dict> = {
  hard: "agentSeverityHard",
  soft: "agentSeveritySoft",
  info: "agentSeverityInfo",
};

export interface AnalyticsRiskLine {
  kind: AnalyticsRiskKind;
  severity: AnalyticsSeverity;
  severityLabel: string;
  text: string;
  /** The human next step, or null when the analysis offered none. */
  actionText: string | null;
}

export interface AnalyticsView {
  funnel: { stage: string; label: string; people: string; barPct: number }[];
  responseRateLine: string;
  /** Null = the capability is off for this event: no ghost section. */
  capacityLine: string | null;
  mealLine: string | null;
  mealOptions: string[];
  seatingLine: string | null;
  sectionLines: string[];
  risks: AnalyticsRiskLine[];
}

const FUNNEL_DICT_KEY: Record<string, keyof Dict> = {
  invited: "agentAnalyticsInvited",
  responded: "agentAnalyticsResponded",
  confirmed: "agentAnalyticsConfirmed",
  arrived: "agentAnalyticsArrived",
};

/**
 * Opaque meal keys ("Meal 1", "Meal other") are agent-facing and
 * English; the organizer reads the meal's number in their language.
 * The host-typed label never enters the analysis, so it cannot
 * ride out here either.
 */
export function mealOptionLine(
  dict: Dict, lang: Lang, mealKey: string, people: number,
): string {
  const match = /^Meal (\d+)$/.exec(mealKey);
  const values = { people: formatCount(lang, people) };
  return match
    ? fillTemplate(dict.agentAnalyticsMealOption, {
        ...values, number: formatCount(lang, Number(match[1])),
      })
    : fillTemplate(dict.agentAnalyticsMealOther, values);
}

/**
 * Persona-true presentation of one event's analysis: a section
 * exists only when the event actually has that capability (meals
 * chosen from, seats to fill, a capacity bound, separated halls).
 * A confirmation-only wedding reads as invitations and replies —
 * no empty capacity, meal or seating shells.
 */
export function analyticsView(
  dict: Dict, lang: Lang, analysis: EventAnalytics,
): AnalyticsView {
  const count = (value: number) => formatCount(lang, value);
  const capacity = analysis.capacity;
  const separated = analysis.sections.length > 1;
  const sectionKey = {
    men: "agentAnalyticsSectionMen",
    women: "agentAnalyticsSectionWomen",
    unassigned: "agentAnalyticsSectionUnassigned",
    all: "agentAnalyticsSectionUnassigned",
  } as const;
  const suggestionByKind = new Map(
    analysis.suggestions.map((s) => [s.forKind, s.action]),
  );
  return {
    funnel: analysis.funnel.map((stage) => ({
      stage: stage.stage,
      label: dict[FUNNEL_DICT_KEY[stage.stage]],
      people: count(stage.people),
      barPct: Math.min(100, Math.max(0, stage.pctOfInvited)),
    })),
    responseRateLine: fillTemplate(dict.agentAnalyticsResponseRate, {
      pct: formatPct(lang, analysis.response.responseRatePct),
    }),
    capacityLine: capacity.effectiveCapacity === null
      ? null
      : fillTemplate(dict.agentAnalyticsCapacity, {
          confirmedPeople: count(capacity.confirmedPeople),
          effectiveCapacity: count(capacity.effectiveCapacity),
          projectedPeople: count(capacity.projectedPeople),
        }),
    mealLine: analysis.meals.options.length === 0
      ? null
      : fillTemplate(dict.agentAnalyticsMeals, {
          chosenPeople: count(analysis.meals.chosenPeople),
          missingPeople: count(analysis.meals.missingPeople),
        }),
    mealOptions: analysis.meals.options.map((option) =>
      mealOptionLine(dict, lang, option.mealKey, option.people)),
    seatingLine: !analysis.seating.hasSeating
      ? null
      : fillTemplate(dict.agentAnalyticsSeating, {
          bookedSeats: count(analysis.seating.bookedSeats),
          seats: count(analysis.seating.seats),
          freeSeats: count(analysis.seating.freeSeats),
          heldSeats: count(analysis.seating.heldSeats),
        }),
    sectionLines: !separated
      ? []
      : analysis.sections
          .filter((section) => section.sectionId !== "all")
          .map((section) => fillTemplate(
            dict[sectionKey[section.sectionId]], {
              confirmedPeople: count(section.confirmedPeople),
              invitedPeople: count(section.invitedPeople),
            })),
    risks: analysis.risks.map((risk) => {
      const action = suggestionByKind.get(risk.kind);
      return {
        kind: risk.kind,
        severity: risk.severity,
        severityLabel: dict[SEVERITY_DICT_KEY[risk.severity]],
        text: fillTemplate(
          dict[RISK_DICT_KEY[risk.kind]],
          localizedCounts(lang, risk.counts),
        ),
        actionText: action ? dict[ACTION_DICT_KEY[action]] : null,
      };
    }),
  };
}

/** The account's own events from /api/auth/me, shape-checked.
 * null = a malformed 200 (a failed load, never "no events");
 * [] = signed out ({ signedIn: false }) or a real empty list. */
export function ownedEvents(data: unknown): OwnedEventOption[] | null {
  if (!data || typeof data !== "object") return null;
  if ((data as { signedIn?: unknown }).signedIn === false) return [];
  const events = (data as { events?: unknown }).events;
  if (!Array.isArray(events)) return null;
  return events.filter((event): event is OwnedEventOption =>
    !!event && typeof event === "object"
    && typeof (event as OwnedEventOption).id === "string"
    && typeof (event as OwnedEventOption).name === "string");
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Shape-check the analytics read before it reaches the panel.
 * The server strips the English agent-facing messages; they are
 * restored as empty strings here only to satisfy the analysis
 * type — the panel never renders them (it re-words from kind +
 * counts). Anything malformed reads as no analysis: the panel
 * stays absent rather than rendering a broken shell.
 */
export function parseEventAnalytics(data: unknown): EventAnalytics | null {
  if (!isRecord(data) || !isRecord(data.analysis)) return null;
  const a = data.analysis;
  if (!Array.isArray(a.funnel) || !isRecord(a.response)
    || !isRecord(a.capacity) || !isRecord(a.meals)
    || !isRecord(a.seating) || !Array.isArray(a.sections)
    || !Array.isArray(a.risks) || !Array.isArray(a.suggestions)
    || !Array.isArray(a.meals.options)) return null;
  const funnelOk = a.funnel.every((stage) => isRecord(stage)
    && typeof stage.stage === "string" && stage.stage in FUNNEL_DICT_KEY
    && isCount(stage.people) && isCount(stage.pctOfInvited));
  const risksOk = a.risks.every((risk) => isRecord(risk)
    && typeof risk.kind === "string" && risk.kind in RISK_DICT_KEY
    && typeof risk.severity === "string"
    && risk.severity in SEVERITY_DICT_KEY
    && isRecord(risk.counts)
    && Object.values(risk.counts).every(isCount));
  const suggestionsOk = a.suggestions.every((suggestion) =>
    isRecord(suggestion)
    && typeof suggestion.action === "string"
    && suggestion.action in ACTION_DICT_KEY
    && typeof suggestion.forKind === "string"
    && suggestion.forKind in RISK_DICT_KEY);
  if (!funnelOk || !risksOk || !suggestionsOk) return null;
  const analysis = a as unknown as EventAnalytics;
  return {
    ...analysis,
    risks: analysis.risks.map((risk) => ({ ...risk, message: "" })),
    suggestions: analysis.suggestions.map(
      (suggestion) => ({ ...suggestion, message: "" })),
  };
}

/** Exact venue counts for the approval card; null = not known,
 *  so the card shows no invented numbers. */
export function venueCountsLine(
  lang: Lang, tables: number | null, seats: number | null,
): string | null {
  if (tables === null || seats === null) return null;
  return fillTemplate(agentCopy[lang].venueCounts, {
    tables: formatCount(lang, tables),
    seats: formatCount(lang, seats),
  });
}

/**
 * What a decide response actually means. Approve runs the domain
 * handler, which can still refuse (its rules stay final): the
 * runtime then answers 200 with status "failed", and the card must
 * never read that as "Done. The change was made." Only a succeeded
 * approve is done; only a rejected reject is rejected; anything
 * else (failed, expired, missing) is an honest error.
 */
export function approvalDecisionOutcome(
  decision: "approve" | "reject",
  taskStatus: string | undefined,
): "done" | "rejected" | "error" {
  if (decision === "approve") {
    return taskStatus === "succeeded" ? "done" : "error";
  }
  return taskStatus === "rejected" ? "rejected" : "error";
}

/** Expiry judged now, not frozen at load: a card left open past
 *  its expiry must stop offering Approve (server stays final). */
export function approvalIsExpired(
  item: { expired: boolean; expiresAt: string | null },
  nowMs: number,
): boolean {
  if (item.expired) return true;
  if (!item.expiresAt) return false;
  const at = Date.parse(item.expiresAt);
  return Number.isFinite(at) && nowMs > at;
}
