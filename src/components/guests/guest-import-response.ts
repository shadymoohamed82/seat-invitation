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
import type { AiSuggestion } from "@/lib/shared/paste-organize";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isIntIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isOptString = (v: unknown, max: number): boolean =>
  v === undefined || (typeof v === "string" && v.length <= max);
const isOptNullableString = (v: unknown, max: number): boolean =>
  v === undefined || v === null || (typeof v === "string" && v.length <= max);

export interface GuestSaveOutcome {
  saved: number;
  /** People across the guests the server actually returned. */
  people: number;
  skipped: { name: string; reason: string }[];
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
  const namedSkipped: { name: string; reason: string }[] = [];
  for (const row of skipped) {
    if (!isRecord(row)) return null;
    if (typeof row.name !== "string" || typeof row.reason !== "string") return null;
    if (row.reason.length === 0) return null;
    namedSkipped.push({ name: row.name, reason: row.reason });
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
