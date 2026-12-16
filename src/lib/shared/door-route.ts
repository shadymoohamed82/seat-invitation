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
  return parseDoorLinkInputTarget(raw)?.eventId ?? null;
}

/** Ready-A stranger rehearsal: the host's door link carries the
 * door credential in its fragment (#door=…). The picker used to
 * keep only the event id and navigate bare, so pasting the exact
 * link the host sent landed the door team on the locked gate —
 * the one action the bare door asks for destroyed the credential.
 * The target keeps the fragment so the door page can capture it
 * exactly as if the link had been opened directly. A bare id or
 * a link without a fragment still parses, credential null: the
 * door then says honestly that it needs its door link. */
export function parseDoorLinkInputTarget(
  raw: string,
): { eventId: string; credential: string | null; href: string } | null {
  const input = raw.trim();
  if (!input) return null;
  let eventId: string | null = null;
  if (EVENT_ID_SHAPE.test(input)) {
    eventId = input;
  } else {
    const match = input.match(/[?&]event=([^&#\s]+)/);
    if (!match) return null;
    try {
      eventId = decodeURIComponent(match[1]);
    } catch {
      return null;
    }
    if (!EVENT_ID_SHAPE.test(eventId)) return null;
  }
  const credential = input.match(/#door=([A-Za-z0-9_-]+)/)?.[1] ?? null;
  const href =
    `/door?event=${encodeURIComponent(eventId)}` +
    (credential ? `#door=${credential}` : "");
  return { eventId, credential, href };
}
