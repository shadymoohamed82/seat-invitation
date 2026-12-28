/**
 * Days-to-go — the ONE calendar-day count shared by the dashboard
 * headline and the assistant panel (day-count micro-step,
 * 2026-12-12: dashboard said "90 days", panel said "91 days to go").
 *
 * Semantics (dashboard semantics, made runtime-proof):
 * - Calendar days, never elapsed 24h periods: an event later today
 *   is 0, an event tomorrow morning is 1, however many hours remain.
 *   The old panel code used Math.ceil on elapsed milliseconds, so
 *   any partial day rounded up and it read one higher than the
 *   dashboard for most of the day.
 * - "Today" is today at the VENUE (Africa/Cairo — the same zone
 *   src/lib/calendar.ts uses for event wall times), never the
 *   runtime's local zone. The dashboard runs in the host's browser
 *   and the panel route runs on a UTC server; counting in each
 *   runtime's own zone would still disagree around midnight Cairo
 *   time (01:38 EET is still yesterday in UTC — the live repro).
 * - Event dates are host-entered wall time with no offset
 *   ("2027-03-12T19:00:00" = 7pm at the venue), so a no-offset
 *   string's calendar date is read exactly as written. A string
 *   carrying an offset/Z names an instant; its calendar date is
 *   that instant's date at the venue.
 * - NaN-safe: an unparseable event date or `now` returns null,
 *   never NaN — callers render no count rather than a wrong one.
 *
 * Two exports, one core: `calendarDaysUntil` is signed (the
 * dashboard headline needs "already past" to stay silent), and
 * `daysToGo` is the same count clamped at 0 (the panel never
 * shows a negative "days to go"). There is exactly one day-count
 * definition in the tree; both surfaces call it.
 */

/** The venue timezone every event wall time is read in. */
export const EVENT_TIME_ZONE = "Africa/Cairo";

const MS_PER_DAY = 86_400_000;

/** "YYYY-MM-DD" at the venue for an instant, or null if invalid. */
function venueDateKey(instantMs: number): string | null {
  if (!Number.isFinite(instantMs)) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: EVENT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instantMs));
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const key = `${get("year")}-${get("month")}-${get("day")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

/** UTC midnight ms for a "YYYY-MM-DD" key; null if not a real date. */
function dateKeyMs(key: string): number | null {
  const [y, m, d] = key.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  const real =
    back.getUTCFullYear() === y &&
    back.getUTCMonth() === m - 1 &&
    back.getUTCDate() === d;
  return real ? ms : null;
}

/**
 * The event's calendar date as a "YYYY-MM-DD" key. A no-offset
 * wall-time string is read as written; anything else must parse
 * as an instant and is read at the venue. Null when unparseable.
 */
function eventDateKey(eventDate: string): string | null {
  const text = eventDate.trim();
  const wall = text.match(
    /^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/,
  );
  if (wall) return dateKeyMs(wall[1]) === null ? null : wall[1];
  return venueDateKey(new Date(text).getTime());
}

/**
 * Signed calendar days from today (at the venue) to the event's
 * calendar date: 0 = today, 1 = tomorrow, negative = already past.
 * Null when the event date or `now` is unparseable.
 */
export function calendarDaysUntil(
  eventDate: string,
  now: number | Date = Date.now(),
): number | null {
  const eventKey = eventDateKey(eventDate);
  const todayKey = venueDateKey(now instanceof Date ? now.getTime() : now);
  if (eventKey === null || todayKey === null) return null;
  const eventMs = dateKeyMs(eventKey);
  const todayMs = dateKeyMs(todayKey);
  if (eventMs === null || todayMs === null) return null;
  return Math.round((eventMs - todayMs) / MS_PER_DAY);
}

/**
 * Days to go for display: the calendar-day count clamped at 0, so
 * today and any past date read 0. Null when unparseable.
 */
export function daysToGo(
  eventDate: string,
  now: number | Date = Date.now(),
): number | null {
  const days = calendarDaysUntil(eventDate, now);
  return days === null ? null : Math.max(0, days);
}

/**
 * Convert a wall-time ISO string (no offset) in `timeZone` to the UTC
 * instant it names. Pure Intl, no dependency: format the guess in the
 * zone, measure how far the zone's reading is from the wall time, and
 * shift by that offset (two passes converge even across DST changes).
 * Moved here from lib/calendar.ts (Recovery Phase 2 A) so the
 * numbers-deadline leaf can read venue wall times without importing
 * the calendar module; calendar re-exports it unchanged.
 */
export function wallTimeToUtcIso(isoLocal: string, timeZone: string): string {
  const m = isoLocal.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/,
  );
  if (!m) return new Date(isoLocal).toISOString();
  const [, y, mo, d, h, mi, s] = m;
  const wallMs = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s ?? "0"),
  );
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = (date: Date) => {
    const p = Object.fromEntries(
      fmt.formatToParts(date).map((x) => [x.type, x.value]),
    ) as Record<string, string>;
    return Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second),
    );
  };
  let guess = new Date(wallMs - (parts(new Date(wallMs)) - wallMs));
  guess = new Date(wallMs - (parts(guess) - guess.getTime()));
  return guess.toISOString();
}

/**
 * The instant a stored date-time value names, in ms — one reading
 * for every comparison: a value carrying an offset/Z is that
 * instant; a no-offset value is venue wall time (Africa/Cairo),
 * exactly as the host entered it. Null when unparseable. Comparing
 * raw `new Date(...)` values instead mixes the two kinds and reads
 * a wall time in the runtime's zone (UTC on the server).
 */
export function venueInstantMs(value: string): number | null {
  const text = value.trim();
  const wall = /^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(text);
  const ms = wall
    ? new Date(wallTimeToUtcIso(text, EVENT_TIME_ZONE)).getTime()
    : new Date(text).getTime();
  return Number.isNaN(ms) ? null : ms;
}
