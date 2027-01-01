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
      <p className="sys-small font-semibold">{copy.setupTitle}</p>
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
                className="sys-chip inline-flex items-center gap-2"
              >
                {dict[chip.labelKey]}
                <span aria-hidden className="sys-small sys-muted">⇄</span>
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
            className="sys-small sys-muted flex items-center gap-2"
          >
            <span aria-hidden className="font-bold">✓</span>
            {dict[chip.labelKey]}
          </li>
        ))}
      </ul>
      <p className="sys-small sys-muted mt-2">
        {copy.tapToChange}
      </p>
    </div>
  );
}
