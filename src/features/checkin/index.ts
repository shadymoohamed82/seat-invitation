/**
 * Check-in feature — public API (row 6, feature boundaries).
 *
 * SERVER BARREL: a client component must NEVER import this file —
 * it re-exports database code. The door client imports
 * src/features/door; shared types live in
 * src/lib/shared/checkin-types.ts.
 *
 * Idempotency payload-compare 409, C#10 unapproved general-link
 * refusal and second-scan original entry time are unchanged from
 * src/lib/checkin.ts (moved verbatim, split at stillOutside).
 */
export { checkIn, syncCheckIns } from "./checkin";
export {
  stillOutside,
  checkinMethodsForEvent,
  checkinMethodBreakdown,
} from "./still-outside";
export type { StillOutsideGuest } from "./still-outside";
export type { CheckInEvent, CheckInResult } from "@/lib/shared/checkin-types";
export { ENTRY_CODE_RE, isEntryCodeFormat } from "@/lib/entry-code";
