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
import type { CSSProperties } from "react";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import { worldJourney } from "@/lib/shared/world-journey";
import { sampleHref } from "@/lib/shared/template-sample";

export const dynamic = "force-dynamic";

/**
 * The quiet index of the four solution worlds (agentic3-c):
 * the deliberate all-worlds door, like the all-templates
 * gallery. Each world page itself stays pure; here a stranger
 * who does not yet know their world chooses one. No gold CTA
 * competes — choosing a world is the one next step.
 * Leap slice B: each card wears its own world — ground, motif,
 * persona photo, who it is for and the guest ritual in that
 * world's words — instead of four identical chrome cards, and
 * the real invitation is one quiet tap from the index.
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
            const solution = SOLUTIONS[slug];
            const world = solution.copy[lang];
            const occasion = occasionWorld(solution.world)!;
            const journey = worldJourney(solution.sample, lang);
            return (
              <Reveal key={slug}>
                <article
                  className="solution-world-card chrome-card p-5 sm:p-7"
                  data-solution-world={slug}
                  data-world={occasion.layout}
                  style={{
                    ...(worldVars(occasion) as CSSProperties),
                    background: "var(--w-ground)",
                    color: "var(--w-ink)",
                  }}
                >
                  <div
                    className={`ds-band ds-band-${solution.persona} ds-grain`}
                    aria-hidden="true"
                    style={{ height: "8rem", marginTop: 0 }}
                  >
                    <PersonaPhoto persona={solution.persona} sizes="(max-width: 768px) 100vw, 640px" />
                  </div>
                  <p className="world-panel-motif mt-5" aria-hidden="true">
                    <WorldMotif layout={occasion.layout} className="mx-auto h-8 w-28" />
                  </p>
                  <p className="eyebrow mt-3 text-center" style={{ color: "var(--w-accent)" }}>
                    {world.eyebrow}
                  </p>
                  <h2 className="mt-2 text-center font-serif text-2xl font-semibold">{world.title}</h2>
                  <p className="mt-3 text-center font-semibold">{journey.who}</p>
                  <p className="mx-auto mt-2 max-w-xl text-center leading-relaxed" style={{ color: "var(--w-muted)" }}>
                    {journey.ritual}
                  </p>
                  <p className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                    <Link
                      href={solution.path}
                      aria-label={world.title}
                      className="solution-world-open inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
                      style={{ color: "var(--w-ink)" }}
                    >
                      {world.eyebrow} ›
                    </Link>
                    <Link
                      href={sampleHref(solution.sample)}
                      className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                      style={{ color: "var(--w-muted)" }}
                    >
                      {journey.previewLabel}
                    </Link>
                  </p>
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
