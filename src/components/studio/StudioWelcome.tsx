"use client";

/**
 * Shape S4 — three-question newcomer entry (plan §5.1): occasion
 * → names → date/place (skippable), one question per screen, in
 * plain words. Answers write the real Studio draft through the
 * same setters the editor uses — never a sandbox, never sent
 * anywhere. The little bear himself is the shell's nameless
 * draggable companion; this card is his question, not a second
 * mascot, and it never enters the guest preview.
 * Waheed visible: emotion first (names second, preview already
 * beside/below), choice diet (four occasions), one next step,
 * gold only on the one forward action.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import {
  STUDIO_OCCASIONS,
  type StudioDraft,
  type StudioOccasion,
} from "@/lib/shared/studio-draft";

export default function StudioWelcome({
  draft,
  onOccasion,
  onPatch,
  onDone,
}: {
  draft: StudioDraft;
  onOccasion: (id: StudioOccasion) => void;
  onPatch: (patch: Partial<StudioDraft>) => void;
  onDone: () => void;
}) {
  const { dict } = useLang();
  const [question, setQuestion] = useState(0);
  const field =
    "mt-3 w-full rounded-xl border bg-white px-4 py-3 text-[var(--ink,#3B2A1E)]";
  const forward =
    "btn-gold inline-flex min-h-11 items-center rounded-full px-6 py-3 font-semibold";
  const quiet =
    "inline-flex min-h-11 items-center rounded-full border px-5 py-2.5 text-sm font-semibold";

  return (
    <section
      aria-label={dict.studioWelcomeTeddy}
      data-studio-welcome={question}
      className="rounded-3xl border p-5 shadow-sm"
    >
      <p className="text-sm opacity-75">{dict.studioWelcomeTeddy}</p>

      {question === 0 && (
        <div className="mt-4">
          <h2 className="font-serif text-2xl font-semibold">
            {dict.studioWelcomeOccasion}
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3" role="radiogroup"
            aria-label={dict.studioWelcomeOccasion}>
            {STUDIO_OCCASIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={draft.occasion === o.id}
                data-welcome-occasion={o.id}
                onClick={() => { onOccasion(o.id); setQuestion(1); }}
                className={`min-h-11 rounded-2xl border p-4 text-start font-serif text-lg font-semibold ${
                  draft.occasion === o.id
                    ? "border-[var(--gold,#C9A227)] ring-2 ring-[var(--gold,#C9A227)]"
                    : ""
                }`}
              >
                {dict[o.nameKey]}
              </button>
            ))}
          </div>
        </div>
      )}

      {question === 1 && (
        <div className="mt-4">
          <h2 className="font-serif text-2xl font-semibold">
            {dict.studioWelcomeNames}
          </h2>
          <input
            value={draft.name}
            onChange={(e) => onPatch({ name: e.target.value })}
            maxLength={120}
            autoFocus
            aria-label={dict.studioWelcomeNames}
            data-welcome-names
            className={field}
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={forward}
              onClick={() => setQuestion(2)}>
              {dict.continue}
            </button>
            <button type="button" className={quiet}
              onClick={() => setQuestion(2)}>
              {dict.studioWelcomeSkip}
            </button>
          </div>
        </div>
      )}

      {question === 2 && (
        <div className="mt-4">
          <h2 className="font-serif text-2xl font-semibold">
            {dict.studioWelcomeWhen}
          </h2>
          <input
            type="datetime-local"
            value={draft.date}
            onChange={(e) => onPatch({ date: e.target.value })}
            aria-label={dict.eventDate}
            className={field}
          />
          <input
            value={draft.place}
            onChange={(e) => onPatch({ place: e.target.value })}
            maxLength={200}
            aria-label={dict.editorMapPlace}
            placeholder={dict.editorMapPlace}
            className={field}
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={forward} onClick={onDone}>
              {dict.studioWelcomeDone}
            </button>
            <button type="button" className={quiet} onClick={onDone}>
              {dict.studioWelcomeSkip}
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onDone}
        className="mt-4 text-sm font-semibold underline underline-offset-4 opacity-75"
      >
        {dict.studioWelcomeExplore}
      </button>
    </section>
  );
}
