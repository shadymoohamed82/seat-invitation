/**
 * Response-shape guards for guest import save + AI tidy (Design45).
 *
 * A 200/201 is not success by itself: a malformed body used to read
 * as "saved" (paste + review rows cleared, nobody saved) and as
 * "tidied" (nothing changed). Success requires the real route shape:
 *  - POST /api/events/[id]/guests → 201 { guests, saved, skipped }
 *    with saved === guests.length and saved + skipped.length ===
 *    submitted rows (every submitted row is saved or named skipped).
 *  - POST /api/ai/organize-guests → 200 { suggestions } with each
 *    suggestion matching the server schema (index int ≥ 0, optional
 *    name ≤120, partySize int 1–20, group/meal nullable strings).
 * Anything else returns null and the caller names the failure in
 * place, keeps the draft, and offers retry of the same action.
 */
import type { AiSuggestion, OrganizedRow } from "@/lib/shared/paste-organize";
import { newOperationId } from "@/lib/operation-id";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isIntIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isOptString = (v: unknown, max: number): boolean =>
  v === undefined || (typeof v === "string" && v.length <= max);
const isOptNullableString = (v: unknown, max: number): boolean =>
  v === undefined || v === null || (typeof v === "string" && v.length <= max);

export interface SkippedRow {
  name: string;
  reason: string;
  /** Submitted-row index (Design46); absent only from an older server. */
  index?: number;
}

export interface GuestSaveOutcome {
  saved: number;
  /** People across the guests the server actually returned. */
  people: number;
  skipped: SkippedRow[];
}

/** A review row carrying the server's refusal reason (Design46). */
export type ReviewRow = OrganizedRow & { saveReason?: string };

/**
 * The review list after a confirmed save outcome: saved rows leave,
 * skipped rows RETURN with their reason on the row (party size,
 * phone, group, meal intact — fixable, not re-typed), and rows that
 * were never submitted (empty name) stay. Mapping is by the
 * server's submitted index; an older server without indexes falls
 * back to sequential name matching, and a skipped row that cannot
 * be matched keeps the WHOLE list — losing a row is the one outcome
 * this must never produce (the operation id makes a re-save replay
 * server-side instead of duplicating).
 */
export function rowsAfterSave(
  rows: ReviewRow[],
  submitted: ReviewRow[],
  skipped: SkippedRow[],
): ReviewRow[] {
  const reasonByRow = new Map<ReviewRow, string>();
  const matched = new Set<ReviewRow>();
  let unmatched = false;
  for (const row of skipped) {
    const candidate =
      row.index !== undefined
        ? submitted[row.index]
        : submitted.find(
            (r) => !matched.has(r) && r.name.slice(0, 80) === row.name,
          );
    if (!candidate || matched.has(candidate)) {
      unmatched = true;
      continue;
    }
    matched.add(candidate);
    reasonByRow.set(candidate, row.reason);
  }
  const submittedSet = new Set(submitted);
  return rows
    .filter((r) => unmatched || !submittedSet.has(r) || reasonByRow.has(r))
    .map((r) =>
      reasonByRow.has(r) ? { ...r, saveReason: reasonByRow.get(r) } : r,
    );
}

export function parseGuestSaveResponse(
  data: unknown,
  submitted: number,
): GuestSaveOutcome | null {
  if (!isRecord(data)) return null;
  const { guests, saved, skipped } = data;
  if (!Array.isArray(guests) || !Array.isArray(skipped)) return null;
  if (!isIntIn(saved, 0, submitted) || saved !== guests.length) return null;
  if (saved + skipped.length !== submitted) return null;
  let people = 0;
  for (const guest of guests) {
    if (!isRecord(guest)) return null;
    if (typeof guest.id !== "string" || guest.id.length === 0) return null;
    if (typeof guest.name !== "string" || guest.name.length === 0) return null;
    if (!isIntIn(guest.partySize, 1, 20)) return null;
    people += guest.partySize;
  }
  const namedSkipped: SkippedRow[] = [];
  const seenIndexes = new Set<number>();
  for (const row of skipped) {
    if (!isRecord(row)) return null;
    if (typeof row.name !== "string" || typeof row.reason !== "string") return null;
    if (row.reason.length === 0) return null;
    // Index, when present, must name a real submitted row exactly
    // once — a bogus index would return the wrong row to review.
    if (row.index !== undefined) {
      if (!isIntIn(row.index, 0, submitted - 1) || seenIndexes.has(row.index)) return null;
      seenIndexes.add(row.index);
      namedSkipped.push({ name: row.name, reason: row.reason, index: row.index });
    } else {
      namedSkipped.push({ name: row.name, reason: row.reason });
    }
  }
  return { saved, people, skipped: namedSkipped };
}

export function parseTidySuggestions(data: unknown): AiSuggestion[] | null {
  if (!isRecord(data) || !Array.isArray(data.suggestions)) return null;
  if (data.suggestions.length > 60) return null;
  const suggestions: AiSuggestion[] = [];
  for (const s of data.suggestions) {
    if (!isRecord(s)) return null;
    if (!isIntIn(s.index, 0, Number.MAX_SAFE_INTEGER)) return null;
    if (!isOptString(s.name, 120)) return null;
    if (s.partySize !== undefined && !isIntIn(s.partySize, 1, 20)) return null;
    if (!isOptNullableString(s.group, 80)) return null;
    if (!isOptNullableString(s.meal, 60)) return null;
    suggestions.push({
      index: s.index,
      name: s.name as string | undefined,
      partySize: s.partySize as number | undefined,
      group: (s.group as string | null | undefined) ?? null,
      meal: (s.meal as string | null | undefined) ?? null,
    });
  }
  return suggestions;
}

/** One submitted import row, as the route schema takes it. */
export interface GuestSavePayloadRow {
  name: string;
  partySize: number;
  group: string | null;
  phone: string | null;
  meal: string | null;
}

export function guestSavePayload(rows: ReviewRow[]): GuestSavePayloadRow[] {
  // v2.5 (A13): the phone column is no longer dropped — it feeds
  // the WhatsApp invite (A14).
  return rows.map((r) => ({
    name: r.name,
    partySize: r.partySize,
    group: r.group,
    phone: r.phone ?? null,
    meal: r.meal ?? null,
  }));
}

/**
 * One operation id per submitted payload (Design46): a retry of
 * the same payload — Try again after a malformed-success response,
 * where the server may already have committed — reuses the id and
 * replays server-side instead of duplicating guests. An edited
 * payload is a different operation and mints a new id; a confirmed
 * outcome clears it, so a deliberate re-import of the same list
 * later is a new import, not a replay.
 */
export class SaveOperationTracker {
  private current: { fingerprint: string; operationId: string } | null = null;

  operationIdFor(payload: GuestSavePayloadRow[]): string {
    const fingerprint = JSON.stringify(payload);
    if (this.current?.fingerprint !== fingerprint) {
      this.current = { fingerprint, operationId: newOperationId() };
    }
    return this.current.operationId;
  }

  /** Server truth confirmed: the next save is a new operation. */
  confirm(): void {
    this.current = null;
  }
}
