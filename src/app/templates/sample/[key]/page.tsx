import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import { getBuiltinTemplate, builtinTemplateId } from "@/features/templates";
import { sampleForKey, sampleSteps } from "@/lib/shared/template-sample";
import { parseWeddingDesignParam } from "@/lib/shared/wedding-design";
import SamplePreview from "@/components/templates/SamplePreview";
import identity from "@/components/identity33/identity.module.css";
import { worldEntry, worldStartHref } from "@/lib/shared/world-entry";
import { worldJourney } from "@/lib/shared/world-journey";
import { siteBase } from "@/lib/shared/site-url";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import { isStudioOccasion } from "@/lib/shared/studio-draft";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const { key } = await params;
  const def = sampleForKey(key);
  if (!def) return { title: `${dict.samplePreviewTitle} — ${dict.brand}` };
  // Per-world preview: a forwarded sample link must say which
  // world it opens, in that world's own words — never one
  // generic card for every occasion. Samples stay deliberately
  // non-indexed (seo.ts NON_INDEXED_PATHS); this is share
  // quality + canonical/hreflang correctness, not indexing.
  const entry = worldEntry(def.key);
  const title = `${dict[entry.nameKey]} — ${dict.samplePreviewTitle} — ${dict.brand}`;
  const description = dict[entry.whoKey];
  return {
    metadataBase: new URL(siteBase()),
    title,
    description,
    alternates: alternatesFor(`/templates/sample/${def.key}`, lang),
    ...publicShareMetadata(lang, dict.brand, title, description),
  };
}

/**
 * Live sample per template/persona (close slice 2): the starter's
 * real guest journey, invitation first, before sign-in. Pure
 * preview — no event is read or written, the demo is untouched,
 * and an unknown key is a plain 404 (no sample directory probe
 * beyond the four public starters + halls).
 */
export default async function TemplateSamplePage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ design?: string | string[] }>;
}) {
  const { key } = await params;
  // ?design=winter-arch (Christmas Edition CTA) preselects that
  // look on the wedding sample; invalid/absent falls back to the
  // occasion suggestion, and no other sample takes a design.
  const initialDesignId =
    key === "wedding"
      ? parseWeddingDesignParam((await searchParams).design)
      : null;
  const def = sampleForKey(key);
  if (!def) notFound();
  const starter = getBuiltinTemplate(builtinTemplateId(def.starterKey));
  if (!starter) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const snap = starter.snapshot;
  const meals = snap.mealOptions.map((m, i) =>
    lang === "ar" ? snap.mealOptionsAr[i] || m : m,
  );
  // Slice B: the entry speaks this world's own words — who it
  // is for, what happens next, back to its own door. The
  // couple's "share one link" journey never fronts a
  // conference, a company dinner or a hall owner's sample.
  const entry = worldEntry(def.key);
  // Leap slice B: the ritual line and the edit/share journey in
  // this world's own words (leaf-local bilingual copy).
  const journey = worldJourney(def.key, lang);
  // Efficiency37 defect 4 + art gate §1: the sample opens on the
  // invitation, not on sales copy about it. One promise line
  // (the ritual, in this world's words), the Make-it-yours step
  // visible BEFORE the preview and again after it — the repeated
  // who/what paragraphs are deleted. Launch occasions start in
  // studio (a picked wedding world rides along); professional
  // starters keep their create-picker start.
  const makeYoursHref = isStudioOccasion(def.key)
    ? localizedHref(
        `/studio?occasion=${def.key}${initialDesignId ? `&design=${initialDesignId}` : ""}`,
        lang,
      )
    : localizedHref(worldStartHref(entry, starter.id), lang);
  const makeYoursLabel = lang === "ar" ? "خلّيها بتاعتك" : "Make it yours";
  const makeYours = () => (
    <Link
      href={makeYoursHref}
      data-sample-make-yours
      className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-extrabold underline underline-offset-4"
    >
      {makeYoursLabel}
    </Link>
  );

  return (
    <main data-sample-safe-area className={`mx-auto max-w-3xl px-4 pb-10 ${identity.scope}`}
      style={{ "--guest-top": "3.5rem" } as CSSProperties}>
      {/* Design40: the invitation owns the first screen. One slim
          48px sample bar (where am I + make it yours + back to its
          own door); no public header/masthead/explainer above the
          art, names said once — inside the invitation. Journey
          words live below the art, where they belong. */}
      <div data-sample-honesty className="flex min-h-12 items-center justify-between gap-3">
        <Link href={localizedHref(entry.backHref, lang)} className="quiet-link inline-flex min-h-11 shrink-0 items-center text-sm font-semibold">
          {dict[entry.backKey]}
        </Link>
        <h1 className="min-w-0 truncate text-center text-sm font-extrabold">
          {dict.samplePreviewTitle}<span className="sr-only"> · {dict[entry.nameKey]}</span>
        </h1>
        {makeYours()}
        <p className="sr-only">{journey.ritual}</p>
      </div>
      <div>
        <SamplePreview
          def={def}
          steps={sampleSteps(snap)}
          meals={meals}
          initialDesignId={initialDesignId}
          startHref={worldStartHref(entry, starter.id)}
          startLabelKey={entry.startKey}
        />
      </div>
      <details className="mx-auto mt-6 max-w-2xl"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-center text-sm font-extrabold underline underline-offset-4 [&::-webkit-details-marker]:hidden">{journey.afterLook}</summary><section aria-label={journey.afterLook} className="mt-2">
        <p aria-hidden className="mx-auto mb-5 max-w-xl text-center text-base font-semibold leading-relaxed">{journey.ritual}</p>
        <h2 className="eyebrow text-center">{journey.afterLook}</h2>
        <ol data-template-journey className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          {journey.steps.map((step, i) => (
            <li key={step.title} className="border-t border-[var(--line)] px-1 py-3">
              <span aria-hidden="true" className="font-bold text-[var(--foil)]" dir="ltr">{i + 1}</span>
              <span className="mt-1 block text-base font-extrabold tracking-tight">{step.title}</span>
              <span className="chrome-ink-2 mt-1 block leading-relaxed">{step.what}</span>
            </li>
          ))}
        </ol>
        <p className="chrome-ink-2 mx-auto mt-4 max-w-md text-center text-sm leading-relaxed">
          {journey.optIns}
        </p>
      </section></details>
      <p className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        {makeYours()}
        <Link href={localizedHref(entry.backHref, lang)} className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold">
          {dict[entry.backKey]}
        </Link>
        <Link href={localizedHref("/help", lang)} className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold">{dict.trustFooterHelp}</Link>
        <Link href={localizedHref("/privacy", lang)} className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold">{dict.trustFooterPrivacy}</Link>
      </p>
          </main>
  );
}
