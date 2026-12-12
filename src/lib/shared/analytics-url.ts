/**
 * Analytics URL hygiene — the one place that decides what page URL
 * may leave the browser for Vercel Web Analytics.
 *
 * Page URLs here carry credentials: the guest token in the path
 * (/invite/<token>), the host secret in the query
 * (/events/<id>?host=<secret>), the door event id and PIN in the
 * query (/door?event=<id>). Analytics must hold none of them.
 *
 * The rule is total, not a denylist of parameter names: rebuild the
 * reported URL from origin + redacted pathname only. Query string
 * and hash are dropped entirely; dynamic path segments become
 * their route placeholders, so reports aggregate per route.
 * Unparseable input returns null — the caller drops the event
 * (fail closed, never send the raw value).
 */

/** Path prefixes whose next segment is a credential or an id. */
const REDACTED_SEGMENT_AFTER: Record<string, string> = {
  // /invite/<token> — but /invite/general/<eventId> keeps "general".
  invite: "[token]",
  // /events/<id>/... — but /events/new is a plain route.
  events: "[id]",
};

export function redactAnalyticsUrl(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const redacted = segments.map((segment, index) => {
    const previous = segments[index - 1];
    if (previous === "general" && segments[index - 2] === "invite") {
      return "[eventId]";
    }
    if (segment === "general" && previous === "invite") return segment;
    if (segment === "new" && previous === "events") return segment;
    const placeholder = previous ? REDACTED_SEGMENT_AFTER[previous] : undefined;
    // Only the segment directly after the prefix is dynamic; deeper
    // segments are fixed route words (settings, guests, duplicate).
    return placeholder && index <= 2 ? placeholder : segment;
  });
  return `${url.origin}/${redacted.join("/")}`;
}
