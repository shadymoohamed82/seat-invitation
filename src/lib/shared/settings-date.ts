/**
 * Settings date rule — shared leaf (month-later lifecycle audit).
 *
 * A finished night is still the organizer's to tend: fix a name on
 * the keepsake, close the general link, correct the thank-you
 * words. Before this leaf, ANY Settings save a month later was
 * refused — the form always sent the (now past) stored date, the
 * client guard and the server schema both demanded a future date,
 * so the whole save died on a field the host never touched.
 *
 * The rule, one place for client + server: a date the host did
 * not move is never refused for being past; a date moved TO the
 * past is refused exactly as creation refuses it. Comparison is
 * to the minute — the form's datetime-local value drops seconds
 * the stored ISO may carry, and that truncation is not a move.
 */
const MINUTE_MS = 60_000;

function minuteOf(value: string): number | null {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : Math.floor(t / MINUTE_MS);
}

/** Same instant to the minute (form truncation is not a move). */
export function isSameEventInstant(a: string, b: string): boolean {
  const ma = minuteOf(a);
  const mb = minuteOf(b);
  return ma !== null && ma === mb;
}

/**
 * True when this settings date must be refused: it MOVES the
 * event (different instant than stored) to a past time. An
 * unmoved past date, a move to the future, and an unreadable
 * stored date (fail toward the host's save; schema validity of
 * the new value is checked separately) are all allowed.
 */
export function settingsDateMovedToPast(input: {
  next: string;
  current: string;
  now?: Date;
}): boolean {
  if (isSameEventInstant(input.next, input.current)) return false;
  const next = new Date(input.next).getTime();
  if (Number.isNaN(next)) return false;
  return next < (input.now ?? new Date()).getTime();
}
