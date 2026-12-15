/**
 * Numbers-deadline freeze leaf (feature boundaries row 5, slice 5A,
 * plan E1): moved verbatim from src/lib/events.ts. Pure, zero DB —
 * seating (booking), guests (seat-pick-requests) and the events
 * fingerprint all read it, so it lives in shared, never behind a
 * feature barrel (R3: features never import each other).
 */

/** True when the event's numbers deadline has passed. Null deadline = never frozen. */
export function isNumbersFrozen(event: { numbersDeadline: string | null }): boolean {
  if (!event.numbersDeadline) return false;
  const t = new Date(event.numbersDeadline).getTime();
  return !Number.isNaN(t) && Date.now() >= t;
}

/**
 * RSVP/numbers deadline sanity (lifecycle audit D3). The deadline
 * is the host's reply-freeze moment; a deadline AFTER the event
 * itself can never freeze anything before the night and only
 * confuses guests who are shown it. Pure verdict — the settings
 * write path adopts it (settings slice owns that wiring); null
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
  const t = new Date(deadline).getTime();
  if (Number.isNaN(t)) return { ok: false, reason: "invalid" };
  const eventT = new Date(eventDate).getTime();
  if (!Number.isNaN(eventT) && t > eventT) {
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
 * exact date delta; null stays null, unreadable input returns
 * the deadline unchanged (fail open, host can re-set it). The
 * settings route adopts this beside gateRedate (settings slice
 * owns that wiring — this leaf is the tested rule).
 */
export function shiftDeadlineForRedate(
  deadline: string | null,
  oldEventDate: string,
  newEventDate: string,
): string | null {
  if (!deadline) return null;
  const d = new Date(deadline).getTime();
  const oldT = new Date(oldEventDate).getTime();
  const newT = new Date(newEventDate).getTime();
  if (Number.isNaN(d) || Number.isNaN(oldT) || Number.isNaN(newT)) {
    return deadline;
  }
  return new Date(d + (newT - oldT)).toISOString();
}
