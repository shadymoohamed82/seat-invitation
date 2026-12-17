/**
 * SEO / AEO / GEO leaf (agentic-c): the one place public-page
 * canonical, hreflang and structured data are built, so layout,
 * sitemap and page metadata can never drift apart.
 *
 * Truth rules (no invented anything):
 * - Language lives in a cookie on ONE url per page, so hreflang
 *   alternates are only honest because middleware honours an
 *   explicit ?lang=en|ar for that request (see middleware.ts).
 *   en is the bare canonical url, ar is ?lang=ar, x-default is en.
 * - Structured data names only what the landing already says:
 *   brand, tagline description, both languages, the seal image.
 *   No offers/price (pricing undecided), no rating/review (none
 *   exist), no sameAs (no public profiles), no address/contact.
 *   Without a real rating the app is simply not eligible for a
 *   software rich result — that is stated, not faked around.
 */
import type { Metadata } from "next";
import type { Dict, Lang } from "@/lib/i18n-core";
import { siteBase } from "./site-url";

/**
 * The public, indexable face — sitemap and robots share this.
 * Agentic3-c adds the solution pages: one per persona world
 * (weddings / companies / conferences / venues) plus their
 * quiet index, so search and AI answers land in the right
 * world. Paths are spelled here (not imported from
 * solutions.ts) so this leaf stays dependency-light; a test
 * pins the two lists equal.
 */
export const SOLUTION_PATHS = [
  "/solutions",
  "/solutions/weddings",
  "/solutions/companies",
  "/solutions/conferences",
  "/solutions/venues",
] as const;

/**
 * Egyptian local occasion pages (agentic5-c): engagement, katb
 * kitab and henna under /solutions/egypt — the nights an Egyptian
 * couple actually searches for, each its own world. Spelled here
 * like SOLUTION_PATHS; a test pins this list to
 * local-solutions.ts. No city paths, ever: no office exists in
 * any city to claim (see local-solutions.ts).
 */
export const LOCAL_SOLUTION_PATHS = [
  "/solutions/egypt",
  "/solutions/egypt/engagement",
  "/solutions/egypt/katb-kitab",
  "/solutions/egypt/henna",
] as const;

export const PUBLIC_PATHS = [
  "/", "/help", "/privacy", "/templates", "/docs",
  ...SOLUTION_PATHS, ...LOCAL_SOLUTION_PATHS,
] as const;

/** Private surfaces: never indexed, for every crawler group. */
export const PRIVATE_PATHS = [
  "/api/", "/invite/", "/door", "/checkin", "/events/",
  "/home", "/operator", "/team", "/halls",
] as const;

export function langUrl(path: string, lang: Lang): string {
  const base = `${siteBase()}${path === "/" ? "/" : path}`;
  return lang === "ar" ? `${base}?lang=ar` : base;
}

/** Canonical (self, in the served language) + reciprocal hreflang. */
export function alternatesFor(path: string, lang: Lang): Metadata["alternates"] {
  return {
    canonical: langUrl(path, lang),
    languages: {
      en: langUrl(path, "en"),
      ar: langUrl(path, "ar"),
      "x-default": langUrl(path, "en"),
    },
  };
}

export function ogLocale(lang: Lang): { locale: string; alternateLocale: string[] } {
  return lang === "ar"
    ? { locale: "ar_EG", alternateLocale: ["en_US"] }
    : { locale: "en_US", alternateLocale: ["ar_EG"] };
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
