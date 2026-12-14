/**
 * Legacy host-link parser (design3 slice 6 — account-based entry).
 *
 * The host secret link is legacy/recovery only now: the organizer's
 * account is the entry, and an old link's one remaining job is to
 * PROVE ownership once so the event can be claimed into the account
 * (POST /api/events/[id]/claim, secret in the body — never a URL).
 * This pure leaf turns a pasted link into {eventId, secret} locally
 * in the browser; the secret is never navigated to, logged, or put
 * back into an address bar.
 *
 * Strict shape: exactly /events/<id> with a non-empty ?host= secret.
 * Guest invite links, door links, secret-less event links and junk
 * all return null — a forwarded guest link must never read as host
 * proof. The server still verifies the secret (this is parsing,
 * not authorization).
 */
export interface ParsedHostLink {
  eventId: string;
  secret: string;
}

const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

export function parseHostLink(raw: string): ParsedHostLink | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > 2048) return null;
  let url: URL;
  try {
    // Relative pastes resolve against a placeholder origin; only the
    // path + query are read, the origin is never trusted or used.
    url = new URL(text, "https://host-link.invalid");
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const match = /^\/events\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return null;
  let eventId: string;
  try {
    eventId = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  if (!EVENT_ID.test(eventId)) return null;
  const secret = url.searchParams.get("host");
  if (!secret || secret.length > 512) return null;
  return { eventId, secret };
}
