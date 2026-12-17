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
  creationSegmentsFor,
  creationStepsFor,
  stepTitleFor,
  type NewEventStep,
} from "@/lib/shared/new-event-presets";

export default function CreationStepper({
  step,
  stepTitle,
  dict,
  customActive = false,
}: {
  step: NewEventStep;
  /** The current step's title — the progressbar's accessible name. */
  stepTitle: string;
  dict: Dict;
  /** W2-09: only the steps on the host's path are shown — a ready
   *  hall never visits describe/review. */
  customActive?: boolean;
}) {
  const steps = creationStepsFor(customActive);
  return (
    <div className="mt-6">
      <div
        className="night-progress"
        role="progressbar"
        aria-valuenow={Math.max(0, steps.indexOf(step)) + 1}
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-label={stepTitle}
        style={
          {
            "--night-gold": "#C9A227",
            "--night-track": "#C9A22744",
          } as CSSProperties
        }
      >
        {creationSegmentsFor(step, customActive).map((s, i) => (
          <i
            key={i}
            className={s === "filled" ? "on" : s === "half" ? "half" : ""}
          />
        ))}
      </div>
      <ol className="mt-2 grid gap-2 text-center text-[11px] font-semibold leading-tight" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => {
          const current = s === step;
          return (
            <li
              key={String(s)}
              aria-current={current ? "step" : undefined}
              style={{ color: current ? "var(--gold-text)" : undefined, opacity: current ? 1 : 0.6 }}
            >
              {stepTitleFor(s, dict)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
