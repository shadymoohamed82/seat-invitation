import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { siteBase } from "@/lib/shared/site-url";
import {
  alternatesFor,
  publicShareMetadata,
  serializeJsonLd,
  solutionStructuredData,
  withSeasonalMeta,
} from "@/lib/shared/seo";
import {
  SOLUTIONS,
  SOLUTIONS_CHROME,
  SOLUTION_SLUGS,
  isSolutionSlug,
} from "@/lib/shared/solutions";
import SolutionView from "../SolutionView";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

export function generateStaticParams() {
  return SOLUTION_SLUGS.map((slug) => ({ slug }));
}

/**
 * One solution world per slug (agentic3-c): self-canonical in
 * the served language, reciprocal EN/AR hreflang, and the
 * page's own title/description — the same strings the visible
 * page and its JSON-LD carry, so head, body and schema agree.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!isSolutionSlug(slug)) return {};
  const solution = SOLUTIONS[slug];
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = solution.copy[lang];
  const title = `${copy.metaTitle} — ${dict.brand}`;
  // In season, the two worlds the Christmas Edition serves
  // (winter weddings, end-of-year company dinners) say so in
  // the snippet; conferences/venues stay season-neutral.
  const description =
    slug === "weddings" || slug === "companies"
      ? withSeasonalMeta(copy.metaDescription, lang)
      : copy.metaDescription;
  return {
    metadataBase: new URL(siteBase()),
    title,
    description,
    alternates: alternatesFor(solution.path, lang),
    ...publicShareMetadata(lang, dict.brand, title, description),
  };
}

export default async function SolutionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!isSolutionSlug(slug)) notFound();
  const solution = SOLUTIONS[slug];
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const data = solutionStructuredData(solution.path, lang, solution.copy[lang], {
    home: SOLUTIONS_CHROME[lang].home,
    solutions: SOLUTIONS_CHROME[lang].solutions,
  });
  return (
    <>
      {/* Truthful per-world structured data (agentic3-c):
          WebPage + Service + FAQPage + BreadcrumbList from the
          visible copy only — see src/lib/shared/seo.ts. */}
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(data),
        }}
      />
      <SolutionView solution={solution} dict={dict} lang={lang} />
    </>
  );
}
