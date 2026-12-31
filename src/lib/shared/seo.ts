/**
 * SEO / AEO / GEO leaf (agentic-c): the one place public-page
 * canonical, hreflang and structured data are built, so layout,
 * sitemap and page metadata can never drift apart.
 *
 * Truth rules (no invented anything):
 * - Transform6: the URL owns the language on the public face —
 *   /en/… and /ar/… are the canonicals, x-default is Arabic
 *   (Egypt + Gulf first market). Unprefixed arrivals negotiate
 *   once in middleware; app/guest/door keep cookie language.
 * - Structured data names only what the landing already says:
 *   brand, tagline description, both languages, the seal image.
 *   No offers/price in structured data (founding amounts are not a
 *   final price), no rating/review (none
 *   exist), no sameAs (no public profiles), no address/contact.
 *   Without a real rating the app is simply not eligible for a
 *   software rich result — that is stated, not faked around.
 */
import type { Metadata } from "next";
import type { Dict, Lang } from "@/lib/i18n-core";
import { siteBase } from "./site-url";
import { FOUNDING_AMOUNTS } from "./pricing";
import { REFUND_CREDIT_MONTHS, REFUND_UNSENT_WINDOW_DAYS } from "./refund-policy";
import { winterEditionInSeason } from "./edition-season";
import {
  LOCAL_SOLUTION_PATHS,
  PUBLIC_PATHS,
  SOLUTION_PATHS,
  isPublicPath,
  prefixedPublicPath,
} from "./public-lang";

export { LOCAL_SOLUTION_PATHS, PUBLIC_PATHS, SOLUTION_PATHS };

/** Private surfaces: never indexed, for every crawler group. */
export const PRIVATE_PATHS = [
  "/api/", "/invite/", "/door", "/checkin", "/events/",
  "/home", "/operator", "/team", "/halls",
  // Organizer agent approvals (seo-discovery audit): a signed-in
  // organizer surface that was crawlable by default simply
  // because no rule named it. Robots only blocks what it lists.
  "/agent", "/automation", "/prepared", "/settings/",
] as const;

/**
 * Public but deliberately not indexed (seo-discovery decision).
 * Template samples (/templates/sample/<key>) are shop windows
 * for humans following a link from the gallery, but they are
 * not index-ready: one shared title for every key, no
 * description, no canonical/hreflang, cookie-language rendering
 * and a ?design= variant — indexing them as-is would publish
 * duplicate, language-ambiguous entries competing with the
 * solution pages that are the designed landing surfaces. They
 * stay out of the sitemap and llms.txt (INDEXED_PUBLIC_PATHS)
 * and are disallowed here until their page gains unique
 * metadata + canonical/hreflang; flipping them indexable is
 * then one move into INDEXED_PUBLIC_PATHS.
 */
export const NON_INDEXED_PATHS = [
  "/templates/sample/",
  // Coherence36: samples gained language-prefixed URLs; the
  // non-indexed decision travels with them.
  "/en/templates/sample/",
  "/ar/templates/sample/",
] as const;

/**
 * Public paths that belong in sitemap/llms.txt: PUBLIC_PATHS
 * minus the deliberately non-indexed template samples above.
 * PUBLIC_PATHS itself now includes samples so their prefixed
 * URLs resolve and links carry language (Coherence36).
 */
export const INDEXED_PUBLIC_PATHS = PUBLIC_PATHS.filter(
  (path) => !path.startsWith("/templates/sample/"),
);

/** Every disallow a crawler group must repeat (RFC 9309). */
export const DISALLOW_PATHS = [
  ...PRIVATE_PATHS, ...NON_INDEXED_PATHS,
] as const;

/**
 * AI crawler policy (seo-discovery, 2026-12-17; Shady delegated
 * the decision, reversible in one edit here). Two deliberate
 * halves, every token verified against its operator's own
 * documentation — no invented bot names:
 *
 * SEARCH / ANSWER bots are allowed the public face, so answers
 * in ChatGPT, Claude, Perplexity, Meta AI, Siri/Spotlight and
 * classic search can find and cite the real pages. The
 * user-triggered fetchers (ChatGPT-User, Claude-User,
 * Perplexity-User, Meta-ExternalFetcher) are named too: some
 * operators say robots rules may not apply to a fetch a person
 * asked for, but naming them states our intent and costs
 * nothing. FacebookExternalHit is deliberately NOT named: link
 * previews keep working under "*" exactly as today.
 *
 * TRAINING crawlers are disallowed everything: our copy, photos
 * and guest-facing words are the product's shop window, not
 * free training stock, and refusing training does not remove
 * us from any answer engine above — each operator documents
 * the two controls as independent. Google-Extended and
 * Applebot-Extended are control tokens, not crawlers: they
 * govern training use of what Googlebot/Applebot already
 * crawl, and disallowing them does not affect Search,
 * AI Overviews, Siri or Spotlight.
 */
export const SEARCH_CRAWLERS = [
  "Googlebot", "Bingbot", "Applebot",
  "OAI-SearchBot", "ChatGPT-User",
  "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User",
  "Meta-WebIndexer", "Meta-ExternalFetcher",
] as const;

export const TRAINING_CRAWLERS = [
  "GPTBot", "ClaudeBot", "Google-Extended",
  "Applebot-Extended", "CCBot", "Meta-ExternalAgent",
] as const;

export function langUrl(path: string, lang: Lang): string {
  if (isPublicPath(path)) return `${siteBase()}${prefixedPublicPath(path, lang)}`;
  const base = `${siteBase()}${path}`;
  return lang === "ar" ? `${base}?lang=ar` : base;
}

/** Canonical (self, in the served language) + reciprocal hreflang. */
export function alternatesFor(path: string, lang: Lang): Metadata["alternates"] {
  return {
    canonical: langUrl(path, lang),
    languages: {
      en: langUrl(path, "en"),
      ar: langUrl(path, "ar"),
      "x-default": langUrl(path, "ar"),
    },
  };
}

/**
 * The ONE way structured data enters a <script type="application/
 * ld+json"> block (Transform5 security review). JSON.stringify alone
 * does not stop `</script>` inside a string from closing the block
 * and injecting markup — the root layout relied on it while the
 * solutions pages each hand-rolled a `<` escape. Escape `<`, `>`,
 * `&` and the JS line separators as \uXXXX: still valid JSON
 * (JSON.parse round-trips), never a script breakout, whatever copy
 * — dict today, host-typed tomorrow — reaches the graph.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function ogLocale(lang: Lang): { locale: string; alternateLocale: string[] } {
  return lang === "ar"
    ? { locale: "ar_EG", alternateLocale: ["en_US"] }
    : { locale: "en_US", alternateLocale: ["ar_EG"] };
}

/**
 * One complete share card for public pages (market-prep
 * 2026-12-22): a page-level openGraph object replaces the root
 * layout's in Next metadata merging, so a bare
 * {type, siteName, locale} silently dropped title, description
 * and the seal image from WhatsApp/chat previews — the exact
 * first impression a stranger forwards. Every public page
 * spreads this instead of hand-rolling a partial card.
 */
export function publicShareMetadata(
  lang: Lang, brand: string, title: string, description: string,
  // Design44 lane B: invitation cards pass their occasion's own
  // image (ogCardForOccasion); public pages keep the brand seal.
  image: string = "/og-seal.png",
): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      type: "website", siteName: brand, ...ogLocale(lang), title, description,
      images: [{ url: image, alt: brand, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image", title, description, images: [image],
    },
  };
}

/**
 * WebSite + Organization + WebApplication graph for the root
 * layout. `dict` is the served language; the other brand name is
 * the alternateName, so both names a searcher may type resolve
 * to the same entity. inLanguage lists both real UI languages.
 */
export function structuredData(lang: Lang, dict: Dict, otherBrand: string) {
  const base = siteBase();
  const id = (name: string) => `${base}/#${name}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": id("website"),
        url: `${base}/`,
        name: dict.brand,
        alternateName: otherBrand,
        description: dict.metaDescription,
        inLanguage: ["en", "ar"],
        publisher: { "@id": id("organization") },
      },
      {
        "@type": "Organization",
        "@id": id("organization"),
        url: `${base}/`,
        name: dict.brand,
        alternateName: otherBrand,
        description: dict.metaDescription,
        logo: `${base}/og-seal.png`,
      },
      {
        "@type": "WebApplication",
        "@id": id("app"),
        url: `${base}/`,
        name: dict.brand,
        alternateName: otherBrand,
        description: dict.metaDescription,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: ["en", "ar"],
        image: `${base}/og-seal.png`,
        publisher: { "@id": id("organization") },
      },
    ],
  };
}

/** Visible copy a solution page renders — the schema mirrors it. */
export interface SolutionSchemaCopy {
  title: string;
  metaDescription: string;
  eyebrow: string;
  faq: { q: string; a: string }[];
}

/**
 * Per-solution structured data (agentic3-c): WebPage + Service
 * + FAQPage + BreadcrumbList, built only from copy visible on
 * the page. Service names the persona world and the country
 * the page itself names (Egypt — who it serves, in both
 * languages); it carries no offers/price, no rating/review,
 * no address/contact, because none of those exist to claim.
 * FAQ answers are the rendered answers verbatim, so AEO/GEO
 * citation and the human page can never disagree. Provider
 * and website reference the root graph's @ids.
 */
export function solutionStructuredData(
  path: string,
  lang: Lang,
  copy: SolutionSchemaCopy,
  labels: { home: string; solutions: string },
  parent?: { name: string; path: string },
) {
  const base = siteBase();
  const url = langUrl(path, lang);
  const crumb = (position: number, name: string, item: string) => ({
    "@type": "ListItem", position, name, item,
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: copy.title,
        description: copy.metaDescription,
        inLanguage: lang,
        isPartOf: { "@id": `${base}/#website` },
        breadcrumb: { "@id": `${url}#breadcrumb` },
      },
      {
        "@type": "Service",
        "@id": `${url}#service`,
        name: copy.title,
        serviceType: copy.eyebrow,
        description: copy.metaDescription,
        url,
        inLanguage: ["en", "ar"],
        provider: { "@id": `${base}/#organization` },
        areaServed: {
          "@type": "Country",
          name: lang === "ar" ? "مصر" : "Egypt",
        },
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        inLanguage: lang,
        mainEntity: copy.faq.map(({ q, a }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          crumb(1, labels.home, langUrl("/", lang)),
          crumb(2, labels.solutions, langUrl("/solutions", lang)),
          ...(parent
            ? [crumb(3, parent.name, langUrl(parent.path, lang))]
            : []),
          crumb(parent ? 4 : 3, copy.eyebrow, url),
        ],
      },
    ],
  };
}

/**
 * Solutions index structured data: WebPage + BreadcrumbList +
 * an ItemList of the four worlds, in the served language.
 * Nothing beyond the links the index itself renders.
 */
export function solutionsIndexStructuredData(
  lang: Lang,
  copy: { title: string; metaDescription: string },
  labels: { home: string; solutions: string },
  items: { name: string; path: string }[],
  path: string = "/solutions",
) {
  const base = siteBase();
  const url = langUrl(path, lang);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: copy.title,
        description: copy.metaDescription,
        inLanguage: lang,
        isPartOf: { "@id": `${base}/#website` },
      },
      {
        "@type": "ItemList",
        "@id": `${url}#worlds`,
        itemListElement: items.map((item, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: item.name,
          url: langUrl(item.path, lang),
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: labels.home, item: langUrl("/", lang) },
          {
            "@type": "ListItem", position: 2, name: labels.solutions,
            item: langUrl("/solutions", lang),
          },
          ...(path === "/solutions"
            ? []
            : [{ "@type": "ListItem", position: 3, name: copy.title, item: url }]),
        ],
      },
    ],
  };
}

/**
 * Christmas-season metadata (marketing elegance): in season
 * (mid-Nov – mid-Jan, edition-season.ts) the public pages
 * whose nights the edition serves — the solutions index,
 * weddings, companies — say so in their description/OG, so a
 * shared link or search snippet carries the campaign without
 * renaming the platform or narrowing it to one occasion.
 * Out of season the description is byte-identical to before.
 * Truthful only: a seasonal design on the same invitation,
 * for the nights the landing band itself names; no price,
 * no scarcity, no deadline claim. Pages using this are
 * force-dynamic, so the season is judged per request, never
 * baked in at build time.
 */
const SEASONAL_META: Record<Lang, string> = {
  en: " In season, the Christmas Edition dresses the same invitation for Christmas parties, winter weddings and end-of-year dinners.",
  ar: " وفي الموسم، إصدار الكريسماس بيلبّس نفس الدعوة لحفلات الكريسماس وأفراح الشتاء وعشاء نهاية السنة.",
};

export function withSeasonalMeta(
  description: string,
  lang: Lang,
  now: Date = new Date(),
): string {
  return winterEditionInSeason(now)
    ? description + SEASONAL_META[lang]
    : description;
}

/**
 * llms.txt (seo-discovery): the proposed Markdown orientation
 * file for agents (llmstxt.org), generated from this leaf so
 * its links can never drift from PUBLIC_PATHS. Honest status:
 * no AI search engine documents reading it and Google Search
 * says it does not use it; coding agents and tools pointed at
 * it do. It costs one static route, states the entity once in
 * answer-first form, and grants/blocks nothing — robots.txt
 * stays the only access signal. Copy is English (the file's
 * convention) with the Arabic brand name and /ar/… links,
 * because the product itself is EN/AR. Pricing is stated as
 * founding amounts only (approved 2026-12-22),
 * no rating/review/client claims (none exist), no private URL.
 */
const egpOf = (id: string) =>
  (FOUNDING_AMOUNTS.find((a) => a.id === id)?.amountEgp ?? 0).toLocaleString("en-US");

const LLMS_NOTES: Record<string, string> = {
  "/": "What Seat Invitation is, the live sample, and the door into each kind of occasion.",
  "/templates": "Invitation templates by occasion; choosing one starts an event from that starter.",
  "/help": "Help for organizers and guests, in English and Arabic.",
  "/privacy": "Privacy policy: what guest and organizer data is kept and why.",
  "/pricing": `Pricing: free to build and preview; founding amounts in EGP — couples once per occasion (entry ${egpOf("entry")}, complete ${egpOf("complete")}), we set it up with you ${egpOf("done-for-you")} in total, organizers ${egpOf("organizer")} per event, venues ${egpOf("venue")} a month only after a free pilot. Confirmed before manual payment; nothing is locked today and no payment is taken yet. Refund terms: full before publish; full within ${REFUND_UNSENT_WINDOW_DAYS} days of paying if unsent to guests; after sending, free postponement on the same link/entitlement or ${REFUND_CREDIT_MONTHS}-month credit on cancellation; full on material platform failure.`,
  "/docs": "Public API reference for developers and agents. MCP is not publicly exposed.",
  "/solutions": "One page per kind of organizer: weddings, companies, conferences, venues.",
  "/solutions/weddings": "For couples: one invitation link for all guests, confirmation first; hall view, seating, meals and QR door check-in only if chosen.",
  "/solutions/companies": "For company dinners and staff occasions: invitations, seating and door check-in run by the organizer.",
  "/solutions/conferences": "For conference organizers: registration, seating and a door team that keeps up with arrivals.",
  "/solutions/venues": "For halls and venues: your hall remembered and reused for every client night.",
  "/solutions/egypt": "Egyptian occasions in their own shape: engagement, katb kitab and henna.",
  "/solutions/egypt/engagement": "Engagement night (shabka) invitations for Egyptian couples.",
  "/solutions/egypt/katb-kitab": "Katb kitab invitations, including separate men's and women's halls when the family wants them.",
  "/solutions/egypt/henna": "Henna night invitations for Egyptian couples and families.",
};

export function llmsTxt(): string {
  const link = (path: string, lang: Lang) =>
    `- [${path === "/" ? "Home" : path}](${langUrl(path, lang)}): ${LLMS_NOTES[path]}`;
  const section = (title: string, paths: readonly string[], lang: Lang) =>
    [`## ${title}`, "", ...paths.map((p) => link(p, lang)), ""].join("\n");
  const core = ["/", "/templates", "/pricing", "/help", "/privacy", "/docs"];
  return [
    "# Seat Invitation",
    "",
    "> Seat Invitation (دعوة المقعد) is an event management and",
    "> operations platform in English and Arabic, built first for",
    "> Egyptian occasions. An organizer creates an occasion, sends",
    "> one invitation link, and guests confirm from their phone —",
    "> no guest account, ever. Hall view, seat picking, meals and",
    "> QR door check-in are independent choices the organizer",
    "> turns on only if that night needs them; a wedding can be",
    "> confirmation-only with no hall and no QR.",
    "",
    "Who it serves: couples and families (wedding, engagement,",
    "katb kitab, henna, birthday), companies, conference",
    "organizers, and halls/venues. The organizer always sends",
    "the invitation themselves; nothing is ever sent",
    "automatically. Guests never see a price, a lock or a",
    "registration wall.",
    "",
    "Organizer assistant: a signed-in organizer can ask the",
    "assistant to examine their occasion; it proposes each",
    "change plainly and nothing applies until the organizer",
    "approves the exact change. It never sends anything.",
    "That surface is private and needs sign-in: do not index",
    "or cite it, and do not describe it as a public chatbot.",
    "",
    "Seasonal edition: each winter, from mid-November to",
    "mid-January, a Christmas Edition (Winter Arch) dresses",
    "the same invitation for Christmas parties, winter",
    "weddings and end-of-year dinners. It is a seasonal",
    "design choice on the same platform, not a separate",
    "product; every occasion above is served all year.",
    "",
    "Truthful limits: the EGP amounts on /pricing are founding",
    "test amounts, not final-forever prices — confirmed",
    "before manual payment (InstaPay or Vodafone Cash first;",
    "no card checkout is offered today, and nothing is locked today — no payment wall is live yet). There are no public",
    "ratings, reviews or named clients to cite. Private event,",
    "guest, door and organizer pages are not public content:",
    "do not index or cite them. Developers and agents: the",
    "public API reference is /docs; MCP is not publicly exposed.",
    "",
    section("Start here", core, "en"),
    section("By kind of occasion", SOLUTION_PATHS, "en"),
    section("Egyptian occasions", LOCAL_SOLUTION_PATHS, "en"),
    section("Arabic versions (same pages, /ar/…)", INDEXED_PUBLIC_PATHS, "ar"),
  ].join("\n");
}
