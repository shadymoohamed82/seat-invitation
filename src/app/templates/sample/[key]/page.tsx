import type { Metadata } from "next";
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
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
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
      className="btn-gold inline-flex min-h-12 items-center rounded-full px-7 py-3 text-sm font-bold"
    >
      {makeYoursLabel}
    </Link>
  );

  return (
    <main data-sample-safe-area className={`rise mx-auto max-w-3xl px-5 pb-20 pt-6 ${identity.scope}`}>
      {/* Public buying surface: the ONE public header (brand,
          sign-in, theme, language) — never the signed-in spine. */}
      <PublicHeader dict={dict} lang={lang} currentPath="/templates" />
      <div className="mt-4">
        <SamplePreview
          def={def}
          steps={sampleSteps(snap)}
          meals={meals}
          initialDesignId={initialDesignId}
          startHref={worldStartHref(entry, starter.id)}
          startLabelKey={entry.startKey}
        />
      </div>
      <p className="eyebrow eyebrow-gold mt-10 text-center">{dict.samplePreviewTitle} · {dict[entry.nameKey]}</p>
      <h1 className="display-promise display-page mt-3 text-center">{dict[def.nameKey]}</h1>
      <p className="mx-auto mt-4 max-w-xl text-center text-xl font-bold leading-relaxed">
        {journey.ritual}
      </p>
      <p className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        {makeYours()}
        <Link href={localizedHref(entry.backHref, lang)} className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold">
          {dict[entry.backKey]}
        </Link>
      </p>
      <p data-sample-honesty className="chrome-ink-2 mx-auto mt-3 max-w-md text-center text-xs leading-relaxed">
        {lang === "ar"
          ? "عينة حية — جرّبوا كل خطوة، ومفيش حاجة بتتسجّل."
          : "A live sample — try every step, nothing is saved."}
      </p>
      <section aria-label={journey.afterLook} className="mx-auto mt-14 max-w-2xl">
        <h2 className="eyebrow eyebrow-gold text-center">{journey.afterLook}</h2>
        <ol data-template-journey className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
          {journey.steps.map((step, i) => (
            <li key={step.title} className="rounded-2xl border border-[var(--line)] px-4 py-4">
              <span aria-hidden="true" className="font-bold text-[var(--foil)]" dir="ltr">{i + 1}</span>
              <span className="mt-1 block text-base font-extrabold tracking-tight">{step.title}</span>
              <span className="chrome-ink-2 mt-1 block leading-relaxed">{step.what}</span>
            </li>
          ))}
        </ol>
        <p className="chrome-ink-2 mx-auto mt-4 max-w-md text-center text-sm leading-relaxed">
          {journey.optIns}
        </p>
      </section>
      <p className="mt-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        {makeYours()}
        <Link href={localizedHref(entry.backHref, lang)} className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold">
          {dict[entry.backKey]}
        </Link>
      </p>
      {/* Market weirdness (2026-12-17): a sample is a buying
          decision surface — help and privacy stay one quiet tap
          away, as on the gallery. */}
      <PublicFooter dict={dict} lang={lang} currentPath="/templates" />
    </main>
  );
}
