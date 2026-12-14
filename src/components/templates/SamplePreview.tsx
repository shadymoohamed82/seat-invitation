"use client";

/**
 * Live sample preview (close slice 2) — the real guest journey
 * in a phone frame, walked with local state ONLY. Nothing is
 * fetched, posted or saved: a sample can never create a guest,
 * a booking or a count, and never touches the demo event. The
 * sample badge rides every step; the entry card shows no code.
 * Steps/meals come from the starter snapshot (template-sample),
 * so the preview promises only what the template carries.
 */
import Link from "next/link";
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import type { SampleDef, SampleStep } from "@/lib/shared/template-sample";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import {
  designNameClass,
  resolveWeddingDesign,
  type WeddingDesignId,
} from "@/lib/shared/wedding-design";
import { occasionDefaults } from "@/lib/shared/occasion-defaults";
import type { AtmospherePersona } from "@/components/design/Atmosphere";

const PHOTO_FOR: Record<string, AtmospherePersona> = {
  wedding: "weddings", "annual-dinner": "companies",
  "standing-reception": "halls", conference: "conferences", halls: "halls",
  // Occasions open on their own world — never the hero ballroom.
  engagement: "engagement", "katb-kitab": "katb-kitab", henna: "henna",
  birthday: "birthday", graduation: "graduation", "baby-shower": "baby-shower",
};

const STEP_LABEL = {
  invitation: "samplePreviewStepInvitation",
  rsvp: "samplePreviewStepRsvp",
  seat: "samplePreviewStepSeat",
  meal: "samplePreviewStepMeal",
  "entry-card": "samplePreviewStepCard",
  confirmation: "samplePreviewStepConfirmation",
} as const;

/** Sample tables: a few seats already taken, the rest glowing. */
const SAMPLE_TABLES: { label: string; taken: number[] }[] = [
  { label: "1", taken: [2, 5] },
  { label: "2", taken: [1] },
  { label: "3", taken: [3, 4, 6] },
];

export default function SamplePreview({
  def,
  steps,
  meals,
  startHref,
}: {
  def: SampleDef;
  steps: SampleStep[];
  meals: string[];
  startHref: string;
}) {
  const { dict, lang } = useLang();
  const [at, setAt] = useState(0);
  const [attending, setAttending] = useState(true);
  const [party, setParty] = useState(2);
  const [seat, setSeat] = useState<string | null>(null);
  const [meal, setMeal] = useState<string | null>(null);
  // Catalogue preview: occasion samples start on their suggested
  // design; switching restyles the invitation step in place.
  const occasion = occasionDefaults(def.key);
  const [designId, setDesignId] = useState<WeddingDesignId>(
    occasion?.designId ?? "arch-ivory",
  );
  const design = resolveWeddingDesign(designId);
  const step = steps[at];
  const last = at === steps.length - 1;
  const canNext =
    step === "seat" ? seat !== null : step === "meal" ? meal !== null : true;

  function restart() {
    setAt(0); setAttending(true); setParty(2); setSeat(null); setMeal(null);
  }

  return (
    <div className="mx-auto w-full max-w-[390px]">
      <div
        data-sample-preview={def.key}
        className="chrome-surface overflow-hidden rounded-[2.5rem] border shadow-xl"
        style={{ borderColor: "var(--chrome-line-strong)" }}
      >
        <div className="relative h-36 overflow-hidden" aria-hidden>
          <PersonaPhoto persona={PHOTO_FOR[def.key] ?? "hero"} sizes="390px" />
        </div>
        <div aria-hidden className="mx-auto mt-3 h-1.5 w-24 rounded-full" style={{ background: "var(--chrome-line-strong)" }} />
        <p className="chrome-accent-strong mt-4 text-center text-[11px] font-bold uppercase tracking-[0.2em]">
          {dict.samplePreviewBadge}
        </p>
        <ol className="mt-4 flex justify-center gap-2" aria-label={dict.samplePreviewTitle}>
          {steps.map((s, i) => (
            <li key={s} aria-current={i === at ? "step" : undefined}
              className="h-2 w-2 rounded-full"
              style={{ background: i <= at ? "var(--chrome-accent-solid)" : "var(--chrome-line-strong)" }} />
          ))}
        </ol>
        <p className="chrome-ink-2 mt-2 text-center text-xs font-semibold">{dict[STEP_LABEL[step]]}</p>

        <div className="min-h-[380px] px-6 py-6 text-center">
          {step === "invitation" && (occasion ? (
            <div data-sample-design={design.id} className="-mx-2 rounded-2xl border px-4 py-8"
              style={{ background: design.theme.bg, color: design.theme.ink, borderColor: `${design.theme.gold}66` }}>
              <p className="eyebrow" style={{ color: design.theme.goldDeep }}>{dict.cordiallyInvited}</p>
              <p className={`mt-5 break-words ${designNameClass(design, lang, "envelope")}`}>{dict[def.nameKey]}</p>
              <p className="mt-8 text-sm" style={{ color: design.theme.muted }}>{dict[def.guestKey]}</p>
              <p className="mt-4 text-xs font-bold" style={{ color: design.theme.goldDeep }}>{dict[design.nameKey]}</p>
            </div>
          ) : (
            <>
              <p className="eyebrow">{dict.cordiallyInvited}</p>
              <p className="font-script mt-5 break-words text-5xl leading-tight">{dict[def.nameKey]}</p>
              <p className="chrome-ink-2 mt-8 text-sm">{dict[def.guestKey]}</p>
            </>
          ))}
          {step === "rsvp" && (
            <>
              <p className="font-script text-4xl leading-tight">{dict[def.nameKey]}</p>
              <div className="mt-8 grid gap-3">
                {[true, false].map((yes) => (
                  <button key={String(yes)} type="button" onClick={() => setAttending(yes)}
                    aria-pressed={attending === yes}
                    className={`rounded-full px-5 py-3 text-sm font-bold ${attending === yes ? "btn-gold" : "chrome-btn-secondary"}`}>
                    {yes ? dict.samplePreviewAttending : dict.samplePreviewDeclining}
                  </button>
                ))}
              </div>
              {attending && (
                <div className="mt-6">
                  <p className="chrome-ink-2 text-sm">{dict.samplePreviewParty}</p>
                  <div className="mt-2 flex items-center justify-center gap-4">
                    <button type="button" aria-label="-" className="chrome-btn-secondary h-10 w-10 rounded-full font-bold"
                      onClick={() => setParty(Math.max(1, party - 1))}>−</button>
                    <span className="text-xl font-bold" dir="ltr">{party}</span>
                    <button type="button" aria-label="+" className="chrome-btn-secondary h-10 w-10 rounded-full font-bold"
                      onClick={() => setParty(Math.min(10, party + 1))}>+</button>
                  </div>
                </div>
              )}
            </>
          )}
          {step === "seat" && (
            <>
              <p className="chrome-ink-2 text-sm leading-relaxed">{dict.samplePreviewSeatWhat}</p>
              <div className="mt-6 grid grid-cols-3 gap-4">
                {SAMPLE_TABLES.map((t) => (
                  <div key={t.label}>
                    <div className="chrome-card mx-auto flex h-14 w-14 items-center justify-center rounded-full font-bold" dir="ltr">{t.label}</div>
                    <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                      {[1, 2, 3, 4, 5, 6].map((n) => {
                        const id = `${t.label}-${n}`;
                        const taken = t.taken.includes(n);
                        return (
                          <button key={id} type="button" disabled={taken} dir="ltr"
                            aria-pressed={seat === id} aria-label={id}
                            onClick={() => setSeat(id)}
                            className="h-8 w-8 rounded-full text-xs font-bold disabled:opacity-40"
                            style={{
                              background: seat === id ? "var(--chrome-accent-solid)" : "var(--chrome-surface)",
                              color: seat === id ? "var(--chrome-on-accent)" : "var(--chrome-ink)",
                              border: "1px solid var(--chrome-accent)",
                            }}>{n}</button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {step === "meal" && (
            <>
              <p className="chrome-ink-2 text-sm leading-relaxed">{dict.samplePreviewMealWhat}</p>
              <div className="mt-8 grid gap-3">
                {meals.map((m) => (
                  <button key={m} type="button" onClick={() => setMeal(m)} aria-pressed={meal === m}
                    className={`rounded-full px-5 py-3 text-sm font-bold ${meal === m ? "btn-gold" : "chrome-btn-secondary"}`}>
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === "confirmation" && (
            <>
              <p className="font-script text-4xl leading-tight">{dict[def.nameKey]}</p>
              <p className="mt-3 font-semibold">{dict[def.guestKey]}</p>
              <p className="chrome-accent-strong mt-6 text-xs font-bold uppercase tracking-[0.2em]">{dict.samplePreviewBadge}</p>
              <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">
                {attending ? dict.samplePreviewConfirmationWhat : dict.samplePreviewDeclinedWhat}
              </p>
              {attending && <p className="mt-3 text-sm font-semibold">{dict.samplePreviewParty} {party}</p>}
            </>
          )}
          {step === "entry-card" && (
            <>
              <p className="font-script text-4xl leading-tight">{dict[def.nameKey]}</p>
              <p className="mt-3 font-semibold">{dict[def.guestKey]}</p>
              {attending ? (
                <>
                  <div aria-hidden className="chrome-card mx-auto mt-6 grid h-32 w-32 grid-cols-4 gap-1 p-3">
                    {Array.from({ length: 16 }, (_, i) => (
                      <span key={i} className="rounded-sm"
                        style={{ background: (i * 7) % 3 === 0 ? "var(--chrome-ink)" : "transparent" }} />
                    ))}
                  </div>
                  <p className="chrome-accent-strong mt-3 text-xs font-bold uppercase tracking-[0.2em]">{dict.samplePreviewBadge}</p>
                  <p className="chrome-ink-2 mt-3 text-sm leading-relaxed">{dict.samplePreviewCardWhat}</p>
                  {(seat || meal) && (
                    <p className="mt-3 text-sm font-semibold">
                      {[seat ? `${dict.samplePreviewStepSeat}: ${seat}` : null, meal].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </>
              ) : (
                <p className="chrome-ink-2 mt-6 text-sm leading-relaxed">{dict.samplePreviewDeclinedWhat}</p>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 pb-7">
          <button type="button" disabled={at === 0} onClick={() => setAt(at - 1)}
            className="quiet-link text-sm font-semibold disabled:opacity-40">{dict.samplePreviewBack}</button>
          {last ? (
            <button type="button" onClick={restart} className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold">
              {dict.samplePreviewRestart}
            </button>
          ) : (
            <button type="button" disabled={!canNext} onClick={() => setAt(at + 1)}
              className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-40">
              {dict.samplePreviewNext}
            </button>
          )}
        </div>
      </div>
      {occasion && (
        <div className="mt-6">
          <p className="mb-3 text-center text-sm font-bold">{dict.designCatalogueTitle}</p>
          <WeddingDesignPicker value={designId} onChange={setDesignId}
            suggestedId={occasion.designId} sampleName={dict[def.nameKey]} />
        </div>
      )}
      <Link href={startHref} className="btn-gold mt-6 block rounded-full px-5 py-3 text-center text-sm font-bold">
        {dict.samplePreviewStartReal}
      </Link>
    </div>
  );
}
