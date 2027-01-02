/**
 * Transform6 — the URL owns the language on the public face.
 *
 * One source for which paths are public, how they prefix, and how
 * an unprefixed arrival negotiates. App, guest and door surfaces
 * are reserved: they keep cookie language and their exact URLs,
 * so links already in WhatsApp chats never pass negotiation.
 * Default is Arabic (Egypt + Gulf first market, Shady 2026-12-21).
 */
import type { Lang } from "@/lib/i18n-core";
import { SAMPLE_KEYS } from "./template-sample";

export const SOLUTION_PATHS = [
  "/solutions",
  "/solutions/weddings",
  "/solutions/companies",
  "/solutions/conferences",
  "/solutions/venues",
] as const;

export const LOCAL_SOLUTION_PATHS = [
  "/solutions/egypt",
  "/solutions/egypt/engagement",
  "/solutions/egypt/katb-kitab",
  "/solutions/egypt/henna",
] as const;

/**
 * Template samples are public buying surfaces (Coherence36): they
 * were missing here, so /en/templates/sample/wedding 404'd and
 * every sample link passed through unlocalized — a shared sample
 * opened in the recipient's cookie language, never the sender's.
 * Derived from SAMPLE_KEYS so a new sample is public by birth.
 */
export const TEMPLATE_SAMPLE_PATHS = SAMPLE_KEYS.map(
  (key) => `/templates/sample/${key}` as const,
);

export const PUBLIC_PATHS = [
  "/", "/help", "/privacy", "/pricing", "/templates", "/docs",
  ...SOLUTION_PATHS, ...LOCAL_SOLUTION_PATHS, ...TEMPLATE_SAMPLE_PATHS,
] as const;

const PUBLIC_SET = new Set<string>(PUBLIC_PATHS);

export function isPublicPath(path: string): boolean {
  return PUBLIC_SET.has(path);
}

export function prefixedPublicPath(path: string, lang: Lang): string | null {
  if (!isPublicPath(path)) return null;
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

// Organizer event links carry language; guest/door URLs untouched.
const APP_ENTRY = /^\/(studio|home|events\/(new|[^/]+))(\/|$)/;

/**
 * Internal links carry the language explicitly: public targets
 * (template samples included) get the prefix, app entry gets
 * ?lang= (honoured request-only by middleware). Guest/door URLs
 * pass through untouched.
 * This exists because the site sends Referrer-Policy: no-referrer
 * (credentials travel in URLs), so language can never be inferred
 * from where a click came from — the link itself must say it.
 */
export function localizedHref(href: string, lang: Lang): string {
  const [pathAndQuery, hash] = href.split("#", 2);
  const [path, query] = pathAndQuery.split("?", 2);
  const suffix = hash ? `#${hash}` : "";
  const prefixed = prefixedPublicPath(path, lang);
  if (prefixed) return `${prefixed}${query ? `?${query}` : ""}${suffix}`;
  if (APP_ENTRY.test(path)) {
    const params = new URLSearchParams(query ?? "");
    params.set("lang", lang);
    return `${path}?${params.toString()}${suffix}`;
  }
  return href;
}

export function parsePrefixedPublicPath(
  pathname: string,
): { lang: Lang; path: string } | null {
  const match = /^\/(en|ar)(\/.*)?$/.exec(pathname);
  if (!match) return null;
  const path = match[2] ?? "/";
  if (!isPublicPath(path)) return null;
  return { lang: match[1] as Lang, path };
}

/**
 * Efficiency37: the public face teaches /en/… and /ar/…, so a
 * shared/typed/guessed /en/studio (or /ar/home, /en/events/new)
 * must not dead-end in a 404. These three app entries — exactly
 * the ones localizedHref already sends ?lang= to — are recognised
 * prefixed so middleware can 307 them to their real URL carrying
 * the language. Guest/door/event URLs stay unrecognised: their
 * exact URLs are credentials' neighbours and never negotiate.
 */
const APP_ENTRY_PATHS = new Set(["/studio", "/home", "/events/new"]);

export function parsePrefixedAppEntry(
  pathname: string,
): { lang: Lang; path: string } | null {
  const match = /^\/(en|ar)(\/.*)?$/.exec(pathname);
  if (!match) return null;
  const path = (match[2] ?? "/").replace(/\/$/, "") || "/";
  if (!APP_ENTRY_PATHS.has(path)) return null;
  return { lang: match[1] as Lang, path };
}

function acceptLanguageLang(header: string | null | undefined): Lang | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params
        .map((p) => /^q=([0-9.]+)$/.exec(p.trim())?.[1])
        .find(Boolean);
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .filter((entry) => entry.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of ranked) {
    if (tag === "ar" || tag.startsWith("ar-")) return "ar";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }
  return null;
}

export function negotiatePublicLang(input: {
  cookie?: string | null;
  acceptLanguage?: string | null;
}): Lang {
  if (input.cookie === "en" || input.cookie === "ar") return input.cookie;
  return acceptLanguageLang(input.acceptLanguage) ?? "ar";
}

