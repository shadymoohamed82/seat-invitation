/**
 * Analytics URL hygiene — the one place that decides what page URL
 * may leave the browser for Vercel Web Analytics.
 *
 * Page URLs here carry credentials: the guest token in the path
 * (/invite/<token>), the host secret in the query
 * (/events/<id>?host=<secret>), the door event id and PIN in the
 * query (/door?event=<id>). Analytics must hold none of them.
 *
 * The rule is an allowlist, not a denylist (ATLAS W2-12): the
 * reported path is one of the app's route templates below, or the
 * single "/[other]" bucket. Query string and hash are dropped
 * entirely, and no input segment survives verbatim unless it is a
 * known static route word in its exact position — so encoded
 * prefixes (/%69nvite/<token>), case tricks, matrix parameters
 * (/door;pin=…), extra segments and unknown routes all collapse
 * to "/[other]" instead of carrying a credential along. Reports
 * aggregate per route template. Unparseable or non-http(s) input
 * returns null — the caller drops the event (fail closed, never
 * send the raw value).
 *
 * Adding a page route? Add its template here too — the drift-guard
 * test in tests/analytics-url.test.ts enumerates src/app page
 * routes and fails until the template exists.
 */

/** Route templates: static words match exactly; "[…]" matches one segment. */
const ROUTE_TEMPLATES: readonly (readonly string[])[] = [
  [],
  ["checkin"],
  ["door"],
  ["home"],
  ["home", "profile"],
  ["templates"], // Wave 3 Slice 4 persona gallery
  ["templates", "sample", "[key]"], // close slice 2 live sample (public starter key only)
  ["docs"], // OpenAPI public API reference
  ["help"], // check2 trust surfaces (static, no credential segment)
  ["privacy"], // check2 trust surfaces (static, no credential segment)
  ["events"], // check10 bare route → /home (static, no credential segment)
  ["halls"], // check10 bare route → /home (static, no credential segment)
  ["invite"], // check10 bare route → /invite/recover (static, no token)
  ["events", "[id]", "report"], // Wave 3 Slice 4 counts report
  ["events", "new"],
  ["halls", "new"], // Wave 3 Slice 3 standalone hall builder
  ["events", "[id]"],
  ["events", "[id]", "duplicate"],
  ["events", "[id]", "guests"],
  ["events", "[id]", "settings"],
  ["events", "[id]", "open"], // slice 6 activation funnel (merge)
  ["operator"], // slice 4 operator surface (merge)
  ["team"], // premium slice 3 team workspaces (merge; flag off)
  ["invite", "recover"], // R2-4 lost-link recovery (static wins over [token])
  ["invite", "[token]"],
  ["invite", "general", "[eventId]"],
  ["agent", "approvals"], // agentic3 approval surface (static, flag off)
  ["solutions"], // agentic3 solution pages (public, static)
  ["solutions", "[slug]"], // agentic3 per-world solution (public slug redacted)
];

function matchTemplate(segments: string[]): string | null {
  for (const template of ROUTE_TEMPLATES) {
    if (template.length !== segments.length) continue;
    const matches = template.every(
      (part, index) => part.startsWith("[") || part === segments[index],
    );
    if (matches) return `/${template.join("/")}`;
  }
  return null;
}

export function redactAnalyticsUrl(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const segments = url.pathname.split("/").filter(Boolean);
  return `${url.origin}${matchTemplate(segments) ?? "/[other]"}`;
}
