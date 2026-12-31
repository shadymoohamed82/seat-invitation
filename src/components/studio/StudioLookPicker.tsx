"use client";

/**
 * Look picker for the non-wedding worlds (Design43) — each
 * world's own catalogue (studio-looks), never the wedding
 * arch/seal cards renamed. Card = the world's closed-object
 * motif (ribbon / candles / folio) in the look's accent, the
 * host's name in the look's type voice on its 60-30-10 ground.
 * Graduation honestly has two folio looks today (paper/foil):
 * the grid is two columns there — no empty third slot,
 * the look's name + one plain line. Waheed: emotion first
 * (name), one distinct element, choice diet (2–3), calm still
 * cards, accent ~10%. Gold arch stays wedding-only; a look
 * whose own palette carries foil (graduation night) wears it
 * as its measured accent, not as wedding dress.
 */
import { useLang } from "@/components/LanguageProvider";
import { nameStyleClass } from "@/lib/shared/wedding-design";
import {
  studioLookPatterns,
  studioLookSelected,
  type StudioLook,
  type StudioLookWorld,
} from "@/lib/shared/studio-looks";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { radioKeyTarget } from "./studio-flow";

/** The world's object, small: decoration the screen reader
 *  never meets — the button's name is the look. */
function WorldMotif({ world, accent, variant }: { world: StudioLookWorld; accent: string; variant?: string }) {
  if (world === "engagement") {
    // Ribbon crossing, knot diamond at its centre.
    return (
      <span aria-hidden="true" className="relative block h-8 w-full">
        <span className="absolute inset-x-0 top-1/2 block h-2.5 -translate-y-1/2"
          style={{ background: `linear-gradient(90deg, transparent, ${accent}66, transparent)` }} />
        <span className="absolute left-1/2 top-1/2 block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2"
          style={{ borderColor: accent }} />
      </span>
    );
  }
  if (world === "birthday") {
    // Candles on their tier.
    return (
      <span aria-hidden="true" className="relative mx-auto block h-8 w-20">
        {[0, 1, 2].map((i) => (
          <span key={i} className="absolute bottom-1.5 block w-1 rounded-t-full"
            style={{ insetInlineStart: `${16 + i * 22}px`, height: i === 1 ? 18 : 13, background: accent }}>
            <span className="absolute -top-2 left-1/2 block h-1.5 w-1 -translate-x-1/2 rounded-full"
              style={{ background: "var(--brand-gold)" }} />
          </span>
        ))}
        <span className="absolute inset-x-0 bottom-0 block h-1.5 rounded-t-md"
          style={{ background: `${accent}55` }} />
      </span>
    );
  }
  // Graduation folio, two real variants (Design44 honesty):
  // quiet-editorial = paper double-rule + rosette beneath;
  // midnight-foil = one foil frame, corner diamonds, no rosette.
  // Same folio object, distinct dress — never a third ghost look.
  if (variant === "midnight-foil") {
    return (
      <span aria-hidden="true"
        className="relative mx-auto flex h-8 w-16 items-center justify-center border-2"
        style={{ borderColor: accent }}>
        {["-top-1 -start-1", "-top-1 -end-1", "-bottom-1 -start-1", "-bottom-1 -end-1"].map((pos) => (
          <span key={pos} className={`absolute ${pos} block h-1.5 w-1.5 rotate-45`}
            style={{ background: accent }} />
        ))}
        <span className="block h-px w-8" style={{ background: accent }} />
      </span>
    );
  }
  return (
    <span aria-hidden="true"
      className="relative mx-auto flex h-8 w-16 items-end justify-center border pb-1"
      style={{ borderColor: accent, outline: `1px solid ${accent}55`, outlineOffset: 2 }}>
      <span className="flex h-4 w-4 items-center justify-center rounded-full border"
        style={{ borderColor: accent }}>
        <span className="block h-1.5 w-1.5 rotate-45" style={{ background: accent }} />
      </span>
    </span>
  );
}

export default function StudioLookPicker({
  world,
  draft,
  sampleName,
  showAll,
  onPick,
}: {
  world: StudioLookWorld;
  draft: Pick<StudioDraft, "patternId" | "designId">;
  /** Host's name shown in each card (sample until typed). */
  sampleName: string;
  showAll: boolean;
  onPick: (look: StudioLook) => void;
}) {
  const { dict, lang } = useLang();
  const looks = studioLookPatterns(world, showAll);
  const activeIndex = Math.max(
    0,
    looks.findIndex((l) => studioLookSelected(l, draft)),
  );
  // WAI-ARIA radio contract: one tab stop, arrows move+select.
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const target = radioKeyTarget(e.key, activeIndex, looks.length, lang === "ar");
    if (target === null) return;
    e.preventDefault();
    onPick(looks[target]);
    requestAnimationFrame(() => {
      e.currentTarget
        .querySelectorAll<HTMLButtonElement>('[role="radio"]')
        [target]?.focus();
    });
  }
  return (
    <div role="radiogroup" aria-label={dict.designCatalogueTitle} onKeyDown={onKeyDown}
      className={`grid gap-3 ${looks.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      {looks.map((look, i) => {
        const active = studioLookSelected(look, draft);
        return (
          <button
            key={look.patternId}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={i === activeIndex ? 0 : -1}
            data-studio-look={look.patternId}
            data-look-world={world}
            onClick={() => onPick(look)}
            className="overflow-hidden rounded-2xl border text-center shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2"
            style={{
              background: look.theme.bg,
              color: look.theme.ink,
              borderColor: active ? look.theme.gold : `${look.theme.gold}55`,
              outlineColor: look.theme.gold,
              boxShadow: active ? `0 0 0 2px ${look.theme.gold}` : undefined,
            }}
          >
            <span className="flex flex-col items-center px-4 pb-4 pt-5">
              <WorldMotif world={world} accent={look.theme.gold} variant={look.patternId} />
              <span dir="auto"
                className={`mt-2 block break-words ${nameStyleClass(look.nameStyle, lang, "envelope")} !text-3xl`}>
                {sampleName}
              </span>
              <span className="mt-3 text-sm font-bold">{look.name[lang]}</span>
              <span className="mt-1 text-xs leading-relaxed"
                style={{ color: look.theme.muted }}>
                {look.why[lang]}
              </span>
              {i === 0 && (
                <span className="mt-3 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                  style={{
                    borderColor: `${look.theme.gold}88`,
                    color: `color-mix(in srgb, ${look.theme.goldDeep} 60%, ${look.theme.ink})`,
                  }}>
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
