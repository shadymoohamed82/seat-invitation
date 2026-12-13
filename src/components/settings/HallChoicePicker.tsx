"use client";

/**
 * The couple's hall choice (Shady 2026-12-13) — guided first step
 * of the wedding film: how guests see their hall on the ONE link.
 * Four honest options, all optional, changeable anytime:
 * (a) upload their hall photo, (b) build/describe its shape,
 * (c) pick a ready hall, (d) no hall picture at all.
 * Choosing turns the film on (clear intent, reversible by the
 * toggle above). A choice whose asset is missing says so plainly
 * — guests see a clean invitation meanwhile, never a fake hall.
 */
import { useRef, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { fileToDataUrl, resizePhotoToBudget, validatePhotoFile } from "@/lib/photo";
import {
  MAX_WEDDING_PHOTO_BYTES,
  hallChoiceNeedsAsset,
  type HallChoiceMode,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import type { VenueTheme } from "@/lib/types";

const MODES = [
  ["photo", "choicePhoto", "choicePhotoWhat"],
  ["shape", "choiceShape", "choiceShapeWhat"],
  ["ready", "choiceReady", "choiceReadyWhat"],
  ["none", "choiceNone", "choiceNoneWhat"],
] as const;

export default function HallChoicePicker({
  film,
  set,
  theme,
  hasVenue,
  venuePhoto,
}: {
  film: WeddingFilm;
  set: (patch: Partial<WeddingFilm>) => void;
  theme: VenueTheme;
  hasVenue: boolean;
  venuePhoto: string | null;
}) {
  const { dict } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const facts = { hasVenue, venuePhoto };
  const pending = hallChoiceNeedsAsset(film, facts);

  async function onHallPhoto(file: File | undefined) {
    if (!file) return;
    if (validatePhotoFile(file)) return setFailed(true);
    try {
      const resized = await resizePhotoToBudget(file, MAX_WEDDING_PHOTO_BYTES);
      const dataUrl = await fileToDataUrl(resized);
      setFailed(false);
      set({ hallPhoto: { dataUrl, captionEn: film.hallPhoto?.captionEn ?? "", captionAr: film.hallPhoto?.captionAr ?? "" } });
    } catch {
      setFailed(true);
    }
  }

  const inputCls = "mt-1 w-full rounded-xl border px-3 py-2 text-sm";
  const inputStyle = { background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" };
  const scrollToHall = () =>
    document.getElementById("settings-venue")?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="mt-5" role="radiogroup" aria-label={dict.choiceTitle}>
      <span className="text-sm font-semibold">{dict.choiceTitle}</span>
      <span className="block text-xs chrome-ink-3">{dict.choiceWhat}</span>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {MODES.map(([mode, titleKey, whatKey]) => {
          const active = film.hallChoice === mode;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ hallChoice: mode as HallChoiceMode, enabled: true })}
              className="rounded-2xl border p-3 text-start"
              style={{
                borderColor: active ? theme.gold : `${theme.gold}44`,
                background: active ? `${theme.gold}1f` : theme.surface,
                boxShadow: active ? `inset 0 0 0 1px ${theme.gold}` : undefined,
              }}
            >
              <span className="block text-sm font-bold">{active ? "✓ " : ""}{dict[titleKey]}</span>
              <span className="mt-1 block text-xs leading-relaxed chrome-ink-2">{dict[whatKey]}</span>
            </button>
          );
        })}
      </div>

      {film.hallChoice === "photo" && (
        <div className="mt-3">
          {film.hallPhoto ? (
            <div className="max-w-sm">
              <Image src={film.hallPhoto.dataUrl} alt="" width={640} height={400} unoptimized className="aspect-[16/10] w-full rounded-2xl object-cover" />
              <input value={film.hallPhoto.captionEn} placeholder={dict.filmCaptionEn} dir="auto" className={inputCls} style={inputStyle}
                onChange={(e) => film.hallPhoto && set({ hallPhoto: { ...film.hallPhoto, captionEn: e.target.value } })} />
              <input value={film.hallPhoto.captionAr} placeholder={dict.filmCaptionAr} dir="auto" className={inputCls} style={inputStyle}
                onChange={(e) => film.hallPhoto && set({ hallPhoto: { ...film.hallPhoto, captionAr: e.target.value } })} />
              <button type="button" onClick={() => set({ hallPhoto: null })} className="mt-1 text-xs font-semibold underline chrome-ink-2">
                {dict.choiceRemoveHallPhoto}
              </button>
            </div>
          ) : (
            <>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                onChange={(e) => onHallPhoto(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()}
                className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--chrome-line-strong)" }}>
                {dict.choiceAddHallPhoto}
              </button>
            </>
          )}
          {failed && <p className="mt-2 text-sm font-semibold">{dict.filmSaveFailed}</p>}
        </div>
      )}

      {film.hallChoice === "shape" && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">{dict.choiceShapeNoteEn}
            <input value={film.hallNoteEn} dir="auto" className={inputCls} style={inputStyle}
              onChange={(e) => set({ hallNoteEn: e.target.value })} />
          </label>
          <label className="block text-sm font-semibold">{dict.choiceShapeNoteAr}
            <input value={film.hallNoteAr} dir="auto" className={inputCls} style={inputStyle}
              onChange={(e) => set({ hallNoteAr: e.target.value })} />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <a href="/halls/new" className="btn-gold rounded-full px-4 py-2 text-sm font-bold">{dict.choiceBuildHall}</a>
            <button type="button" onClick={scrollToHall}
              className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--chrome-line-strong)" }}>
              {dict.choicePickReady}
            </button>
          </div>
        </div>
      )}

      {film.hallChoice === "ready" && (
        <button type="button" onClick={scrollToHall}
          className="btn-gold mt-3 rounded-full px-4 py-2 text-sm font-bold">
          {dict.choicePickReady}
        </button>
      )}

      <p className="mt-3 text-sm" role="status">
        <span className="font-semibold">{dict.choicePreview}: </span>
        <span className="opacity-80">
          {film.hallChoice === "photo" ? dict.choicePreviewPhoto
            : film.hallChoice === "shape" ? dict.choicePreviewShape
            : film.hallChoice === "ready" ? dict.choicePreviewReady
            : film.hallChoice === "none" ? dict.choicePreviewNone
            : dict.choicePreviewUndecided}
        </span>
      </p>

      <div className="mt-5">
        <span className="text-sm font-semibold">{dict.choiceSections}</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {([["showCountdown", dict.choiceCountdown], ["showMap", dict.choiceMap]] as const).map(([field, label]) => (
            <button key={field} type="button" aria-pressed={film[field]}
              onClick={() => set({ [field]: !film[field] } as Partial<WeddingFilm>)}
              className="rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: film[field] ? theme.gold : `${theme.gold}44`, background: film[field] ? `${theme.gold}1f` : theme.surface }}>
              {film[field] ? "✓ " : ""}{label}
            </button>
          ))}
        </div>
        <span className="mt-4 block text-sm font-semibold">{dict.choiceProgram}</span>
        {film.program.map((item, i) => (
          <div key={i} className="mt-2 flex flex-wrap gap-2">
            <input value={item.time} placeholder={dict.choiceProgramTime} dir="ltr" className="w-24 rounded-xl border px-3 py-2 text-sm" style={inputStyle}
              onChange={(e) => set({ program: film.program.map((x, j) => j === i ? { ...x, time: e.target.value } : x) })} />
            <input value={item.labelEn} placeholder={dict.choiceProgramEn} dir="auto" className="min-w-40 flex-1 rounded-xl border px-3 py-2 text-sm" style={inputStyle}
              onChange={(e) => set({ program: film.program.map((x, j) => j === i ? { ...x, labelEn: e.target.value } : x) })} />
            <input value={item.labelAr} placeholder={dict.choiceProgramAr} dir="auto" className="min-w-40 flex-1 rounded-xl border px-3 py-2 text-sm" style={inputStyle}
              onChange={(e) => set({ program: film.program.map((x, j) => j === i ? { ...x, labelAr: e.target.value } : x) })} />
            <button type="button" aria-label={dict.filmRemovePhoto}
              onClick={() => set({ program: film.program.filter((_, j) => j !== i) })}
              className="px-2 text-sm font-bold chrome-ink-2">×</button>
          </div>
        ))}
        {film.program.length < 6 && (
          <button type="button"
            onClick={() => set({ program: [...film.program, { time: "", labelEn: "", labelAr: "" }] })}
            className="mt-2 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--chrome-line-strong)" }}>
            {dict.choiceProgramAdd} ({film.program.length}/6)
          </button>
        )}
      </div>

      {pending && (
        <p className="mt-3 max-w-md text-sm font-semibold" role="status">
          {film.hallChoice === "photo" ? dict.choicePendingPhoto : dict.choicePendingHall}
        </p>
      )}
    </div>
  );
}
