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
