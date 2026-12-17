/**
 * Guest-list data-quality analysis — deterministic, counts only.
 *
 * The gap this closes: an organizer (or their agent) could ask
 * "how many confirmed?" and "analyze seating", but nothing
 * answered "is my guest list itself clean?" — the imported
 * spreadsheet with the same family twice, phones missing for
 * half the private invitations, a party of 40 typed by mistake.
 * Those problems surface at the door if nobody checks earlier.
 *
 * Privacy shape, same rule as seating.analyze / events.analyze:
 * names and phones NEVER enter this module. The server handler
 * (agent-tools.ts) normalizes name/phone in its own scope and
 * passes only opaque duplicate-group ids (assigned solely when
 * a group has 2+ rows) plus phone state. This module therefore
 * cannot leak PII in a result, a log or a model prompt — it
 * never held any. The named view stays the host dashboard,
 * where the organizer fixes rows themselves: every issue here
 * is a human task, nothing auto-merges, edits or sends.
 *
 * Pure leaf: no DB, clock or model. Zero model cost.
 */

export type GuestQualitySeverity = "hard" | "soft" | "info";

export interface GuestQualityFact {
  status: string;
  partySize: number;
  approved: boolean;
  sectionId: string | null;
  source: string | null;
  /** Normalized name was blank/whitespace. */
  nameBlank: boolean;
  /** Opaque group id when 2+ rows share a normalized name. */
  nameGroup: number | null;
  /** Opaque group id when 2+ rows share a normalized phone. */
  phoneGroup: number | null;
  /** Opaque group id when 2+ rows share name AND phone. */
  exactGroup: number | null;
  phoneState: "missing" | "invalid" | "ok";
  mealChosen: boolean;
  bookedSeats: number;
}

export interface GuestQualityInput {
  guests: GuestQualityFact[];
  separatedHalls: boolean;
  mealOptionsCount: number;
  seatCap: number | null;
}

export type GuestQualityIssueKind =
  | "duplicate_exact" | "duplicate_name" | "duplicate_phone"
  | "missing_phone" | "invalid_phone" | "blank_name"
  | "party_size_invalid" | "party_size_large"
  | "party_over_seat_cap" | "confirmed_without_meal"
  | "declined_with_seats" | "section_unassigned";

export interface GuestQualityIssue {
  kind: GuestQualityIssueKind;
  severity: GuestQualitySeverity;
  /** Parties affected (rows), never names. */
  parties: number;
  /** People those parties represent, where it matters. */
  people: number;
  /** Duplicate groups, for the duplicate kinds only. */
  groups?: number;
  /** Rows beyond the first in each duplicate group. */
  extraRows?: number;
  /** What the human does next. Nothing here applies itself. */
  action:
    | "merge_or_remove_duplicate_rows_yourself"
    | "check_same_name_rows_are_different_people"
    | "check_shared_phone_rows"
    | "add_missing_phones_yourself"
    | "fix_invalid_phones_yourself"
    | "name_the_blank_rows_yourself"
    | "fix_party_sizes_yourself"
    | "confirm_large_parties_yourself"
    | "collect_missing_meal_choices"
    | "release_declined_seats_yourself"
    | "assign_halls_yourself";
  requiresHumanAction: true;
  autoApply: false;
}

export interface GuestQualityReport {
  totals: {
    parties: number;
    people: number;
    activeParties: number;
    activePeople: number;
    /** General-link guests legitimately may have no phone. */
    generalLinkMissingPhoneParties: number;
  };
  issues: GuestQualityIssue[];
  summary: {
    hardIssues: number;
    softIssues: number;
    infoIssues: number;
    /** Parties touched by at least one hard/soft issue kind. */
    partiesNeedingReview: number;
    grade: "clean" | "minor" | "needs-review";
  };
  requiresHumanAction: true;
  autoApply: false;
}

/** A party above this is probably a typo (or a bus). Verify, never block. */
export const LARGE_PARTY_THRESHOLD = 10;

const ACTIVE = new Set(["INVITED", "CONFIRMED", "PENDING_APPROVAL", "ARRIVED"]);
const SEVERITY_RANK: Record<GuestQualitySeverity, number> = {
  hard: 0, soft: 1, info: 2,
};

function peopleOf(rows: GuestQualityFact[]): number {
  return rows.reduce(
    (sum, g) => sum + Math.max(0, Math.floor(g.partySize) || 0), 0);
}

function duplicateStats(
  rows: GuestQualityFact[], key: "nameGroup" | "phoneGroup" | "exactGroup",
): { rows: GuestQualityFact[]; groups: number; extraRows: number } {
  const byGroup = new Map<number, GuestQualityFact[]>();
  for (const row of rows) {
    const group = row[key];
    if (group === null) continue;
    const list = byGroup.get(group) ?? [];
    list.push(row);
    byGroup.set(group, list);
  }
  const dupRows = [...byGroup.values()].filter((l) => l.length > 1).flat();
  return {
    rows: dupRows,
    groups: [...byGroup.values()].filter((l) => l.length > 1).length,
    extraRows: dupRows.length
      - [...byGroup.values()].filter((l) => l.length > 1).length,
  };
}

export function analyzeGuestListQuality(
  input: GuestQualityInput,
): GuestQualityReport {
  const guests = input.guests;
  const active = guests.filter((g) => ACTIVE.has(g.status));
  const issues: GuestQualityIssue[] = [];
  const needingReview = new Set<GuestQualityFact>();

  const push = (
    kind: GuestQualityIssueKind,
    severity: GuestQualitySeverity,
    rows: GuestQualityFact[],
    action: GuestQualityIssue["action"],
    extra?: { groups: number; extraRows: number },
  ) => {
    if (rows.length === 0) return;
    if (severity !== "info") rows.forEach((r) => needingReview.add(r));
    issues.push({
      kind, severity, parties: rows.length, people: peopleOf(rows),
      ...(extra ? { groups: extra.groups, extraRows: extra.extraRows } : {}),
      action, requiresHumanAction: true, autoApply: false,
    });
  };

  // Exact duplicates (same name + same phone) are the import
  // accident: hard, because counts, meals and seats double.
  const exact = duplicateStats(active, "exactGroup");
  push("duplicate_exact", "hard", exact.rows,
    "merge_or_remove_duplicate_rows_yourself", exact);
  // Same name, not an exact duplicate: two cousins share names
  // in every family — soft, a human eyeball, never auto-merge.
  const exactSet = new Set(exact.rows);
  const byName = duplicateStats(active, "nameGroup");
  push("duplicate_name", "soft",
    byName.rows.filter((r) => !exactSet.has(r)),
    "check_same_name_rows_are_different_people", byName);
  // Shared phone across different names: often one family phone
  // typed for everyone — soft, it breaks per-guest reminders.
  const byPhone = duplicateStats(active, "phoneGroup");
  push("duplicate_phone", "soft",
    byPhone.rows.filter((r) => !exactSet.has(r)),
    "check_shared_phone_rows", byPhone);

  // Missing phone only bites where the organizer sends the
  // invitation themselves (private rows). General-link guests
  // arrived on their own; their missing phone is a total, not
  // an issue — flagging it would train organizers to ignore us.
  push("missing_phone", "soft",
    active.filter((g) => g.phoneState === "missing"
      && g.source !== "general" && g.source !== "walkin"),
    "add_missing_phones_yourself");
  push("invalid_phone", "soft",
    active.filter((g) => g.phoneState === "invalid"),
    "fix_invalid_phones_yourself");
  push("blank_name", "hard",
    guests.filter((g) => g.nameBlank),
    "name_the_blank_rows_yourself");

  push("party_size_invalid", "hard",
    guests.filter((g) => !Number.isFinite(g.partySize)
      || Math.floor(g.partySize) < 1),
    "fix_party_sizes_yourself");
  push("party_size_large", "soft",
    active.filter((g) => g.partySize > LARGE_PARTY_THRESHOLD),
    "confirm_large_parties_yourself");
  if (input.seatCap !== null && input.seatCap > 0) {
    push("party_over_seat_cap", "hard",
      active.filter((g) => g.partySize > input.seatCap!),
      "fix_party_sizes_yourself");
  }

  if (input.mealOptionsCount > 0) {
    push("confirmed_without_meal", "soft",
      guests.filter((g) => (g.status === "CONFIRMED"
        || g.status === "ARRIVED") && !g.mealChosen),
      "collect_missing_meal_choices");
  }
  // A declined party still holding booked seats starves the hall.
  push("declined_with_seats", "hard",
    guests.filter((g) => g.status === "DECLINED" && g.bookedSeats > 0),
    "release_declined_seats_yourself");
  if (input.separatedHalls) {
    push("section_unassigned", "soft",
      active.filter((g) => g.sectionId !== "men"
        && g.sectionId !== "women"),
      "assign_halls_yourself");
  }

  issues.sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || b.parties - a.parties
    || a.kind.localeCompare(b.kind));

  const hardIssues = issues.filter((i) => i.severity === "hard").length;
  const softIssues = issues.filter((i) => i.severity === "soft").length;
  return {
    totals: {
      parties: guests.length,
      people: peopleOf(guests),
      activeParties: active.length,
      activePeople: peopleOf(active),
      generalLinkMissingPhoneParties: active.filter(
        (g) => g.phoneState === "missing"
          && (g.source === "general" || g.source === "walkin")).length,
    },
    issues,
    summary: {
      hardIssues,
      softIssues,
      infoIssues: issues.filter((i) => i.severity === "info").length,
      partiesNeedingReview: needingReview.size,
      grade: hardIssues > 0 ? "needs-review"
        : softIssues > 0 ? "minor" : "clean",
    },
    requiresHumanAction: true,
    autoApply: false,
  };
}
