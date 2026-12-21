import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { siteBase } from "@/lib/shared/site-url";
import { alternatesFor, ogLocale, serializeJsonLd, solutionStructuredData } from "@/lib/shared/seo";
import { SOLUTIONS_CHROME } from "@/lib/shared/solutions";
import {
  EGYPT_OCCASIONS_PATH,
  LOCAL_SOLUTIONS,
  LOCAL_SOLUTION_SLUGS,
  isLocalSolutionSlug,
} from "@/lib/shared/local-solutions";
import SolutionView from "../../SolutionView";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

export function generateStaticParams() {
  return LOCAL_SOLUTION_SLUGS.map((occasion) => ({ occasion }));
}

/**
 * One Egyptian occasion per slug (agentic5-c): engagement, katb
 * kitab, henna — self-canonical in the served language,
 * reciprocal EN/AR hreflang, and the page's own title and
 * description, the same strings the visible page and its
 * JSON-LD carry. The static `egypt` segment wins over the
 * sibling [slug] world route in Next routing.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ occasion: string }>;
}): Promise<Metadata> {
  const { occasion } = await params;
  if (!isLocalSolutionSlug(occasion)) return {};
  const solution = LOCAL_SOLUTIONS[occasion];
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = solution.copy[lang];
  const title = `${copy.metaTitle} — ${dict.brand}`;
  return {
    metadataBase: new URL(siteBase()),
    title,
    description: copy.metaDescription,
    alternates: alternatesFor(solution.path, lang),
    openGraph: {
      type: "website",
      siteName: dict.brand,
      ...ogLocale(lang),
      title,
      description: copy.metaDescription,
      images: [{ url: "/og-seal.png", alt: dict.brand, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: copy.metaDescription,
      images: ["/og-seal.png"],
    },
  };
}

export default async function LocalSolutionPage({
  params,
}: {
  params: Promise<{ occasion: string }>;
}) {
  const { occasion } = await params;
  if (!isLocalSolutionSlug(occasion)) notFound();
  const solution = LOCAL_SOLUTIONS[occasion];
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const labels = SOLUTIONS_CHROME[lang];
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const data = solutionStructuredData(
    solution.path,
    lang,
    solution.copy[lang],
    { home: labels.home, solutions: labels.solutions },
    { name: labels.egyptOccasions, path: EGYPT_OCCASIONS_PATH },
  );
  return (
    <>
      {/* Truthful per-occasion structured data (agentic5-c):
          WebPage + Service (areaServed Egypt) + FAQPage +
          BreadcrumbList from the visible copy only — see
          src/lib/shared/seo.ts. */}
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(data),
        }}
      />
      <SolutionView
        solution={solution}
        dict={dict}
        lang={lang}
        parent={{ label: labels.egyptOccasions, href: EGYPT_OCCASIONS_PATH }}
      />
    </>
  );
}
