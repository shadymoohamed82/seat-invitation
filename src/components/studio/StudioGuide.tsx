"use client";

/**
 * Newcomer guided first steps — one calm path, one next step.
 * Waheed visible: measured calm surface (paper ground, ink
 * words, gold only on the one next step), choice diet (five
 * steps, one example), gentle wayfinding by anchor, the little
 * bear named only as company — he himself is the shell's
 * draggable companion, present on this surface, absent from
 * the guest preview and the door. Dismissible; never a wall.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  STUDIO_GUIDE_STEPS,
  type StudioGuideState,
} from "@/lib/shared/studio-guide";

const NEXT_KEY = {
  occasion: "studioGuideNextNames",
  names: "studioGuideNextNames",
  look: "studioGuideNextDesign",
  details: "studioGuideNextDetails",
  share: "studioGuideNextShare",
} as const;

export default function StudioGuide({
  state,
  showExample,
  onExample,
  onHide,
}: {
  state: StudioGuideState;
  showExample: boolean;
  onExample: () => void;
  onHide: () => void;
}) {
  const { dict } = useLang();
  return (
    <section
      aria-label={dict.studioGuideTitle}
      data-studio-guide={state.next}
      className="rounded-3xl border p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-xl font-semibold">
            {dict.studioGuideTitle}
          </h2>
        </div>
        <button
          type="button"
          onClick={onHide}
          className="min-h-11 shrink-0 rounded-full border px-3 text-xs font-semibold opacity-75"
        >
          {dict.studioGuideHide}
        </button>
      </div>

      <ol className="mt-4 flex flex-wrap items-center gap-2">
        {STUDIO_GUIDE_STEPS.map((step, i) => {
          const done = state.done.includes(step.id);
          const current = state.next === step.id;
          return (
            <li key={step.id} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden className="opacity-40">—</span>}
              <a
                href={`#${step.anchor}`}
                aria-current={current ? "step" : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${
                  current ? "btn-gold" : done ? "opacity-90" : "opacity-60"
                }`}
              >
                <span aria-hidden>{done ? "✓" : i + 1}</span>
                {dict[step.labelKey]}
              </a>
            </li>
          );
        })}
      </ol>

      <p aria-live="polite" className="mt-3 text-sm font-semibold">
        {dict[NEXT_KEY[state.next]]}
      </p>
      <p className="mt-1 text-sm opacity-75">{dict.studioGuideTeddy}</p>

      {showExample && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExample}
            className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold"
          >
            {dict.studioGuideExample}
          </button>
          <p className="max-w-md text-xs leading-relaxed opacity-70">
            {dict.studioGuideExampleWhat}
          </p>
        </div>
      )}
    </section>
  );
}
