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

/** The public, indexable face — sitemap and robots share this. */
export const PUBLIC_PATHS = ["/", "/help", "/privacy", "/templates", "/docs"] as const;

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
