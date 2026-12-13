/**
 * The one door route (atlas W3-01): /door?event=<id> is THE door.
 * /checkin survives only as a legacy redirect so printed QR codes
 * and old bookmarks keep working — it is not a second runtime.
 * Pure leaf: no imports, safe for server page, client picker, tests.
 */

/** Legacy /checkin → canonical /door, preserving every param that
 * arrived (event scope first, then any door-state params). Empty
 * values drop; repeated params keep the first, like Next searchParams
 * consumers read them. Values are encoded — a crafted param cannot
 * inject a second param. */
export function doorRedirectTarget(
  params: Record<string, string | string[] | undefined>,
): string {
  const qs = new URLSearchParams();
  const entries = Object.entries(params).sort(([a], [b]) =>
    a === "event" ? -1 : b === "event" ? 1 : 0,
  );
  for (const [key, value] of entries) {
    const single = Array.isArray(value) ? value[0] : value;
    if (single) qs.set(key, single);
  }
  const query = qs.toString();
  return query ? `/door?${query}` : "/door";
}

const EVENT_ID_SHAPE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/;

/** Bare-door entry: the door team pastes the link the host sent
 * (canonical /door, legacy /checkin, full URL or path) or the bare
 * event id from that link. Returns the event id, or null for junk —
 * the bare door never guesses which night it is. */
export function parseDoorLinkInput(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (EVENT_ID_SHAPE.test(input)) return input;
  const match = input.match(/[?&]event=([^&#\s]+)/);
  if (!match) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return EVENT_ID_SHAPE.test(id) ? id : null;
}
