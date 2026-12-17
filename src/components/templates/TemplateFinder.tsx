"use client";

/**
 * TemplateFinder (check8 slice C) — two taps to one template.
 *
 * Emotion first ("Not sure where to start?"), then a choice
 * diet: four plain chips, one plain question, ONE answer with
 * one gold next step (start) and one quiet look (the live
 * sample). 60-30-10: calm chrome card, gold only on the
 * answer's action and the progress dots. The gallery below
 * stays untouched for visitors who love to browse; nobody is
 * forced through the finder, and it creates nothing.
 */
import { useState } from "react";
import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import {
  FINDER_FAMILIES,
  FINDER_OPTIONS,
  finderResult,
  type FinderFamily,
} from "@/lib/shared/template-finder";
import { sampleHref } from "@/lib/shared/template-sample";

const FAMILY_LABEL: Record<FinderFamily, keyof Dict> = {
  couple: "finderCouple",
  family: "finderFamily",
  work: "finderWork",
  hall: "finderHall",
};

const Q2_LABEL: Record<Exclude<FinderFamily, "hall">, keyof Dict> = {
  couple: "finderQ2Couple",
  family: "finderQ2Family",
  work: "finderQ2Work",
};

/** Starter name/description dict keys, mirroring the gallery cards. */
const STARTER_COPY: Record<string, { name: keyof Dict; desc: keyof Dict }> = {
  wedding: { name: "starterWeddingName", desc: "starterWeddingDesc" },
  engagement: { name: "starterEngagementName", desc: "starterEngagementDesc" },
  "katb-kitab": { name: "starterKatbKitabName", desc: "starterKatbKitabDesc" },
  henna: { name: "starterHennaName", desc: "starterHennaDesc" },
  birthday: { name: "starterBirthdayName", desc: "starterBirthdayDesc" },
  graduation: { name: "starterGraduationName", desc: "starterGraduationDesc" },
  "baby-shower": { name: "starterBabyShowerName", desc: "starterBabyShowerDesc" },
  "annual-dinner": { name: "starterAnnualDinnerName", desc: "starterAnnualDinnerDesc" },
  conference: { name: "starterConferenceName", desc: "starterConferenceDesc" },
  "standing-reception": {
    name: "starterStandingReceptionName",
    desc: "starterStandingReceptionDesc",
  },
};

function Chip({ label, onPick }: { label: string; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="pill-action chrome-ink-2 min-h-[44px] rounded-full border px-5 py-2.5 text-sm font-bold transition-colors hover:border-[var(--chrome-accent-solid)]"
      style={{ borderColor: "var(--chrome-line-strong)" }}
    >
      {label}
    </button>
  );
}

export default function TemplateFinder({ dict }: { dict: Dict }) {
  const [family, setFamily] = useState<FinderFamily | null>(null);
  const [optionId, setOptionId] = useState<string | null>(null);
  const result = finderResult(family, optionId);
  const step = result ? 3 : family ? 2 : 1;

  const restart = () => {
    setFamily(null);
    setOptionId(null);
  };

  return (
    <section
      aria-label={dict.finderTitle}
      data-template-finder
      className="chrome-card mx-auto mt-12 max-w-3xl p-6 text-center sm:p-8"
    >
      <p className="eyebrow eyebrow-gold">{dict.finderTitle}</p>
      <p className="chrome-ink-2 mx-auto mt-2 max-w-xl text-sm leading-relaxed">
        {dict.finderWhat}
      </p>
      <div className="mt-5 flex justify-center gap-2" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className="h-1.5 w-8 rounded-full"
            style={{
              background:
                n <= step ? "var(--chrome-accent-solid)" : "var(--chrome-line)",
            }}
          />
        ))}
      </div>

      <div aria-live="polite">
        {!family && (
          <>
            <h2 className="chrome-title mt-6 text-2xl">{dict.finderQ1}</h2>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              {FINDER_FAMILIES.map((f) => (
                <Chip key={f} label={dict[FAMILY_LABEL[f]]} onPick={() => setFamily(f)} />
              ))}
            </div>
          </>
        )}

        {family && family !== "hall" && !result && (
          <>
            <h2 className="chrome-title mt-6 text-2xl">{dict[Q2_LABEL[family]]}</h2>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              {FINDER_OPTIONS[family].map((o) => (
                <Chip
                  key={o.id}
                  label={dict[o.labelKey as keyof Dict]}
                  onPick={() => setOptionId(o.id)}
                />
              ))}
            </div>
            <p className="mt-5">
              <button type="button" onClick={restart} className="quiet-link text-sm font-semibold">
                {dict.finderBack}
              </button>
            </p>
          </>
        )}

        {result?.kind === "starter" && (
          <>
            <p className="eyebrow eyebrow-gold mt-6">{dict.finderResultTitle}</p>
            <h2 className="chrome-title mt-2 text-3xl">
              {dict[STARTER_COPY[result.starter].name]}
            </h2>
            <p className="chrome-ink-2 mx-auto mt-3 max-w-md leading-relaxed">
              {dict[STARTER_COPY[result.starter].desc]}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
              <Link
                href={`/events/new?template=${encodeURIComponent(`builtin-${result.starter}`)}`}
                className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
              >
                {dict.galleryStartWith}
              </Link>
              <Link href={sampleHref(result.starter)} className="quiet-link text-sm font-semibold">
                {dict.gallerySeeSample}
              </Link>
            </div>
            <p className="mt-5">
              <button type="button" onClick={restart} className="quiet-link text-sm font-semibold">
                {dict.finderRestart}
              </button>
            </p>
          </>
        )}

        {result?.kind === "halls" && (
          <>
            <p className="eyebrow eyebrow-gold mt-6">{dict.finderResultTitle}</p>
            <h2 className="chrome-title mt-2 text-3xl">{dict.personaHallsTitle}</h2>
            <p className="chrome-ink-2 mx-auto mt-3 max-w-md leading-relaxed">
              {dict.galleryHallsWhat}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/home#my-halls"
                className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
              >
                {dict.galleryHallsAction}
              </Link>
              <Link href={sampleHref("halls")} className="quiet-link text-sm font-semibold">
                {dict.gallerySeeSample}
              </Link>
            </div>
            <p className="mt-5">
              <button type="button" onClick={restart} className="quiet-link text-sm font-semibold">
                {dict.finderRestart}
              </button>
            </p>
          </>
        )}
      </div>
    </section>
  );
}
