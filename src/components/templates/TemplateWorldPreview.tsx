import type { CSSProperties } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import { SansDigits } from "@/components/ui";
import {
  worldDateLabel,
  worldVars,
} from "@/lib/shared/occasion-worlds";
import type { TemplateCatalogueEntry } from "./template-catalogue";
import WorldMotif from "./WorldMotif";

/**
 * The ONE invitation depiction (Coherence36 Lane A). Every public
 * surface that shows an invitation — landing hero, gallery card,
 * solutions index/world, Egypt occasions, sample fallback — renders
 * this, fed by a template-catalogue entry: the world's own photo,
 * motif, eyebrow, sample names, date and venue, in the world's
 * 60-30-10 palette and type voice. No surface hand-builds a
 * mini-invitation again, so the invitation a stranger meets on
 * the landing is the invitation in the gallery is the world the
 * sample opens (preview = published form, at depiction scale;
 * the sample page itself renders the real ceremony).
 *
 * Waheed: emotion first (photo + names are the distinct element),
 * accent stays the ~10% (eyebrow, motif, seal), one next step is
 * the caller's link around/after this — the preview itself is
 * never a second competing action. Variants are scale only:
 * card (gallery/solutions), hero (landing, seal + tap line),
 * compact (Egypt index rows).
 */
export default function TemplateWorldPreview({
  entry,
  dict,
  lang,
  variant = "card",
  priority = false,
  openLabel,
  tapLine,
  nameOverride,
}: {
  entry: TemplateCatalogueEntry;
  dict: Dict;
  lang: Lang;
  /** picker: wedding design cards — host's names, no sample
   *  badge, no fictional date/venue (Coherence36). */
  variant?: "card" | "hero" | "compact" | "picker";
  nameOverride?: string;
  priority?: boolean;
  /** "Open the real invitation" pill on the photo (card only). */
  openLabel?: string;
  /** Hero only: the ritual line under the seal. */
  tapLine?: string;
}) {
  const { world } = entry;
  const sampleBadge = lang === "ar" ? "نموذج" : "Sample";
  return (
    <span
      data-template-preview={entry.key}
      data-world={world.layout}
      className="world-preview world-card relative block"
      style={worldVars(world) as CSSProperties}
    >
      {world.layout === "pattern" && (
        <span className="world-pattern-band" aria-hidden>
          <WorldMotif layout="pattern" className="h-7 w-48" />
        </span>
      )}
      <span
        className={`world-hero world-hero-${world.hero} ds-grain block`}
        aria-hidden
        style={
          variant === "hero" && world.hero === "arch-top"
            ? { marginInline: "1.1rem" }
            : undefined
        }
      >
        <PersonaPhoto
          persona={entry.photo}
          priority={priority}
          sizes={
            variant === "hero"
              ? "(max-width:719px) calc(100vw - 76px), 445px"
              : "(max-width:719px) calc(100vw - 76px), (max-width:1023px) calc(50vw - 56px), 445px"
          }
        />
        {world.layout === "numeral" && (
          <span className="world-numeral" dir="ltr">
            30
          </span>
        )}
        {openLabel && (
          <span
            aria-hidden="true"
            className="world-preview-open absolute bottom-3 start-3 max-w-[calc(100%-1.5rem)] rounded-full px-3 py-1.5 text-center text-xs font-bold leading-snug"
          >
            {openLabel}
          </span>
        )}
      </span>
        {variant === "hero" && (
        <span
          data-sample-badge
          className="absolute z-30 start-4 top-4 rounded-full border bg-[var(--chrome-surface)] px-2.5 py-1 text-xs font-bold"
          style={{
            borderColor: "var(--chrome-line-strong)",
            color: "var(--chrome-ink)",
          }}
        >
          {sampleBadge}
        </span>
        )}
      <span
        className={`block px-5 text-center ${
          variant === "compact" ? "pb-5 pt-3" : "pb-6 pt-4"
        }`}
      >
        {variant === "card" && (
          <span
            data-sample-badge
            className="mb-2 inline-block rounded-full border px-2.5 py-1 text-xs font-bold"
            style={{
              borderColor: "var(--w-accent)",
              color: "var(--w-ink)",
              background: "var(--w-soft)",
            }}
          >
            {sampleBadge}
          </span>
        )}
        <WorldMotif layout={world.layout} className="mx-auto h-7 w-24" />
        <span className="world-eyebrow mt-2 block">
          {dict[world.eyebrowKey]}
        </span>
        <span
          className={`world-name-${world.typeVoice} mt-2 block break-words`}
        >
          <SansDigits text={nameOverride ?? dict[entry.sampleNameKey]} />
        </span>
        {variant === "hero" && entry.key === "wedding" && (
          <span
            data-hero-seal
            aria-hidden="true"
            className="mx-auto mt-4 flex h-14 w-14 items-center justify-center rounded-full border text-base font-bold shadow-sm"
            style={{
              borderColor: world.palette.accent,
              color: world.palette.accent,
              background: world.palette.ground,
            }}
          >
            {lang === "ar" ? "ل · ع" : "L · O"}
          </span>
        )}
        {variant !== "picker" && (
        <span className="world-card-when mt-3 block">
          <span className="block text-sm font-semibold">
            {worldDateLabel(world, dict, lang)}
          </span>
          <span
            className="mt-0.5 block text-[0.8125rem]"
            style={{ color: world.palette.muted }}
          >
            {dict[world.venueKey]}
          </span>
        </span>
        )}
        {tapLine && (
          <span
            className="mt-4 block text-sm font-semibold"
            style={{ color: world.palette.accent }}
          >
            {tapLine}
          </span>
        )}
      </span>
    </span>
  );
}
