/**
 * Event analytics intelligence — deterministic funnel, response,
 * arrival, capacity, meal and seating-utilization analysis over a
 * counts-only snapshot (agentic phase, analytics slice).
 *
 * Pure and client-safe: no database, model, clock or random. The
 * caller supplies `asOf`; the same snapshot always yields the same
 * analysis in the same order. It only reads: it never sends a
 * reminder, approves a guest, changes a cap or moves a seat. Every
 * suggestion is `requiresHumanAction: true, autoApply: false`;
 * acting stays with the organizer and existing product paths.
 *
 * Minimisation by construction: guest facts carry status, party
 * size, approval, source, engagement booleans, booked-seat count,
 * hall section and an opaque meal key only — nowhere to put a
 * name, phone, code, token, note or answer. The agent tool maps
 * host-typed meal labels to "Meal N" keys (see agent-tools.ts).
 *
 * Semantics (aligned with eventStats where they overlap): people,
 * not parties, drive the funnel; only approved guests enter it,
 * while unapproved INVITED/CONFIRMED are `pendingApproval`.
 * Confirmed people = CONFIRMED + ARRIVED party sizes, booked
 * seats reported separately so a shortfall stays visible.
 * Attendance = arrived / (invited - declined). Effective capacity
 * is the smaller positive bound of seat cap and physical seats,
 * else null with no invented verdict. Meal counts are people
 * (catering covers), so they can differ from eventStats' per-
 * booked-seat count while a party is part-seated.
 */
export type AnalyticsSeverity = "hard" | "soft" | "info";
export type AnalyticsSectionId = "men" | "women" | "unassigned" | "all";
export type AnalyticsPhase = "upcoming" | "started" | "unknown";

export interface AnalyticsGuestFact {
  status: string; partySize: number; approved?: boolean;
  /** Opaque meal key ("Meal 1"), never the host-typed label. */ mealKey?: string | null; sectionId?: string | null;
  source?: string | null; bookedSeats?: number;
  inviteSent?: boolean; linkOpened?: boolean; reminderCount?: number;
}

export interface AnalyticsTableFact {
  sectionId?: string | null; seatStatuses: string[];
}

export interface AnalyticsSnapshot {
  /** Caller-supplied "now" (ISO). The library reads no clock. */ asOf: string; eventDate: string;
  numbersDeadline?: string | null;
  separatedHalls: boolean; /** Event seat cap, or null when the organizer set none. */ seatCap: number | null;
  /** Distinct browsers that opened the general link. */ generalLinkOpens?: number; /** Opaque meal option keys in organizer order. */
  mealOptionKeys: string[]; guests: AnalyticsGuestFact[]; tables: AnalyticsTableFact[];
}

export type AnalyticsRiskKind =
  | "no_guests" | "no_responses"
  | "low_response_rate" | "high_decline_rate"
  | "pending_approvals_waiting" | "invite_send_not_recorded"
  | "opened_not_responded" | "general_link_opens_without_requests"
  | "over_capacity" | "projected_over_capacity"
  | "capacity_near_full" | "meal_choices_missing"
  | "seating_shortfall" | "unassigned_confirmed_guests"
  | "held_seats_blocking" | "arrival_gap";

export interface AnalyticsRisk {
  kind: AnalyticsRiskKind; severity: AnalyticsSeverity; message: string;
  counts: Record<string, number>;
}

export interface AnalyticsSuggestion {
  action:
    | "add_guests_or_share_link_yourself" | "remind_pending_guests_yourself"
    | "review_guest_list_and_capacity" | "decide_pending_approvals"
    | "check_invites_were_sent" | "follow_up_opened_invitations_yourself"
    | "review_general_link_sharing" | "raise_capacity_or_trim_list"
    | "plan_for_pending_confirmations" | "watch_remaining_capacity"
    | "collect_missing_meal_choices" | "add_seats_or_trim_list"
    | "assign_unassigned_guests" | "review_held_seats"
    | "review_arrival_list_at_door";
  forKind: AnalyticsRiskKind; message: string; /** Always true: nothing here applies or sends itself. */
  requiresHumanAction: true; /** Always false, stated so no caller can mistake it. */ autoApply: false;
}

export interface AnalyticsFunnelStage {
  stage: "invited" | "responded" | "confirmed" | "arrived"; people: number; pctOfInvited: number;
  pctOfPrevious: number;
}

export interface AnalyticsSection {
  sectionId: AnalyticsSectionId; invitedPeople: number; pendingPeople: number;
  confirmedPeople: number; arrivedPeople: number; tables: number;
  seats: number; freeSeats: number; heldSeats: number;
  bookedSeats: number; bookedPct: number;
}

export interface EventAnalytics {
  asOf: string; phase: AnalyticsPhase; daysUntilEvent: number | null;
  hoursUntilNumbersDeadline: number | null; numbersDeadlinePassed: boolean | null; funnel: AnalyticsFunnelStage[];
  response: {
    invitedPeople: number; invitedParties: number; pendingPeople: number;
    pendingParties: number; respondedPeople: number; confirmedPeople: number;
    confirmedParties: number; declinedPeople: number; declinedParties: number;
    pendingApprovalPeople: number; pendingApprovalParties: number; responseRatePct: number;
    confirmationRatePct: number; acceptanceRatePct: number; declineRatePct: number;
  };
  arrival: {
    arrivedPeople: number; arrivedParties: number; confirmedNotArrivedPeople: number;
    arrivalRateOfConfirmedPct: number; attendancePct: number;
  };
  engagement: {
    inviteSentParties: number; linkOpenedParties: number; linkOpenRateOfSentPct: number;
    remindersRecorded: number; pendingWithNoInviteRecordParties: number; pendingOpenedNotRespondedParties: number;
    generalLinkOpens: number;
    sources: { source: string; parties: number; people: number }[];
  };
  capacity: {
    seatCap: number | null; physicalSeats: number; effectiveCapacity: number | null;
    confirmedPeople: number; projectedPeople: number; headroomPeople: number | null;
    overCapacityBy: number; projectedOverBy: number; utilizationPct: number | null;
    projectedUtilizationPct: number | null;
  };
  meals: {
    options: { mealKey: string; people: number; sharePct: number }[];
    chosenPeople: number; missingPeople: number; missingParties: number;
    coveragePct: number;
  };
  seating: {
    hasSeating: boolean; tables: number; seats: number;
    freeSeats: number; heldSeats: number; bookedSeats: number;
    bookedPct: number; freePct: number; heldPct: number;
    tablesFullyBooked: number; tablesEmpty: number; tablesPartial: number;
    unassignedConfirmedParties: number; missingSeats: number; shortfallSeats: number;
  };
  sections: AnalyticsSection[]; risks: AnalyticsRisk[]; suggestions: AnalyticsSuggestion[];
  summary: { hardRisks: number; softRisks: number; infoRisks: number };
}

/** Risk thresholds, named once so docs/tests pin the same numbers. */
export const ANALYTICS_THRESHOLDS = {
  lowResponseRatePct: 50, lowResponseMinInvited: 5,
  lowResponseWindowDays: 14, highDeclineRatePct: 40,
  highDeclineMinResponded: 10, nearFullPct: 90,
  urgentWindowDays: 7, deadlineUrgentHours: 72,
  generalOpensWithoutRequests: 10,
} as const;

const SEVERITY_RANK: Record<AnalyticsSeverity, number> = {
  hard: 0, soft: 1, info: 2 };
const DAY_MS = 24 * 3600 * 1000;

function count(value: number | undefined, max = 100000): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(0, Math.floor(value)));
}
function partySizeOf(guest: AnalyticsGuestFact): number {
  return Math.max(1, count(guest.partySize, 1000));
}
function pct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}
function round1(value: number): number {
  return Math.round(value * 10) / 10; }
function timeOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : null;
}
function sectionOf(
  separated: boolean, sectionId: string | null | undefined,
): AnalyticsSectionId {
  if (!separated) return "all";
  return sectionId === "men" || sectionId === "women"
    ? sectionId : "unassigned";
}

interface People { people: number; parties: number }
function tally(guests: AnalyticsGuestFact[]): People {
  return { people: guests.reduce((sum, g) => sum + partySizeOf(g), 0),
    parties: guests.length };
}

export function analyzeEvent(snapshot: AnalyticsSnapshot): EventAnalytics {
  const asOfMs = timeOf(snapshot.asOf);
  const eventMs = timeOf(snapshot.eventDate);
  const deadlineMs = timeOf(snapshot.numbersDeadline);
  const daysUntilEvent = asOfMs !== null && eventMs !== null
    ? round1((eventMs - asOfMs) / DAY_MS) : null;
  const hoursUntilDeadline = asOfMs !== null && deadlineMs !== null
    ? round1((deadlineMs - asOfMs) / 3600000) : null;
  const phase: AnalyticsPhase = daysUntilEvent === null
    ? "unknown" : daysUntilEvent > 0 ? "upcoming" : "started";
  const withinDays = (days: number) =>
    daysUntilEvent !== null && daysUntilEvent >= 0 && daysUntilEvent <= days;
  const deadlineUrgent = hoursUntilDeadline !== null
    && hoursUntilDeadline <= ANALYTICS_THRESHOLDS.deadlineUrgentHours;

  const approved = snapshot.guests.filter((g) => g.approved !== false);
  const byStatus = (status: string) =>
    approved.filter((g) => g.status === status);
  const pending = tally(byStatus("INVITED"));
  const confirmedOnly = tally(byStatus("CONFIRMED"));
  const arrived = tally(byStatus("ARRIVED"));
  const declined = tally(byStatus("DECLINED"));
  const confirmed: People = {
    people: confirmedOnly.people + arrived.people,
    parties: confirmedOnly.parties + arrived.parties,
  };
  const invited: People = {
    people: pending.people + confirmed.people + declined.people,
    parties: pending.parties + confirmed.parties + declined.parties,
  };
  const respondedPeople = confirmed.people + declined.people;
  const pendingApproval = tally(snapshot.guests.filter((g) =>
    g.approved === false
    && (g.status === "INVITED" || g.status === "CONFIRMED")));

  const stagePeople: [AnalyticsFunnelStage["stage"], number][] = [
    ["invited", invited.people],
    ["responded", respondedPeople],
    ["confirmed", confirmed.people],
    ["arrived", arrived.people],
  ];
  const funnel = stagePeople.map(([stage, people], i) => ({
    stage, people,
    pctOfInvited: pct(people, invited.people),
    pctOfPrevious: i === 0 ? pct(people, people)
      : pct(people, stagePeople[i - 1][1]),
  }));
  // Engagement + sources (approved guests only).
  const sent = approved.filter((g) => g.inviteSent);
  const opened = approved.filter((g) => g.linkOpened);
  const pendingGuests = byStatus("INVITED");
  const sourceMap = new Map<string, People>();
  for (const guest of approved) {
    const source = guest.source === "general" || guest.source === "walkin"
      ? guest.source : "private";
    const entry = sourceMap.get(source) ?? { people: 0, parties: 0 };
    entry.people += partySizeOf(guest);
    entry.parties += 1;
    sourceMap.set(source, entry);
  }
  const sources = [...sourceMap.entries()].sort()
    .map(([source, value]) => ({ source, ...value }));
  const generalLinkOpens = count(snapshot.generalLinkOpens);
  // Seating utilization from seat statuses only.
  let seats = 0; let freeSeats = 0; let heldSeats = 0; let bookedSeats = 0;
  let tablesFullyBooked = 0; let tablesEmpty = 0; let tablesPartial = 0;
  for (const table of snapshot.tables) {
    let booked = 0;
    for (const status of table.seatStatuses) {
      seats += 1;
      if (status === "FREE") freeSeats += 1;
      else if (status === "HELD") heldSeats += 1;
      else if (status === "BOOKED") { bookedSeats += 1; booked += 1; }
    }
    if (table.seatStatuses.length > 0 && booked === table.seatStatuses.length) {
      tablesFullyBooked += 1;
    } else if (booked === 0) tablesEmpty += 1;
    else tablesPartial += 1;
  }
  const hasSeating = snapshot.tables.length > 0;
  const confirmedGuests = approved.filter((g) =>
    g.status === "CONFIRMED" || g.status === "ARRIVED");
  const missingSeats = hasSeating ? confirmedGuests.reduce((sum, g) =>
    sum + Math.max(0, partySizeOf(g) - count(g.bookedSeats)), 0) : 0;
  const unassignedConfirmedParties = hasSeating
    ? confirmedGuests.filter((g) => count(g.bookedSeats) === 0).length : 0;
  const shortfallSeats = Math.max(0, missingSeats - freeSeats);
  // Capacity: smaller positive bound wins; unknown stays null.
  const seatCap = snapshot.seatCap !== null
    && Number.isFinite(snapshot.seatCap) && snapshot.seatCap > 0
    ? Math.floor(snapshot.seatCap) : null;
  const bounds = [seatCap, seats > 0 ? seats : null]
    .filter((b): b is number => b !== null);
  const effectiveCapacity = bounds.length > 0 ? Math.min(...bounds) : null;
  const projectedPeople = confirmed.people + pending.people;
  const capacity = {
    seatCap,
    physicalSeats: seats,
    effectiveCapacity,
    confirmedPeople: confirmed.people,
    projectedPeople,
    headroomPeople: effectiveCapacity === null
      ? null : effectiveCapacity - confirmed.people,
    overCapacityBy: effectiveCapacity === null
      ? 0 : Math.max(0, confirmed.people - effectiveCapacity),
    projectedOverBy: effectiveCapacity === null
      ? 0 : Math.max(0, projectedPeople - effectiveCapacity),
    utilizationPct: effectiveCapacity === null
      ? null : pct(confirmed.people, effectiveCapacity),
    projectedUtilizationPct: effectiveCapacity === null
      ? null : pct(projectedPeople, effectiveCapacity),
  };
  // Meals: people per opaque key, zero-choice options kept visible.
  const mealPeople = new Map<string, number>();
  for (const key of snapshot.mealOptionKeys) {
    if (key && !mealPeople.has(key)) mealPeople.set(key, 0);
  }
  let chosenPeople = 0;
  const missingMealGuests = confirmedGuests.filter((g) => !g.mealKey);
  for (const guest of confirmedGuests) {
    if (!guest.mealKey) continue;
    chosenPeople += partySizeOf(guest);
    mealPeople.set(guest.mealKey,
      (mealPeople.get(guest.mealKey) ?? 0) + partySizeOf(guest));
  }
  const mealOptions = [...mealPeople.entries()]
    .map(([mealKey, people]) => ({
      mealKey, people, sharePct: pct(people, chosenPeople),
    }))
    .sort((a, b) => b.people - a.people
      || a.mealKey.localeCompare(b.mealKey));
  const hasMealOptions = snapshot.mealOptionKeys.length > 0;
  const missingMeal = hasMealOptions ? tally(missingMealGuests)
    : { people: 0, parties: 0 };
  // Per-section view (separated halls never fold into each other).
  const sectionIds: AnalyticsSectionId[] = snapshot.separatedHalls
    ? ["men", "women", "unassigned"] : ["all"];
  const sections = sectionIds.map((sectionId) => {
    const mine = approved.filter((g) =>
      sectionOf(snapshot.separatedHalls, g.sectionId) === sectionId);
    const myTables = snapshot.tables.filter((t) =>
      sectionOf(snapshot.separatedHalls, t.sectionId) === sectionId);
    const statuses = myTables.flatMap((t) => t.seatStatuses);
    const booked = statuses.filter((s) => s === "BOOKED").length;
    const inSection = (statusesWanted: string[]) => mine
      .filter((g) => statusesWanted.includes(g.status))
      .reduce((sum, g) => sum + partySizeOf(g), 0);
    return {
      sectionId,
      invitedPeople: inSection(["INVITED", "CONFIRMED", "ARRIVED", "DECLINED"]),
      pendingPeople: inSection(["INVITED"]),
      confirmedPeople: inSection(["CONFIRMED", "ARRIVED"]),
      arrivedPeople: inSection(["ARRIVED"]),
      tables: myTables.length,
      seats: statuses.length,
      freeSeats: statuses.filter((s) => s === "FREE").length,
      heldSeats: statuses.filter((s) => s === "HELD").length,
      bookedSeats: booked,
      bookedPct: pct(booked, statuses.length),
    };
  });

  const responseRatePct = pct(respondedPeople, invited.people);
  const declineRatePct = pct(declined.people, respondedPeople);
  const risks: AnalyticsRisk[] = [];
  const add = (risk: AnalyticsRisk) => risks.push(risk);
  const t = ANALYTICS_THRESHOLDS;

  if (invited.people === 0 && pendingApproval.people === 0) {
    add({
      kind: "no_guests", severity: "info",
      message: "No approved guests yet, so there is no funnel to read.",
      counts: { invitedPeople: 0 },
    });
  }
  if (invited.people > 0 && respondedPeople === 0
    && withinDays(t.lowResponseWindowDays)) {
    add({
      kind: "no_responses", severity: "soft",
      message: `${invited.people} invited people and no responses yet, with the event ${daysUntilEvent} day(s) away.`,
      counts: { invitedPeople: invited.people, respondedPeople: 0 },
    });
  } else if (invited.people >= t.lowResponseMinInvited
    && responseRatePct < t.lowResponseRatePct
    && withinDays(t.lowResponseWindowDays)) {
    add({
      kind: "low_response_rate",
      severity: withinDays(3) ? "hard" : "soft",
      message: `Only ${responseRatePct}% of ${invited.people} invited people have responded (${pending.people} still pending), with the event ${daysUntilEvent} day(s) away.`,
      counts: { invitedPeople: invited.people, pendingPeople: pending.people, responseRatePct, },
    });
  }
  if (respondedPeople >= t.highDeclineMinResponded
    && declineRatePct >= t.highDeclineRatePct) {
    add({
      kind: "high_decline_rate", severity: "info",
      message: `${declineRatePct}% of the ${respondedPeople} people who responded declined (${declined.people} people).`,
      counts: { declinedPeople: declined.people, declineRatePct },
    });
  }
  if (pendingApproval.people > 0) {
    add({
      kind: "pending_approvals_waiting",
      severity: withinDays(t.urgentWindowDays) || deadlineUrgent
        ? "soft" : "info",
      message: `${pendingApproval.people} people in ${pendingApproval.parties} parties are waiting for approval and are not in the invited count yet.`,
      counts: {
        pendingApprovalPeople: pendingApproval.people,
        pendingApprovalParties: pendingApproval.parties,
      },
    });
  }
  const pendingNoInviteRecord = pendingGuests
    .filter((g) => !g.inviteSent).length;
  if (pendingNoInviteRecord > 0 && withinDays(t.lowResponseWindowDays)) {
    add({
      kind: "invite_send_not_recorded", severity: "info",
      message: `${pendingNoInviteRecord} pending parties have no recorded invite send in the system; they may have been reached another way.`,
      counts: { parties: pendingNoInviteRecord },
    });
  }
  const pendingOpened = pendingGuests.filter((g) => g.linkOpened).length;
  if (pendingOpened > 0 && withinDays(t.urgentWindowDays)) {
    add({
      kind: "opened_not_responded", severity: "info",
      message: `${pendingOpened} pending parties opened their invitation but have not responded yet.`,
      counts: { parties: pendingOpened },
    });
  }
  const generalParties = sources.find((s) => s.source === "general")?.parties ?? 0;
  if (generalLinkOpens >= t.generalOpensWithoutRequests
    && generalParties === 0 && pendingApproval.parties === 0) {
    add({
      kind: "general_link_opens_without_requests", severity: "info",
      message: `The general link was opened from ${generalLinkOpens} browsers but no general-link guests have joined yet.`,
      counts: { generalLinkOpens },
    });
  }
  if (capacity.overCapacityBy > 0) {
    add({
      kind: "over_capacity", severity: "hard",
      message: `${confirmed.people} confirmed people exceed the effective capacity of ${effectiveCapacity} by ${capacity.overCapacityBy}.`,
      counts: {
        confirmedPeople: confirmed.people,
        effectiveCapacity: effectiveCapacity ?? 0,
        overCapacityBy: capacity.overCapacityBy,
      },
    });
  } else if (capacity.projectedOverBy > 0) {
    add({
      kind: "projected_over_capacity", severity: "soft",
      message: `If all ${pending.people} pending people confirm, ${projectedPeople} people would exceed the effective capacity of ${effectiveCapacity} by ${capacity.projectedOverBy}.`,
      counts: {
        projectedPeople, pendingPeople: pending.people,
        effectiveCapacity: effectiveCapacity ?? 0,
        projectedOverBy: capacity.projectedOverBy,
      },
    });
  } else if (capacity.utilizationPct !== null
    && capacity.utilizationPct >= t.nearFullPct) {
    add({
      kind: "capacity_near_full", severity: "soft",
      message: `Confirmed people already use ${capacity.utilizationPct}% of the effective capacity of ${effectiveCapacity}.`,
      counts: {
        confirmedPeople: confirmed.people,
        effectiveCapacity: effectiveCapacity ?? 0,
        utilizationPct: capacity.utilizationPct,
      },
    });
  }
  if (missingMeal.people > 0) {
    add({
      kind: "meal_choices_missing",
      severity: deadlineUrgent || withinDays(t.urgentWindowDays)
        ? "soft" : "info",
      message: `${missingMeal.people} confirmed people in ${missingMeal.parties} parties have no meal choice yet.`,
      counts: { missingPeople: missingMeal.people, missingParties: missingMeal.parties, },
    });
  }
  if (shortfallSeats > 0) {
    add({
      kind: "seating_shortfall", severity: "hard",
      message: `Confirmed guests still need ${missingSeats} seat(s) but only ${freeSeats} are free — short by ${shortfallSeats}.`,
      counts: { missingSeats, freeSeats, shortfallSeats },
    });
  } else if (unassignedConfirmedParties > 0) {
    add({
      kind: "unassigned_confirmed_guests", severity: "soft",
      message: `${unassignedConfirmedParties} confirmed parties have no seat yet, and ${freeSeats} seat(s) are free.`,
      counts: { unassignedConfirmedParties, missingSeats, freeSeats, },
    });
  }
  if (heldSeats > 0 && missingSeats > freeSeats
    && missingSeats <= freeSeats + heldSeats) {
    add({
      kind: "held_seats_blocking", severity: "info",
      message: `${heldSeats} held seat(s) would cover the ${missingSeats} seat(s) confirmed guests still need if the holds lapse or are confirmed.`,
      counts: { heldSeats, missingSeats, freeSeats },
    });
  }
  const confirmedNotArrived = confirmedOnly.people;
  if (phase === "started" && confirmedNotArrived > 0) {
    add({
      kind: "arrival_gap",
      severity: daysUntilEvent !== null && daysUntilEvent < -1
        ? "hard" : "soft",
      message: `${arrived.people} of ${confirmed.people} confirmed people have arrived; ${confirmedNotArrived} have not been checked in.`,
      counts: {
        arrivedPeople: arrived.people,
        confirmedPeople: confirmed.people,
        confirmedNotArrivedPeople: confirmedNotArrived,
      },
    });
  }

  risks.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || a.kind.localeCompare(b.kind)
    || a.message.localeCompare(b.message));

  const ACTION: Record<AnalyticsRiskKind, AnalyticsSuggestion["action"]> = {
    no_guests: "add_guests_or_share_link_yourself",
    no_responses: "remind_pending_guests_yourself",
    low_response_rate: "remind_pending_guests_yourself",
    high_decline_rate: "review_guest_list_and_capacity",
    pending_approvals_waiting: "decide_pending_approvals",
    invite_send_not_recorded: "check_invites_were_sent",
    opened_not_responded: "follow_up_opened_invitations_yourself",
    general_link_opens_without_requests: "review_general_link_sharing",
    over_capacity: "raise_capacity_or_trim_list",
    projected_over_capacity: "plan_for_pending_confirmations",
    capacity_near_full: "watch_remaining_capacity",
    meal_choices_missing: "collect_missing_meal_choices",
    seating_shortfall: "add_seats_or_trim_list",
    unassigned_confirmed_guests: "assign_unassigned_guests",
    held_seats_blocking: "review_held_seats",
    arrival_gap: "review_arrival_list_at_door",
  };
  const suggestions: AnalyticsSuggestion[] = risks.map((risk) => ({
    action: ACTION[risk.kind],
    forKind: risk.kind,
    message: risk.message,
    requiresHumanAction: true,
    autoApply: false,
  }));

  return {
    asOf: snapshot.asOf,
    phase,
    daysUntilEvent,
    hoursUntilNumbersDeadline: hoursUntilDeadline,
    numbersDeadlinePassed: hoursUntilDeadline === null
      ? null : hoursUntilDeadline < 0,
    funnel,
    response: {
      invitedPeople: invited.people,
      invitedParties: invited.parties,
      pendingPeople: pending.people,
      pendingParties: pending.parties,
      respondedPeople,
      confirmedPeople: confirmed.people,
      confirmedParties: confirmed.parties,
      declinedPeople: declined.people,
      declinedParties: declined.parties,
      pendingApprovalPeople: pendingApproval.people,
      pendingApprovalParties: pendingApproval.parties,
      responseRatePct,
      confirmationRatePct: pct(confirmed.people, invited.people),
      acceptanceRatePct: pct(confirmed.people, respondedPeople),
      declineRatePct,
    },
    arrival: {
      arrivedPeople: arrived.people,
      arrivedParties: arrived.parties,
      confirmedNotArrivedPeople: confirmedNotArrived,
      arrivalRateOfConfirmedPct: pct(arrived.people, confirmed.people),
      attendancePct: pct(arrived.people, invited.people - declined.people),
    },
    engagement: {
      inviteSentParties: sent.length,
      linkOpenedParties: opened.length,
      linkOpenRateOfSentPct: pct(
        opened.filter((g) => g.inviteSent).length, sent.length),
      remindersRecorded: approved.reduce(
        (sum, g) => sum + count(g.reminderCount), 0),
      pendingWithNoInviteRecordParties: pendingNoInviteRecord,
      pendingOpenedNotRespondedParties: pendingOpened,
      generalLinkOpens,
      sources,
    },
    capacity,
    meals: {
      options: mealOptions,
      chosenPeople,
      missingPeople: missingMeal.people,
      missingParties: missingMeal.parties,
      coveragePct: pct(chosenPeople, confirmed.people),
    },
    seating: {
      hasSeating,
      tables: snapshot.tables.length,
      seats, freeSeats, heldSeats, bookedSeats,
      bookedPct: pct(bookedSeats, seats),
      freePct: pct(freeSeats, seats),
      heldPct: pct(heldSeats, seats),
      tablesFullyBooked, tablesEmpty, tablesPartial,
      unassignedConfirmedParties, missingSeats, shortfallSeats,
    },
    sections,
    risks,
    suggestions,
    summary: {
      hardRisks: risks.filter((r) => r.severity === "hard").length,
      softRisks: risks.filter((r) => r.severity === "soft").length,
      infoRisks: risks.filter((r) => r.severity === "info").length,
    },
  };
}
