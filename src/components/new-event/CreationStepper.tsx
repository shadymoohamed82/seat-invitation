"use client";

/**
 * Creation stepper (Step 7, integration round, F P5).
 *
 * The visual stepper the creation flow never had — the guest
 * flow's night-progress 4-segment bar (InviteFlow) mapped to
 * shape → describe → review → look, with the step titles under
 * it. The current step's label is gold; the rest are quiet.
 * Details ride below every step, so they have no segment.
 *
 * Its own file (the Wave 6 P2 split rule): the composer
 * (NewEventForm.tsx) stays thin — it holds no section copy, and
 * the stepper's JSX lives here, not in the composer. The segment
 * rule itself is the pure creationSegments helper in
 * shared/new-event-presets.ts (same rule as the guest bar's
 * storySegments).
 */
import type { CSSProperties } from "react";
import type { Dict } from "@/lib/i18n-client";
import {
  creationSegments,
  creationStepIndex,
  stepTitleFor,
  type NewEventStep,
} from "@/lib/shared/new-event-presets";

export default function CreationStepper({
  step,
  stepTitle,
  dict,
}: {
  step: NewEventStep;
  /** The current step's title — the progressbar's accessible name. */
  stepTitle: string;
  dict: Dict;
}) {
  return (
    <div className="mt-6">
      <div
        className="night-progress"
        role="progressbar"
        aria-valuenow={creationStepIndex(step) + 1}
        aria-valuemin={1}
        aria-valuemax={4}
        aria-label={stepTitle}
        style={
          {
            "--night-gold": "#C9A227",
            "--night-track": "#C9A22744",
          } as CSSProperties
        }
      >
        {creationSegments(step).map((s, i) => (
          <i
            key={i}
            className={s === "filled" ? "on" : s === "half" ? "half" : ""}
          />
        ))}
      </div>
      <ol className="mt-2 grid grid-cols-4 gap-2 text-center text-[11px] font-semibold leading-tight">
        {([1, "describe", "review", 2] as NewEventStep[]).map((s) => {
          const current = s === step;
          return (
            <li
              key={String(s)}
              aria-current={current ? "step" : undefined}
              style={{ color: current ? "#8A6D1B" : undefined, opacity: current ? 1 : 0.6 }}
            >
              {stepTitleFor(s, dict)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
