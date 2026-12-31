"use client";

/**
 * Shape S4 — defaults chips, the truth before creation
 * (persona-true defaults): no hall, no meals, guests simply
 * confirm, and the link/reply dials exactly as chosen. Link and
 * reply chips flip exactly one dial; hall/meals/door state the
 * truth — nothing forced, no silent defaults, card = truth.
 *
 * Rebuild38 affordance honesty: the two dials are the only
 * buttons, and they look like it (solid surface, pressed
 * state, a swap mark). The three truths are plain checked
 * lines — before, all five wore the same chip shape under a
 * "tap a chip to change it" title, so three of five controls
 * were fake. One note line replaces the repeated reassurance.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  studioDefaultChips,
  type StudioDraft,
} from "@/lib/shared/studio-draft";
import { STUDIO_COPY } from "./studio-copy";

export default function StudioChips({
  draft,
  onPatch,
}: {
  draft: StudioDraft;
  onPatch: (patch: Partial<StudioDraft>) => void;
}) {
  const { dict, lang } = useLang();
  const copy = STUDIO_COPY[lang];
  const chips = studioDefaultChips(draft);
  const dials = chips.filter((c) => c.flips);
  const truths = chips.filter((c) => !c.flips);
  return (
    <div>
      <p className="text-sm font-semibold">{copy.setupTitle}</p>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label={copy.setupTitle}>
        {dials.map((chip) => {
          const on = chip.flips === "linkMode"
            ? draft.linkMode === "general"
            : draft.pickMode === "instant";
          return (
            <li key={chip.id}>
              <button
                type="button"
                data-studio-chip={chip.id}
                aria-pressed={on}
                onClick={() =>
                  chip.flips === "linkMode"
                    ? onPatch({
                        linkMode:
                          draft.linkMode === "general" ? "private" : "general",
                      })
                    : onPatch({
                        pickMode:
                          draft.pickMode === "instant" ? "approval" : "instant",
                      })
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--chrome-accent-solid)] bg-[var(--chrome-surface)] px-4 py-2.5 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                {dict[chip.labelKey]}
                <span aria-hidden className="chrome-ink-2 text-xs">⇄</span>
              </button>
            </li>
          );
        })}
      </ul>
      <ul className="mt-3 space-y-1" aria-label={copy.setupTitle}>
        {truths.map((chip) => (
          <li
            key={chip.id}
            data-studio-chip={chip.id}
            data-studio-truth
            className="chrome-ink-2 flex items-center gap-2 text-sm"
          >
            <span aria-hidden className="font-bold">✓</span>
            {dict[chip.labelKey]}
          </li>
        ))}
      </ul>
      <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">
        {copy.tapToChange}
      </p>
    </div>
  );
}
