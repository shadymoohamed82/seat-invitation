/**
 * One solution world, rendered (agentic3-c). Waheed checks:
 * emotion before features (the h1 is the night, not a feature
 * list), one distinct element (this world's own photo band),
 * one next step (the single gold CTA into that persona's own
 * template door; the sample is a quiet link beside it), choice
 * diet (three sections, three steps, the questions people
 * actually ask), calm real imagery (the persona's own photo,
 * never another world's room). Persona purity: nothing from
 * another world appears above the quiet switch in the footer,
 * the same deliberate exit the template doors use.
 *
 * Semantics: one <main>, one h1 (public masthead), h2 per
 * section, h3 per question, labelled breadcrumb + footer navs,
 * ordered steps. The FAQ rendered here is the FAQ the page's
 * JSON-LD declares — same strings, one source (solutions.ts).
 */
import type { CSSProperties } from "react";
import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n";
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
import type { AtmospherePersona } from "@/components/design/Atmosphere";
import Reveal from "@/components/design/Reveal";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import {
  catalogueEntry,
  sampleHrefFor,
} from "@/components/templates/template-catalogue";
import TemplateWorldPreview from "@/components/templates/TemplateWorldPreview";
import {
  SOLUTIONS,
  SOLUTIONS_CHROME,
  SOLUTION_SLUGS,
  type SolutionCopy,
} from "@/lib/shared/solutions";
import type { WorldKey } from "@/lib/shared/occasion-worlds";
import type { SampleKey } from "@/lib/shared/template-sample";
import { localizedHref } from "@/lib/shared/public-lang";
import { worldJourney } from "@/lib/shared/world-journey";
import { winterEditionInSeason } from "@/lib/shared/edition-season";
import WorldMotif from "@/components/templates/WorldMotif";

/**
 * What a solution page renders — the four persona worlds and the
 * Egyptian local occasions (agentic5-c) share this one view, so
 * semantics, the one gold step and persona purity cannot drift
 * between them. `slug` is set only for a persona world (footer
 * switch); `parent` only for a local occasion (breadcrumb).
 */
export interface SolutionViewData {
  slug?: string;
  persona: AtmospherePersona;
  world: WorldKey;
  sample: SampleKey;
  ctaHref: string;
  copy: Record<Lang, SolutionCopy>;
}

export function SolutionBreadcrumb({
  dict,
  lang,
  current,
  parent,
}: {
  dict: Dict;
  lang: Lang;
  current?: string;
  parent?: { label: string; href: string };
}) {
  const labels = SOLUTIONS_CHROME[lang];
  return (
    <nav aria-label={labels.solutions} className="text-sm">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li>
          <Link href={localizedHref("/", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {dict.brand}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li>
          {current ? (
            <Link href={localizedHref("/solutions", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
              {labels.solutions}
            </Link>
          ) : (
            <span aria-current="page" className="font-semibold">
              {labels.solutions}
            </span>
          )}
        </li>
        {parent && (
          <>
            <li aria-hidden="true">›</li>
            <li>
              <Link href={localizedHref(parent.href, lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
                {parent.label}
              </Link>
            </li>
          </>
        )}
        {current && (
          <>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="font-semibold">
              {current}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

export function SolutionFooter({
  dict,
  lang,
  current,
}: {
  dict: Dict;
  lang: Lang;
  current?: string;
}) {
  const labels = SOLUTIONS_CHROME[lang];
  return (
    <>
    <div className="hairline-rule mt-16 pt-8">
      <nav aria-label={labels.otherWorlds} className="text-sm">
        <p className="chrome-ink-2">{labels.otherWorlds}</p>
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {(current === "index" ? [] : SOLUTION_SLUGS)
            .filter((slug) => slug !== current).map((slug) => (
            <Link
              key={slug}
              href={localizedHref(SOLUTIONS[slug].path, lang)}
              className="quiet-link inline-flex min-h-11 items-center font-semibold"
            >
              {SOLUTIONS[slug].copy[lang].eyebrow}
            </Link>
          ))}
          {current !== "egypt" && current !== "index" && (
            <Link href={localizedHref("/solutions/egypt", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
              {labels.egyptOccasions}
            </Link>
          )}
          <Link href={localizedHref("/templates", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {dict.galleryTitle}
          </Link>
          <Link href={localizedHref("/help", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {dict.trustFooterHelp}
          </Link>
          <Link href={localizedHref("/privacy", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {dict.trustFooterPrivacy}
          </Link>
        </p>
      </nav>
    </div>
    <PublicFooter dict={dict} lang={lang} currentPath="/solutions" />
    </>
  );
}

/**
 * The Christmas Edition, quietly (marketing elegance): in
 * season only, on the surfaces whose nights it serves — the
 * solutions index, weddings, companies. A hairline note with
 * a quiet link to the winter invitation, never a second gold
 * step and never a takeover: the page's own world and its one
 * next step stay first, the season is an invitation to look.
 * Copy is the existing dict christmas* keys (the landing
 * band's own words); out of season this renders nothing.
 */
export function SeasonalEditionNote({ dict, lang }: { dict: Dict; lang: Lang }) {
  if (!winterEditionInSeason()) return null;
  return (
    <section
      data-seasonal-edition
      aria-label={dict.christmasEyebrow}
      className="hairline-rule mx-auto mt-14 max-w-xl pt-8 text-center"
    >
      <p className="eyebrow eyebrow-gold">{dict.christmasEyebrow}</p>
      <h2 className="chrome-title mt-2 text-2xl">{dict.christmasTitle}</h2>
      {/* Efficiency37: seasonal framing in words — an edition
          beside the launch invitations, in its season only. */}
      <p data-seasonal-framing className="chrome-ink-2 mx-auto mt-2 max-w-md text-sm leading-relaxed">
        {lang === "ar"
          ? "إصدار موسمي جنب دعوات الإطلاق — بيظهر في موسمه بس."
          : "A seasonal edition beside the launch invitations — here in its season only."}
      </p>
      <p className="chrome-ink-2 mx-auto mt-2 max-w-md leading-relaxed">
        {dict.christmasBody}
      </p>
      <p className="mt-3">
        <Link
          href={`${sampleHrefFor("wedding", lang)}?design=winter-arch`}
          className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold"
        >
          {dict.christmasCta} <span aria-hidden="true" className="inline-block rtl:-scale-x-100">›</span>
        </Link>
      </p>
      <p className="chrome-ink-2 text-sm leading-relaxed">{dict.christmasNote}</p>
    </section>
  );
}

export default function SolutionView({
  solution,
  dict,
  lang,
  parent,
}: {
  solution: SolutionViewData;
  dict: Dict;
  lang: Lang;
  parent?: { label: string; href: string };
}) {
  const copy = solution.copy[lang];
  const world = occasionWorld(solution.world)!;
  // Leap slice B: ritual + edit/share journey in this world's
  // words; the preview link names the real invitation.
  const journey = worldJourney(solution.sample, lang);
  return (
    <main className="solutions-screen rise core-motion mx-auto max-w-3xl px-5 pb-20 pt-6 sm:px-8">
      <PublicHeader dict={dict} lang={lang} currentPath="/solutions" />
      <div className="mt-4">
        <SolutionBreadcrumb dict={dict} lang={lang} current={copy.eyebrow} parent={parent} />
      </div>
      <header className="relative text-center">
        <p className="eyebrow eyebrow-gold pt-8 sm:pt-12">{copy.eyebrow}</p>
        <h1 className="display-promise mx-auto mt-4 max-w-3xl">{copy.title}</h1>
        <p className="lede mx-auto mt-5 max-w-xl">{copy.intro}</p>
      </header>

      {/* Coherence36: the real invitation depiction from the one
          catalogue, where a generic photo band stood. */}
      <div className="mx-auto mt-10 max-w-md">
        <TemplateWorldPreview
          entry={catalogueEntry(solution.sample)!}
          dict={dict}
          lang={lang}
          priority
        />
      </div>

      {/* The one next step: gold into this world's own door,
          the live sample quiet beside it. Nothing else on the
          page competes with it. */}
      <p className="solution-next-step mt-8 flex flex-wrap items-center justify-center gap-4">
        <Link
          href={localizedHref(solution.ctaHref, lang)}
          className="btn-gold inline-block rounded-full px-6 py-3 text-sm font-bold tracking-wide"
        >
          {copy.cta}
        </Link>
        <Link href={sampleHrefFor(solution.sample, lang)} className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold">
          {journey.previewLabel}
        </Link>
      </p>

      <section
        aria-label={journey.afterLook}
        data-world-journey={solution.sample}
        className="world-panel"
        style={worldVars(world) as CSSProperties}
      >
        <p className="world-panel-motif" aria-hidden="true">
          <WorldMotif layout={world.layout} className="mx-auto h-8 w-28" />
        </p>
        <p className="mt-4 text-center font-serif text-xl font-semibold">{journey.who}</p>
        <p className="world-panel-what mx-auto mt-2 max-w-xl text-center leading-relaxed">
          {journey.ritual}
        </p>
        <ol className="mx-auto mt-5 max-w-xl text-start">
          {journey.steps.map((step, i) => (
            <li key={step.title} className="world-panel-row">
              <span className="world-panel-num" dir="ltr" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span>
                <span className="block font-serif text-lg font-semibold">{step.title}</span>
                <span className="world-panel-what mt-1 block text-[0.9375rem] leading-relaxed">
                  {step.what}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p className="world-panel-what mx-auto mt-4 max-w-xl text-center text-sm leading-relaxed">
          {journey.optIns}
        </p>
      </section>

      {copy.sections.map((section) => (
        <Reveal key={section.heading}>
          <section className="solution-section chrome-card mt-8 p-5 sm:p-7" aria-label={section.heading}>
            <h2 className="chrome-title text-2xl">{section.heading}</h2>
            <p className="chrome-ink-2 mt-2 leading-relaxed">{section.body}</p>
          </section>
        </Reveal>
      ))}

      {/* The journey panel above already walks the steps in this
          world's words; the second numbered list (copy.steps)
          said the same three things again — deleted, data kept
          for the record. */}
      <section className="solution-faq mt-12" aria-label={copy.faqTitle}>
        <h2 className="eyebrow eyebrow-gold text-center">{copy.faqTitle}</h2>
        <div className="mt-6 space-y-6">
          {copy.faq.map(({ q, a }) => (
            <div key={q} className="solution-faq-item">
              <h3 className="chrome-title text-xl">{q}</h3>
              <p className="chrome-ink-2 mt-1 leading-relaxed">{a}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="chrome-ink-2 mx-auto mt-12 max-w-xl text-center leading-relaxed">
        {copy.localNote}
      </p>

      {(solution.slug === "weddings" || solution.slug === "companies") && (
        <SeasonalEditionNote dict={dict} lang={lang} />
      )}

      <SolutionFooter dict={dict} lang={lang} current={solution.slug} />
    </main>
  );
}
