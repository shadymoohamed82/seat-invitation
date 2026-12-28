/**
 * Numbers-deadline freeze leaf (feature boundaries row 5, slice 5A,
 * plan E1): moved verbatim from src/lib/events.ts. Pure, zero DB —
 * seating (booking), guests (seat-pick-requests) and the events
 * fingerprint all read it, so it lives in shared, never behind a
 * feature barrel (R3: features never import each other).
 *
 * Instant reading (Recovery Phase 2 A): every value is read through
 * venueInstantMs — an offset/Z value is that instant, a no-offset
 * value is venue wall time (Africa/Cairo). The Settings form stores
 * the deadline as a UTC instant while the event date stays wall
 * time; comparing raw Date values mixed the two kinds and let a
 * deadline hours after the night starts pass as "before".
 */
import { venueInstantMs } from "./days-to-go";

/** True when the event's numbers deadline has passed. Null deadline = never frozen. */
export function isNumbersFrozen(event: { numbersDeadline: string | null }): boolean {
  if (!event.numbersDeadline) return false;
  const t = venueInstantMs(event.numbersDeadline);
  return t !== null && Date.now() >= t;
}

/**
 * RSVP/numbers deadline sanity (lifecycle audit D3). The deadline
 * is the host's reply-freeze moment; a deadline AFTER the event
 * itself can never freeze anything before the night and only
 * confuses guests who are shown it. Pure verdict — wired into the
 * settings PATCH and event creation (Recovery Phase 2 A); null
 * (no deadline) and an unreadable event date fail open, matching
 * isNumbersFrozen.
 */
export type NumbersDeadlineVerdict =
  | { ok: true }
  | { ok: false; reason: "invalid" | "after-event" };

export function validateNumbersDeadline(
  deadline: string | null,
  eventDate: string,
): NumbersDeadlineVerdict {
  if (deadline === null) return { ok: true };
  const t = venueInstantMs(deadline);
  if (t === null) return { ok: false, reason: "invalid" };
  const eventT = venueInstantMs(eventDate);
  if (eventT !== null && t > eventT) {
    return { ok: false, reason: "after-event" };
  }
  return { ok: true };
}

/**
 * Re-date helper (lifecycle audit D9): when the host moves the
 * event, a numbers deadline set relative to the old date should
 * keep the same lead time before the new date — otherwise a
 * postponed night keeps a deadline in the past (frozen forever)
 * or a moved-earlier night keeps one after it. Shifts by the
 * exact date delta (venue instants, so a DST change between the
 * two dates keeps the wall-clock lead); null stays null,
 * unreadable input returns the deadline unchanged (fail open,
 * host can re-set it). Wired into the settings PATCH beside
 * gateRedate (Recovery Phase 2 A): an explicit deadline in the
 * same save always wins over the shift.
 */
export function shiftDeadlineForRedate(
  deadline: string | null,
  oldEventDate: string,
  newEventDate: string,
): string | null {
  if (!deadline) return null;
  const d = venueInstantMs(deadline);
  const oldT = venueInstantMs(oldEventDate);
  const newT = venueInstantMs(newEventDate);
  if (d === null || oldT === null || newT === null) {
    return deadline;
  }
  return new Date(d + (newT - oldT)).toISOString();
}
