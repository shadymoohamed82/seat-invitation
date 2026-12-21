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
 * single "/[other]" bucket. Query string and hash are dropped,
 * with one growth-measurement exception (agentic4-c): on growth
 * entry routes only, UTM parameters survive as fixed-vocabulary
 * buckets built by growth-funnel (source/medium alias buckets, a
 * coarse campaign theme, never a raw value; utm_term/content
 * dropped unread) and a persona door word survives on the two
 * routes that read it. Guest/door/organizer/operator routes
 * carry no query at all. No input segment survives verbatim
 * unless it is a known static route word in its exact position
 * — so encoded prefixes (/%69nvite/<token>), case tricks, matrix
 * parameters (/door;pin=…), extra segments and unknown routes
 * all collapse to "/[other]" instead of carrying a credential
 * along. Reports aggregate per route template. Unparseable or
 * non-http(s) input returns null — the caller drops the event
 * (fail closed, never send the raw value).
 *
 * Adding a page route? Add its template here too — the drift-guard
 * test in tests/analytics-url.test.ts enumerates src/app page
 * routes and fails until the template exists.
 */

import {
  growthAttributionAllowed,
  normalizeGrowthRoute,
  growthAttributionQuery,
  growthPersonaQuery,
  sanitizeGrowthAttribution,
} from "./growth-funnel";

/** Route templates: static words match exactly; "[…]" matches one segment. */
const ROUTE_TEMPLATES: readonly (readonly string[])[] = [
  [],
  ["checkin"],
  ["door"],
  ["home"],
  ["home", "profile"],
  ["templates"], // Wave 3 Slice 4 persona gallery
  ["studio"], // S2 Studio live preview (static, no credential segment)
  ["templates", "sample", "[key]"], // close slice 2 live sample (public starter key only)
  ["docs"], // OpenAPI public API reference
  ["help"], // check2 trust surfaces (static, no credential segment)
  ["privacy"], // check2 trust surfaces (static, no credential segment)
  ["pricing"], // commercial 2026-12-21 public test bands (static)
  ["events"], // check10 bare route → /home (static, no credential segment)
  ["halls"], // check10 bare route → /home (static, no credential segment)
  ["invite"], // check10 bare route → /invite/recover (static, no token)
  ["events", "[id]", "report"], // Wave 3 Slice 4 counts report
  ["events", "new"],
  ["halls", "new"], // Wave 3 Slice 3 standalone hall builder
  ["events", "[id]"],
  ["events", "[id]", "duplicate"],
  ["events", "[id]", "guest-view"],
  ["events", "[id]", "guests"],
  ["events", "[id]", "settings"],
  ["events", "[id]", "open"], // slice 6 activation funnel (merge)
  ["operator"], // slice 4 operator surface (merge)
  ["team"], // premium slice 3 team workspaces (merge; flag off)
  ["invite", "recover"], // R2-4 lost-link recovery (static wins over [token])
  ["invite", "[token]"],
  ["invite", "general", "[eventId]"],
  ["agent"], // leap agent surface (static, organizer)
  ["agent", "approvals"], // agentic3 approval surface (static, flag off)
  ["automation"], // S5 organizer reminders surface (static, account)
  ["prepared"], // S6 Prepared-for-you room (static, organizer)
  ["settings", "integrations"], // S6 developer corner (static, organizer)
  ["solutions"], // agentic3 solution pages (public, static)
  ["solutions", "egypt"], // agentic5 Egyptian occasions index (public, static; before [slug])
  ["solutions", "[slug]"], // agentic3 per-world solution (public slug redacted)
  ["solutions", "egypt", "[occasion]"], // agentic5 occasion (public slug redacted)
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
  const template = matchTemplate(segments) ?? prefixedTemplate(segments)
    ?? "/[other]";
  const query = growthQuery(template, url.searchParams);
  return `${url.origin}${template}${query ? `?${query}` : ""}`;
}

/** Language-prefixed public route (/ar, /en/templates, ...):
 *  the prefix is kept so Arabic and English entry traffic read
 *  apart, but only when the remainder is a public template.
 *  A prefixed app/guest/door path is not a real route and
 *  collapses to "/[other]" like any unknown path. */
function prefixedTemplate(segments: string[]): string | null {
  const [lang, ...rest] = segments;
  if (lang !== "ar" && lang !== "en") return null;
  const inner = matchTemplate(rest);
  if (!inner || normalizeGrowthRoute(`/${lang}${inner === "/" ? "" : inner}`) !== inner) {
    return null;
  }
  return inner === "/" ? `/${lang}` : `/${lang}${inner}`;
}

/** Bucketed growth query for entry routes; "" everywhere else.
 *  Built only from growth-funnel's fixed vocabularies, so no raw
 *  query value can reach the reported URL through this path. */
function growthQuery(template: string, params: URLSearchParams): string {
  const parts: string[] = [];
  const persona = growthPersonaQuery(template, params.get("persona"));
  if (persona) parts.push(persona);
  if (growthAttributionAllowed(template)) {
    const attribution = growthAttributionQuery(
      sanitizeGrowthAttribution(params),
    );
    if (attribution) parts.push(attribution);
  }
  return parts.join("&");
}
