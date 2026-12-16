/**
 * Self-serve journey clarity (slice B): the five beats a visitor
 * must understand before they start — start free as a private
 * draft, choose the occasion, edit it yourself, open it to
 * guests when ready, edit anytime after on the same link — plus
 * link lifetime (view vs edit) and the organizer value (halls
 * in the account, repeat nights, team permissions).
 *
 * Presentational only, no hooks: renders on the server (landing,
 * home, Settings) and inside the client publish funnel alike.
 * No price, lock or registration copy here — pricing lives only
 * in the flag-gated open funnel, and guests/door never see this.
 */
import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import {
  JOURNEY_STEPS,
  ORGANIZER_VALUE_KEYS,
  linkLifetimeFor,
  linkLifetimeKey,
} from "@/lib/shared/self-serve-journey";

export default function SelfServeJourney({
  dict,
  showOrganizer = true,
}: {
  dict: Dict;
  showOrganizer?: boolean;
}) {
  return (
    <section
      aria-label={dict.journeyTitle}
      data-self-serve-journey
      className="chrome-card mx-auto mt-16 max-w-3xl p-5 sm:p-7"
    >
      <h2 className="chrome-title text-2xl">{dict.journeyTitle}</h2>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        {dict.journeyWhat}
      </p>
      {/* Market journey: occasions without a persona door of their
          own (birthday, graduation, baby shower) are one named tap
          away — never buried behind sign-in or another door. */}
      <Link
        href="/templates"
        className="mt-3 inline-block text-sm font-semibold underline underline-offset-4"
      >
        {dict.journeySeeAllOccasions}
      </Link>
      <ol className="mt-5 grid gap-4 sm:grid-cols-2">
        {JOURNEY_STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
              style={{
                borderColor: "var(--chrome-line-strong)",
                color: "var(--chrome-accent-strong)",
              }}
            >
              {i + 1}
            </span>
            <span>
              <span className="block text-sm font-bold">{dict[step.title]}</span>
              <span className="chrome-ink-2 mt-0.5 block text-sm leading-relaxed">
                {dict[step.what]}
              </span>
            </span>
          </li>
        ))}
      </ol>

      <div className="hairline-rule mt-6 pt-5">
        <h3 className="text-sm font-bold">{dict.journeyLifetimeTitle}</h3>
        <ul className="chrome-ink-2 mt-2 list-disc space-y-1 ps-5 text-sm leading-relaxed">
          <li>{dict.journeyLifetimeKeepsake}</li>
          <li>{dict.journeyLifetimeYear}</li>
          <li>{dict.journeyLifetimeCloses}</li>
          <li>{dict.journeyLifetimeEditNote}</li>
        </ul>
      </div>

      {/* Check6-C: the card's one next step at the decision
          point — after the steps + lifetime, not only the
          early-exit link at the top. Same honest destination
          and words; quiet secondary, nav gold stays the one
          primary. 44px target via landing-secondary-cta. */}
      <p className="mt-6">
        <Link
          href="/templates"
          data-journey-next-step
          className="landing-secondary-cta"
        >
          <span>{dict.journeySeeAllOccasions}</span>
          <span className="door-arrow" aria-hidden="true">→</span>
        </Link>
      </p>

      {showOrganizer && (
        <div className="hairline-rule mt-6 pt-5">
          <h3 className="text-sm font-bold">{dict.journeyOrganizerTitle}</h3>
          <ul className="chrome-ink-2 mt-2 list-disc space-y-1 ps-5 text-sm leading-relaxed">
            {ORGANIZER_VALUE_KEYS.map((key) => (
              <li key={key}>{dict[key]}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * Edit-anytime + this event's link lifetime, for the surfaces
 * where the host is about to open the event or change it after:
 * the publish funnel and Settings. Persona-true by event type.
 */
export function EditAnytimeNote({
  dict,
  eventType,
}: {
  dict: Dict;
  eventType: string | null | undefined;
}) {
  const lifetimeKey = linkLifetimeKey(linkLifetimeFor(eventType));
  return (
    <div data-edit-anytime className="mt-3 space-y-1 text-sm leading-relaxed">
      <p>
        <strong>{dict.journeyStepAnytime}.</strong>{" "}
        {dict.journeyStepAnytimeWhat}
      </p>
      <p>
        <strong>{dict.journeyLifetimeTitle}.</strong> {dict[lifetimeKey]}{" "}
        {dict.journeyLifetimeEditNote}
      </p>
    </div>
  );
}
