"use client";

/**
 * Persona-true defaults beside the canvas: the two dials
 * (link, reply) flip exactly one thing in place; the truths
 * (no hall, no meals, simple confirmation) are one plain line,
 * never fake chips. Professional strength is one visible link
 * here — the old curtain disclosure and designs detour are
 * deleted; nothing is forced, no silent defaults.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { localizedHref } from "@/lib/shared/public-lang";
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
  return (
    <div data-studio-defaults
      className="mt-4 rounded-[20px] border border-[var(--sys-line)] bg-[var(--sys-surface)] p-3 text-start">
      <p className="sys-small font-semibold">{copy.setupTitle}</p>
      <ul aria-label={copy.setupTitle} className="mt-2 flex flex-wrap gap-2">
        {chips.filter((c) => c.flips).map((chip) => {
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
                className="sys-chip inline-flex min-h-10 items-center gap-2 px-3 text-[13px]"
              >
                {dict[chip.labelKey]}
                <span aria-hidden className="sys-small sys-muted">⇄</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="sys-small sys-muted mt-2">
        {chips.filter((c) => !c.flips).map((chip) => (
          <span key={chip.id} data-studio-chip={chip.id} data-studio-truth>
            ✓ {dict[chip.labelKey]}{"  "}
          </span>
        ))}
      </p>
      <Link href={localizedHref("/events/new", lang)}
        data-create-professional className="sys-link mt-2 inline-block text-sm">
        {copy.proLink}
      </Link>
    </div>
  );
}
