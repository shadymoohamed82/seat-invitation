import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import PublicHeader from "@/components/design/PublicHeader";
import Reveal from "@/components/design/Reveal";
import { siteBase } from "@/lib/shared/site-url";
import {
  alternatesFor,
  publicShareMetadata,
  serializeJsonLd,
  solutionsIndexStructuredData,
  withSeasonalMeta,
} from "@/lib/shared/seo";
import {
  EGYPT_OCCASIONS_INDEX,
  EGYPT_OCCASIONS_PATH,
} from "@/lib/shared/local-solutions";
import {
  SOLUTIONS,
  SOLUTIONS_CHROME,
  SOLUTIONS_INDEX,
  SOLUTION_SLUGS,
} from "@/lib/shared/solutions";
import {
  SeasonalEditionNote,
  SolutionBreadcrumb,
  SolutionFooter,
} from "./SolutionView";
import type { CSSProperties } from "react";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import { worldJourney } from "@/lib/shared/world-journey";
import { sampleHref } from "@/lib/shared/template-sample";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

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
  const description = withSeasonalMeta(copy.metaDescription, lang);
  return {
    metadataBase: new URL(siteBase()),
    title,
    description,
    alternates: alternatesFor("/solutions", lang),
    ...publicShareMetadata(lang, dict.brand, title, description),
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
    [
      ...SOLUTION_SLUGS.map((slug) => ({
        name: SOLUTIONS[slug].copy[lang].eyebrow,
        path: SOLUTIONS[slug].path,
      })),
      { name: labels.egyptOccasions, path: EGYPT_OCCASIONS_PATH },
    ],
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
        <PublicHeader dict={dict} lang={lang} />
        <div className="mt-4"><SolutionBreadcrumb dict={dict} lang={lang} /></div>
        <header className="relative text-center">
          <p className="eyebrow eyebrow-gold pt-8 sm:pt-12">{labels.solutions}</p>
          <h1 className="display-promise mx-auto mt-4 max-w-3xl">{copy.title}</h1>
          <p className="lede mx-auto mt-5 max-w-xl">{copy.intro}</p>
        </header>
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
                      href={localizedHref(solution.path, lang)}
                      className="solution-world-open inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
                      style={{ color: "var(--w-ink)" }}
                    >
                      {lang === "ar" ? `افتح ${world.eyebrow}` : `Open ${world.eyebrow}`}{" "}
                      <span aria-hidden="true" className="inline-block rtl:-scale-x-100">›</span>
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
        {/* The Egyptian couple occasions are a door of their
            own, not a footer afterthought: engagement, katb
            kitab and henna are how many couples first arrive. */}
        <Reveal>
          <article className="solution-world-card chrome-card mt-6 p-5 text-center sm:p-7">
            <p className="eyebrow eyebrow-gold">{labels.egyptOccasions}</p>
            <h2 className="chrome-title mt-2 text-2xl">
              {EGYPT_OCCASIONS_INDEX[lang].title}
            </h2>
            <p className="chrome-ink-2 mx-auto mt-2 max-w-xl leading-relaxed">
              {EGYPT_OCCASIONS_INDEX[lang].intro}
            </p>
            <p className="mt-4">
              <Link
                href={localizedHref(EGYPT_OCCASIONS_PATH, lang)}
                className="solution-world-open inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
              >
                {lang === "ar" ? `افتح ${labels.egyptOccasions}` : `Open ${labels.egyptOccasions}`}{" "}
                <span aria-hidden="true" className="inline-block rtl:-scale-x-100">›</span>
              </Link>
            </p>
          </article>
        </Reveal>
        <SeasonalEditionNote dict={dict} />
        <SolutionFooter dict={dict} lang={lang} current="index" />
      </main>
    </>
  );
}
