import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { getBuiltinTemplate, builtinTemplateId } from "@/features/templates";
import { sampleForKey, sampleSteps } from "@/lib/shared/template-sample";
import { parseWeddingDesignParam } from "@/lib/shared/wedding-design";
import SamplePreview from "@/components/templates/SamplePreview";
import HostHeader from "@/components/HostHeader";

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

  return (
    <main className="rise mx-auto max-w-3xl px-5 pb-20 pt-6">
      <HostHeader
        display
        wayfinding
        eyebrow={dict.samplePreviewTitle}
        title={dict[def.nameKey]}
        subline={dict.samplePreviewWhat}
      />
      <ol data-template-journey className="mt-8 grid gap-3 text-sm sm:grid-cols-3">
        {[dict.sampleJourneySee, dict.sampleJourneyMake, dict.sampleJourneyShare].map((step, i) => (
          <li key={step} className="rounded-2xl border border-[var(--line)] px-4 py-3">
            <span aria-hidden="true" className="font-bold text-[var(--foil)]">{i + 1}</span>{" "}
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="mt-10">
        <SamplePreview
          def={def}
          steps={sampleSteps(snap)}
          meals={meals}
          initialDesignId={initialDesignId}
          startHref={`/events/new?template=${encodeURIComponent(starter.id)}`}
        />
      </div>
      <p className="mt-8 text-center text-sm">
        <Link href="/templates" className="quiet-link font-semibold">
          {dict.galleryTitle}
        </Link>
      </p>
      {/* Market weirdness (2026-12-17): a sample is a buying
          decision surface — help and privacy stay one quiet tap
          away, as on the gallery. */}
      <footer className="mt-6 text-center text-sm">
        <nav aria-label={dict.menuMore} className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link href="/help" className="quiet-link font-semibold">{dict.trustFooterHelp}</Link>
          <Link href="/privacy" className="quiet-link font-semibold">{dict.trustFooterPrivacy}</Link>
        </nav>
      </footer>
    </main>
  );
}
