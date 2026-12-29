"use client";

/**
 * Shape S4 — defaults chips, the truth before creation
 * (persona-true defaults): no hall, no meals, guests simply
 * confirm, and the link/reply dials exactly as chosen. Link and
 * reply chips flip exactly one dial; hall/meals/door state the
 * truth and name where they can be added — nothing forced, no
 * silent defaults, card = truth.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  studioDefaultChips,
  type StudioDraft,
} from "@/lib/shared/studio-draft";

export default function StudioChips({
  draft,
  onPatch,
}: {
  draft: StudioDraft;
  onPatch: (patch: Partial<StudioDraft>) => void;
}) {
  const { dict } = useLang();
  const chipClass =
    "inline-flex min-h-11 items-center rounded-full border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-4 py-2.5 text-sm";
  return (
    <div>
      <p className="text-sm font-semibold">{dict.defaultChipsTitle}</p>
      <ul
        className="mt-2 flex flex-wrap gap-2"
        aria-label={dict.defaultChipsTitle}
      >
        {studioDefaultChips(draft).map((chip) => (
          <li key={chip.id}>
            {chip.flips ? (
              <button
                type="button"
                data-studio-chip={chip.id}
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
                className={`${chipClass} font-semibold`}
              >
                {dict[chip.labelKey]}
              </button>
            ) : (
              <span
                data-studio-chip={chip.id}
                className={`${chipClass} chrome-ink-2`}
              >
                {dict[chip.labelKey]}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="chrome-ink-2 mt-2 text-sm">{dict.studioChipsNote}</p>
    </div>
  );
}
