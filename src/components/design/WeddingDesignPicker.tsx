"use client";

/**
 * Wedding design catalogue picker — four looks, choice diet:
 * one row of cards, each a true mini-preview (its own
 * 60-30-10 palette, ornament and name setting), never a wall of
 * options. Used by host settings (persisted per event) and the
 * public wedding sample (local preview only).
 */
import dynamic from "next/dynamic";
import { useLang } from "@/components/LanguageProvider";
import {
  WEDDING_DESIGNS,
  type WeddingDesign,
  type WeddingDesignId,
} from "@/lib/shared/wedding-design";
import { catalogueEntry } from "@/components/templates/template-catalogue";

// Coherence36: mini-previews consume the ONE catalogue
// depiction (TemplateWorldPreview), each card wearing its
// design world's palette + name voice over the wedding
// catalogue entry — never a hand-built picker-only invitation.
// Lazy so studio/settings first load never carries the photo
// depiction chunk until the picker renders.
const TemplateWorldPreview = dynamic(
  () => import("@/components/templates/TemplateWorldPreview"),
  { ssr: false },
);

function Ornament({ design }: { design: WeddingDesign }) {
  const c = design.theme.gold;
  if (design.ornament === "line") {
    return (
      <svg aria-hidden viewBox="0 0 120 22" className="h-5 w-28" fill="none" stroke={c} strokeWidth="1.4">
        <path d="M4 11 H50 M70 11 H116" />
        <path d="M60 5 L66 11 L60 17 L54 11 Z" fill={c} stroke="none" />
      </svg>
    );
  }
  if (design.ornament === "botanical") {
    return (
      <svg aria-hidden viewBox="0 0 120 22" className="h-5 w-28" fill="none" stroke={c} strokeWidth="1.4">
        <path d="M6 18 Q34 4 56 14 M114 18 Q86 4 64 14" />
        <path d="M26 12 q-3 -9 -11 -11 q2 8 11 11 M94 12 q3 -9 11 -11 q-2 8 -11 11" />
        <circle cx="60" cy="14" r="2.2" fill={c} stroke="none" />
      </svg>
    );
  }
  if (design.ornament === "winter") {
    // Winter Arch: the house arch, a diamond at its crown, two
    // candle dots — light and material, never a cartoon tree.
    return (
      <svg aria-hidden viewBox="0 0 120 34" className="h-8 w-28" fill="none" stroke={c} strokeWidth="1.4">
        <path d="M34 34 V18 Q34 4 60 2 Q86 4 86 18 V34" />
        <path d="M60 5 L65 11 L60 17 L55 11 Z" fill={c} stroke="none" />
        <circle cx="44" cy="27" r="1.8" fill={c} stroke="none" />
        <circle cx="76" cy="27" r="1.8" fill={c} stroke="none" />
      </svg>
    );
  }
  return (
    <svg aria-hidden viewBox="0 0 120 34" className="h-8 w-28" fill="none" stroke={c} strokeWidth="1.4">
      <path d="M34 34 V18 Q34 4 60 2 Q86 4 86 18 V34" />
      <path d="M44 34 V20 Q44 10 60 8 Q76 10 76 20 V34" opacity="0.6" />
    </svg>
  );
}

export default function WeddingDesignPicker({
  value,
  onChange,
  suggestedId = null,
  sampleName,
  onlyIds = null,
}: {
  /** Explicit choice; null shows Arch Ivory (the pre-catalogue look). */
  value: WeddingDesignId | null;
  onChange: (id: WeddingDesignId) => void;
  suggestedId?: WeddingDesignId | null;
  /** Names shown in each mini-preview (sample or the couple's). */
  sampleName: string;
  /** Shape S4 choice diet: show only these directions, in this
   *  order (Studio's three); null = the whole catalogue. */
  onlyIds?: readonly WeddingDesignId[] | null;
}) {
  const { dict, lang } = useLang();
  const selected = value ?? "arch-ivory";
  return (
    <div role="radiogroup" aria-label={dict.designCatalogueTitle} className="grid gap-3 sm:grid-cols-3">
      {(onlyIds
        ? onlyIds.flatMap((id) => WEDDING_DESIGNS.filter((d) => d.id === id))
        : WEDDING_DESIGNS
      ).map((design) => {
        const active = selected === design.id;
        return (
          <button
            key={design.id}
            type="button"
            role="radio"
            aria-checked={active}
            data-wedding-design-card={design.id}
            onClick={() => onChange(design.id)}
            className="overflow-hidden rounded-2xl border text-center shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-2"
            style={{
              background: design.theme.bg,
              color: design.theme.ink,
              borderColor: active ? design.theme.gold : `${design.theme.gold}55`,
              outlineColor: design.theme.gold,
              boxShadow: active ? `0 0 0 2px ${design.theme.gold}` : undefined,
            }}
          >
            <span className="block">
              {(() => {
                const entry = catalogueEntry("wedding")!;
                return (
                  <TemplateWorldPreview
                    entry={{
                      ...entry,
                      world: {
                        ...entry.world,
                        typeVoice: design.nameStyle,
                        palette: {
                          ground: design.theme.bg,
                          ink: design.theme.ink,
                          muted: design.theme.muted,
                          accent: design.theme.goldDeep,
                          soft: design.theme.surface,
                        },
                      },
                    }}
                    dict={dict}
                    lang={lang}
                    variant="picker"
                    nameOverride={sampleName}
                  />
                );
              })()}
            </span>
            <span className="flex flex-col items-center px-4 pb-4 pt-3">
              <Ornament design={design} />
              <span className="mt-3 text-sm font-bold">{dict[design.nameKey]}</span>
              <span className="mt-1 text-xs leading-relaxed" style={{ color: design.theme.muted }}>
                {dict[design.descKey]}
              </span>
              {design.id === "winter-arch" && (
                <span
                  className="mt-3 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                  style={{ borderColor: `${design.theme.gold}88`, color: `color-mix(in srgb, ${design.theme.goldDeep} 60%, ${design.theme.ink})` }}
                >
                  {dict.christmasEyebrow}
                </span>
              )}
              {suggestedId === design.id && (
                <span
                  className="mt-3 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                  style={{ borderColor: `${design.theme.gold}88`, color: `color-mix(in srgb, ${design.theme.goldDeep} 60%, ${design.theme.ink})` }}
                >
                  {dict.designSuggested}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
