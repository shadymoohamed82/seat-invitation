/**
 * Rolling sample dates (lifecycle audit D6) — pure leaf.
 *
 * Sample/demo moments were fixed calendar dates (occasion worlds
 * in mid-2027, the demo dinner 2027-03-12). Fixed dates rot: the
 * countdown reaches zero, then the "upcoming" sample is in the
 * past and the showcase lies. The anchor stays the designed
 * moment (same month/day/time); when it comes within the lead
 * window it rolls forward by whole years until it is comfortably
 * ahead again. One helper, so the gallery card, the countdown
 * and the demo seed/reset can never disagree about "when".
 *
 * The weekday is NOT preserved (a Friday sample may land on a
 * Saturday in a later year) — the displayed weekday is always
 * formatted from the rolled instant, so label and countdown
 * stay consistent; only the fiction's weekday drifts.
 */

/** Minimum days a sample moment must stay ahead of "now". */
export const SAMPLE_MIN_LEAD_DAYS = 45;

const DAY_MS = 86_400_000;

/**
 * Roll an ISO instant (with offset) forward by whole years until
 * it is at least `minLeadDays` ahead of `nowMs`. Returns epoch
 * ms. An unparseable anchor returns NaN (callers fail open to
 * their existing no-countdown path).
 */
export function rollingSampleInstant(
  anchorIso: string,
  nowMs: number,
  minLeadDays: number = SAMPLE_MIN_LEAD_DAYS,
): number {
  const anchor = new Date(anchorIso);
  if (Number.isNaN(anchor.getTime())) return NaN;
  const floor = nowMs + minLeadDays * DAY_MS;
  const rolled = new Date(anchor.getTime());
  // Bounded: even a decades-old anchor converges in a few dozen
  // steps; the cap only guards a pathological clock.
  for (let i = 0; i < 200 && rolled.getTime() < floor; i++) {
    rolled.setUTCFullYear(rolled.getUTCFullYear() + 1);
  }
  return rolled.getTime();
}

/** The rolled instant as an ISO string (UTC), or the anchor
 *  unchanged when it cannot be parsed. */
export function rollingSampleIso(
  anchorIso: string,
  nowMs: number,
  minLeadDays: number = SAMPLE_MIN_LEAD_DAYS,
): string {
  const t = rollingSampleInstant(anchorIso, nowMs, minLeadDays);
  return Number.isNaN(t) ? anchorIso : new Date(t).toISOString();
}

/**
 * Roll a naive local date-time anchor ("2027-03-12T19:00:00", the
 * events.date shape) by whole years, preserving the naive string
 * shape and wall time. The lead check parses the anchor as-is;
 * a few hours of timezone slack never matter at a 45-day lead.
 */
export function rollingAnnualDate(
  anchorNaive: string,
  nowMs: number,
  minLeadDays: number = SAMPLE_MIN_LEAD_DAYS,
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}(?::\d{2})?)$/.exec(anchorNaive);
  if (!m) return anchorNaive;
  let year = Number(m[1]);
  const floor = nowMs + minLeadDays * DAY_MS;
  for (let i = 0; i < 200; i++) {
    const candidate = `${year}-${m[2]}-${m[3]}T${m[4]}`;
    if (Date.parse(candidate) >= floor) return candidate;
    year += 1;
  }
  return anchorNaive;
}
