"use client";

/**
 * Studio live guest preview — the one distinct element.
 * Renders ONLY studioPreviewModel(draft): every keystroke in the
 * editor is already here, exactly as guests will read it.
 * Waheed: names first (emotion), measured design palette
 * (60 paper / 30 ink+muted / 10 gold), calm real photo, no
 * price, no lock, no registration, no internal copy, no mascot
 * on the formal guest face.
 */
import { useLang } from "@/components/LanguageProvider";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { studioPreviewModel } from "@/lib/shared/studio-draft";
import {
  designNameClass,
  nameStyleClass,
  resolveWeddingDesign,
} from "@/lib/shared/wedding-design";
import { guestDesignForPattern } from "@/lib/shared/design-studio";
import { catalogueGuestDesign } from "@/lib/shared/guest-design";
import { guestCompositionFor } from "@/lib/shared/guest-layout";
import pattern from "@/components/invite/pattern-layout.module.css";

function formatDate(value: string, lang: "en" | "ar"): string {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

function daysUntil(value: string): number | null {
  const d = new Date(value).getTime();
  if (!value || Number.isNaN(d)) return null;
  return Math.max(0, Math.ceil((d - Date.now()) / 86_400_000));
}

export default function StudioPreview({
  draft,
  sampleName,
}: {
  draft: StudioDraft;
  sampleName: string;
}) {
  const { dict, lang } = useLang();
  const model = studioPreviewModel(draft, sampleName);
  const design = resolveWeddingDesign(draft.designId);
  // S4: a teddy direction confirmed into the draft dresses the
  // preview exactly as guests will open it after publish (same
  // theme + name setting the head revision will carry).
  const patternDesign = guestDesignForPattern(draft.patternId);
  const t = patternDesign?.theme ?? design.theme;
  const nameClass = patternDesign
    ? nameStyleClass(patternDesign.shape.nameStyle, lang, "envelope")
    : designNameClass(design, lang, "envelope");
  // S6: preview recomposes exactly as guests will open it.
  const composition = guestCompositionFor(
    patternDesign ?? catalogueGuestDesign(draft.designId));
  const days = daysUntil(model.date);
  const has = (s: string) => model.sections.includes(s as never);

  return (
    <figure
      aria-label={dict.editorPreview}
      data-studio-preview={draft.occasion}
      data-layout={composition?.layout ?? undefined}
      className={`${pattern.root} mx-auto w-full max-w-sm overflow-hidden rounded-[2rem] border shadow-xl`}
      style={{ background: t.bg, color: t.ink, borderColor: `${t.gold}66` }}
    >
      <figcaption
        className="px-5 py-2 text-center text-[11px] font-bold uppercase tracking-[0.18em]"
        style={{ color: t.muted }}
      >
        {dict.editorPreview}
      </figcaption>
      {model.coverPhoto && has("gallery") && (
        // Host's own photo, downscaled on device — calm real imagery.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={model.coverPhoto}
          alt=""
          data-part="studio-photo" className="h-52 w-full object-cover"
        />
      )}
      <div data-part="hero" className="px-6 pb-7 pt-6 text-center">
        <svg
          aria-hidden
          viewBox="0 0 120 34"
          className="mx-auto h-8 w-28"
          fill="none"
          stroke={t.gold}
          strokeWidth="1.4"
        >
          <path d="M34 34 V18 Q34 4 60 2 Q86 4 86 18 V34" />
          <path d="M60 5 L65 11 L60 17 L55 11 Z" fill={t.gold} stroke="none" />
        </svg>
        <p
          aria-live="polite"
          data-part="names"
          className={`mt-3 break-words ${nameClass} !text-4xl leading-tight`}
        >
          {model.names}
        </p>
        {model.text && (
          <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed" style={{ color: t.muted }}>
            {model.text}
          </p>
        )}
        {model.date && (
          <p className="mt-4 text-sm font-semibold">{formatDate(model.date, lang)}</p>
        )}
        {has("countdown") && days !== null && (
          <p className="mt-2 text-xs font-bold uppercase tracking-[0.14em]" style={{ color: t.goldDeep }}>
            {days} {dict.filmCountdownDays}
          </p>
        )}
        {has("location") && model.place && (
          <p className="mt-3 text-sm" style={{ color: t.muted }}>
            {model.place}
          </p>
        )}
        {has("programme") && model.program.length > 0 && (
          <ul className="mx-auto mt-5 max-w-xs space-y-1.5 text-start text-sm">
            {model.program.map((row, i) => (
              <li key={i} className="flex items-baseline gap-3">
                <span className="font-bold tabular-nums" style={{ color: t.goldDeep }}>
                  {row.time}
                </span>
                <span>{row.label}</span>
              </li>
            ))}
          </ul>
        )}
        <div aria-hidden className="mt-6 flex justify-center gap-2">
          <span
            className="rounded-full px-4 py-2 text-sm font-bold"
            style={{ background: t.gold, color: t.bg }}
          >
            {dict.filmComing}
          </span>
          <span
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${t.gold}88`, color: t.muted }}
          >
            {dict.filmCantCome}
          </span>
        </div>
      </div>
    </figure>
  );
}
