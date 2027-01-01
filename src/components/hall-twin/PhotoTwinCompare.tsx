"use client";

/**
 * Photo ↔ twin confirm (Wave 4 Slice 1, atlas W4-01): the host
 * wipes between their hall photo and the twin map and confirms
 * they match — or adjusts — before any guest sees it.
 *
 * Pattern: native range input + clip-path (accessible by
 * construction: finger, mouse and arrow keys all work; no drag
 * code, no library — study-never-copy from the image-compare
 * pattern). The twin side is the REAL SeatMap the guest will
 * see, rendered by the caller as children; the photo wipes over
 * it. Reduced motion: no transition anywhere in this component.
 */
import { useState, type ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";

export default function PhotoTwinCompare({
  photo,
  photoAlt,
  confirmed,
  onConfirm,
  onAdjust,
  children,
}: {
  photo: string;
  photoAlt: string;
  confirmed: boolean;
  onConfirm: () => void;
  onAdjust: () => void;
  /** The twin (SeatMap) exactly as guests will see it. */
  children: ReactNode;
}) {
  const { dict, lang } = useLang();
  const [wipe, setWipe] = useState(50);
  return (
    <section aria-label={dict.twinCompareTitle} className="mt-4">
      <h3 className="font-serif text-xl font-semibold">{dict.twinCompareTitle}</h3>
      <p className="mt-1 text-sm chrome-ink-2">{dict.twinCompareWhat}</p>
      <p data-twin-honesty className="mt-1 text-sm chrome-ink-2">{dict.hallCanvasHonesty}</p>
      <div className="relative mx-auto mt-3 w-full max-w-[560px] overflow-hidden rounded-2xl">
        <div aria-hidden={wipe > 95} inert={wipe > 95}>{children}</div>
        {/* Photo layer, clipped by the wipe. inset-inline-start
            keeps the wipe honest in RTL too. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          // clip-path is physical, the divider is logical: in RTL the
          // photo must clip from the right (inline start) or the wipe
          // edge and the divider walk away from each other.
          style={{
            clipPath:
              lang === "ar"
                ? `inset(0 0 0 ${100 - wipe}%)`
                : `inset(0 ${100 - wipe}% 0 0)`,
          }}
        >
          {/* Host's own upload preview (data URL or stored photo). */}
          <img src={photo} alt={photoAlt} className="h-full w-full object-contain" />
        </div>
        {/* Labels only while their side is actually visible —
            at the extremes a label over the other side lies. */}
        {wipe > 8 && (
          <span className="pointer-events-none absolute start-3 top-3 rounded-full bg-black/55 px-3 py-1 text-xs font-bold text-white">
            {dict.twinPhotoLabel}
          </span>
        )}
        {wipe < 92 && (
          <span className="pointer-events-none absolute end-3 top-3 rounded-full bg-black/55 px-3 py-1 text-xs font-bold text-white">
            {dict.twinMapLabel}
          </span>
        )}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90 shadow"
          style={{ insetInlineStart: `${wipe}%` }}
        />
      </div>
      <label className="mx-auto mt-2 block w-full max-w-[560px]">
        <span className="sr-only">{dict.twinCompareTitle}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={wipe}
          onChange={(e) => setWipe(Number(e.target.value))}
          className="h-11 w-full" style={{ accentColor: "var(--chrome-accent-solid)" }}
          aria-valuetext={`${wipe}%`}
        />
      </label>
      {confirmed ? (
        <p className="mt-2 text-center text-sm font-bold" role="status">
          ✓ {dict.twinConfirmed}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-11 flex-1 rounded-full border-2 px-5 py-2.5 text-sm font-bold sm:flex-none"
          >
            {dict.twinConfirmAction}
          </button>
          <button
            type="button"
            onClick={onAdjust}
            className="min-h-11 flex-1 rounded-full border px-5 py-2.5 text-sm font-semibold sm:flex-none"
            style={{ borderColor: "var(--gold-hairline-solid)" }}
          >
            {dict.twinAdjustAction}
          </button>
        </div>
      )}
    </section>
  );
}
