"use client";

/**
 * Creation stepper (Step 7, integration round, F P5).
 *
 * The visual stepper the creation flow never had — the guest
 * flow's night-progress 4-segment bar (InviteFlow) mapped to
 * shape → describe → review → look, with the step titles under
 * it. The current step wears the occasion world's accent (gold is
 * wedding-only; a wedding — or no occasion — keeps the exact gold
 * it always had); the rest are quiet.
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
import { occasionWorld } from "@/lib/shared/occasion-worlds";

export default function CreationStepper({
  step,
  stepTitle,
  dict,
  customActive = false,
  eventType,
}: {
  step: NewEventStep;
  /** The current step's title — the progressbar's accessible name. */
  stepTitle: string;
  dict: Dict;
  /** The occasion being created: its world accent dresses the
   *  progress + current label. Wedding/unknown = house gold. */
  eventType?: string;
  /** W2-09: only the steps on the host's path are shown — a ready
   *  hall never visits describe/review. */
  customActive?: boolean;
}) {
  const steps = creationStepsFor(customActive);
  const accent =
    eventType && eventType !== "wedding"
      ? occasionWorld(eventType)?.palette.accent
      : undefined;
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
            "--night-gold": accent ?? "#C9A227",
            "--night-track": accent ? `${accent}44` : "#C9A22744",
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
      <ol className="mt-2 grid gap-2 text-center text-xs font-semibold leading-tight" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => {
          const current = s === step;
          return (
            <li
              key={String(s)}
              aria-current={current ? "step" : undefined}
              style={{
                // Inactive labels keep full opacity on the
                // contrast-safe secondary ink (axe color-contrast).
                color: current
                  ? accent
                    ? `color-mix(in srgb, ${accent} 55%, var(--chrome-ink))`
                    : "var(--gold-text)"
                  : "var(--chrome-ink-2)",
              }}
            >
              {stepTitleFor(s, dict)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
