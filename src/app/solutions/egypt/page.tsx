import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import HostHeader from "@/components/HostHeader";
import Reveal from "@/components/design/Reveal";
import { siteBase } from "@/lib/shared/site-url";
import {
  alternatesFor,
  ogLocale,
  serializeJsonLd,
  solutionsIndexStructuredData,
} from "@/lib/shared/seo";
import { SOLUTIONS_CHROME } from "@/lib/shared/solutions";
import {
  EGYPT_OCCASIONS_INDEX,
  EGYPT_OCCASIONS_PATH,
  LOCAL_SOLUTIONS,
  LOCAL_SOLUTION_SLUGS,
} from "@/lib/shared/local-solutions";
import { SolutionBreadcrumb, SolutionFooter } from "../SolutionView";
import { sampleHref } from "@/lib/shared/template-sample";
import { worldJourney } from "@/lib/shared/world-journey";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

/**
 * The quiet index of the Egyptian couple occasions (agentic5-c):
 * engagement, katb kitab and henna, each leading to its own
 * page and world. No gold CTA competes — choosing the night is
 * the one next step, the solutions-index precedent. Breadcrumb
 * leaf is this index; the JSON-LD ItemList mirrors these links.
 */
export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = EGYPT_OCCASIONS_INDEX[lang];
  const title = `${copy.metaTitle} — ${dict.brand}`;
  return {
    metadataBase: new URL(siteBase()),
    title,
    description: copy.metaDescription,
    alternates: alternatesFor(EGYPT_OCCASIONS_PATH, lang),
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

export default async function EgyptOccasionsPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = EGYPT_OCCASIONS_INDEX[lang];
  const labels = SOLUTIONS_CHROME[lang];
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const data = solutionsIndexStructuredData(
    lang,
    copy,
    { home: labels.home, solutions: labels.solutions },
    LOCAL_SOLUTION_SLUGS.map((slug) => ({
      name: LOCAL_SOLUTIONS[slug].copy[lang].eyebrow,
      path: LOCAL_SOLUTIONS[slug].path,
    })),
    EGYPT_OCCASIONS_PATH,
  );
  return (
    <>
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(data),
        }}
      />
      <main className="solutions-screen rise core-motion mx-auto max-w-3xl px-5 pb-20 pt-6 sm:px-8">
        <SolutionBreadcrumb
          dict={dict}
          lang={lang}
          current={labels.egyptOccasions}
        />
        <HostHeader
          display
          eyebrow={labels.egyptOccasions}
          title={copy.title}
          subline={copy.intro}
        />
        <div className="mt-12 space-y-6">
          {LOCAL_SOLUTION_SLUGS.map((slug) => {
            const occasion = LOCAL_SOLUTIONS[slug].copy[lang];
            return (
              <Reveal key={slug}>
                <article className="solution-world-card chrome-card p-5 sm:p-7">
                  <p className="eyebrow eyebrow-gold">{occasion.eyebrow}</p>
                  <h2 className="chrome-title mt-2 text-2xl">{occasion.title}</h2>
                  <p className="chrome-ink-2 mt-2 leading-relaxed">
                    {occasion.metaDescription}
                  </p>
                  <Link
                    href={LOCAL_SOLUTIONS[slug].path}
                    aria-label={occasion.title}
                    className="solution-world-open quiet-link mt-3 text-sm font-semibold"
                  >
                    {occasion.eyebrow} ›
                  </Link>
                  <Link
                    href={sampleHref(LOCAL_SOLUTIONS[slug].sample)}
                    className="quiet-link ms-5 inline-flex min-h-11 items-center text-sm font-semibold"
                  >
                    {worldJourney(LOCAL_SOLUTIONS[slug].sample, lang).previewLabel}
                  </Link>
                </article>
              </Reveal>
            );
          })}
        </div>
        <SolutionFooter dict={dict} lang={lang} current="egypt" />
      </main>
    </>
  );
}
