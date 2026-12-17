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
  solutionsIndexStructuredData,
} from "@/lib/shared/seo";
import {
  SOLUTIONS,
  SOLUTIONS_CHROME,
  SOLUTIONS_INDEX,
  SOLUTION_SLUGS,
} from "@/lib/shared/solutions";
import { SolutionBreadcrumb, SolutionFooter } from "./SolutionView";

export const dynamic = "force-dynamic";

/**
 * The quiet index of the four solution worlds (agentic3-c):
 * the deliberate all-worlds door, like the all-templates
 * gallery. Each world page itself stays pure; here a stranger
 * who does not yet know their world chooses one. No gold CTA
 * competes — choosing a world is the one next step.
 */
export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = SOLUTIONS_INDEX[lang];
  const title = `${copy.metaTitle} — ${dict.brand}`;
  return {
    metadataBase: new URL(siteBase()),
    title,
    description: copy.metaDescription,
    alternates: alternatesFor("/solutions", lang),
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

export default async function SolutionsIndexPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = SOLUTIONS_INDEX[lang];
  const labels = SOLUTIONS_CHROME[lang];
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const data = solutionsIndexStructuredData(
    lang,
    copy,
    { home: labels.home, solutions: labels.solutions },
    SOLUTION_SLUGS.map((slug) => ({
      name: SOLUTIONS[slug].copy[lang].eyebrow,
      path: SOLUTIONS[slug].path,
    })),
  );
  return (
    <>
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(data).replace(/</g, "\\u003c"),
        }}
      />
      <main className="solutions-screen rise core-motion mx-auto max-w-3xl px-5 pb-20 pt-6 sm:px-8">
        <SolutionBreadcrumb dict={dict} lang={lang} />
        <HostHeader
          display
          eyebrow={labels.solutions}
          title={copy.title}
          subline={copy.intro}
        />
        <div className="mt-12 space-y-6">
          {SOLUTION_SLUGS.map((slug) => {
            const world = SOLUTIONS[slug].copy[lang];
            return (
              <Reveal key={slug}>
                <article className="solution-world-card chrome-card p-5 sm:p-7">
                  <p className="eyebrow eyebrow-gold">{world.eyebrow}</p>
                  <h2 className="chrome-title mt-2 text-2xl">{world.title}</h2>
                  <p className="chrome-ink-2 mt-2 leading-relaxed">
                    {world.metaDescription}
                  </p>
                  <Link
                    href={SOLUTIONS[slug].path}
                    aria-label={world.title}
                    className="solution-world-open quiet-link mt-3 text-sm font-semibold"
                  >
                    {world.eyebrow} ›
                  </Link>
                </article>
              </Reveal>
            );
          })}
        </div>
        <SolutionFooter dict={dict} lang={lang} />
      </main>
    </>
  );
}
