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

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const dict = getDict(parseLang(cookieStore.get(LANG_COOKIE)?.value));
  return { title: `${dict.samplePreviewTitle} — ${dict.brand}` };
}

/**
 * Live sample per template/persona (close slice 2): the starter's
 * real guest journey in a phone frame, before sign-in. Pure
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

  return (
    <main data-sample-safe-area className={`rise mx-auto max-w-3xl px-5 pb-20 pt-6 ${identity.scope}`}>
      {/* Public buying surface: the ONE public header (brand,
          sign-in, theme, language) — never the signed-in spine. */}
      <PublicHeader dict={dict} lang={lang} currentPath="/templates" />
      <p className="eyebrow eyebrow-gold mt-8 text-center">{dict.samplePreviewTitle} · {dict[entry.nameKey]}</p>
      <h1 className="display-promise display-page mt-3 text-center">{dict[def.nameKey]}</h1>
      <p className="chrome-ink-2 mx-auto mt-3 max-w-xl text-center leading-relaxed">{dict[entry.whoKey]}</p>
      <p className="mx-auto mt-6 max-w-xl text-center text-xl font-bold leading-relaxed">
        {journey.ritual}
      </p>
      <p className="chrome-ink-2 mx-auto mt-3 max-w-md text-center text-sm leading-relaxed">
        {dict.samplePreviewWhat}
      </p>
      <div className="mt-10">
        <SamplePreview
          def={def}
          steps={sampleSteps(snap)}
          meals={meals}
          initialDesignId={initialDesignId}
          startHref={worldStartHref(entry, starter.id)}
          startLabelKey={entry.startKey}
        />
      </div>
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
      <p className="mt-8 text-center text-sm">
        <Link href={entry.backHref} className="quiet-link inline-flex min-h-11 items-center font-semibold">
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
