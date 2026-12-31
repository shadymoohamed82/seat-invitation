import Link from "next/link";
import { formatEventDate, type Lang } from "@/lib/i18n";
import { SansDigits } from "@/components/ui";
import type { TodayModel } from "./today-model";
import type { Dict } from "@/lib/i18n-core";
import { EMPTY_COPY } from "@/lib/help-journeys";
import { localizedHref } from "@/lib/shared/public-lang";

/**
 * Shape S5 — the Today hero: the one distinct element on the
 * signed-in home. Tonight/next occasion is the hero (emotion
 * before features: whose night, how full, what needs you), one
 * vivid next step from the ranked model, prepared-and-waiting
 * named only when something truly waits. 60-30-10: calm chrome
 * ground, occasion ink, vivid on the step (and tonight) only.
 * Catalogue, halls and business tools live below occasions in
 * their rooms — never in this first screen.
 */
export default function TodayHero({
  today,
  lang,
  dict,
  newOccasionLabel,
}: {
  today: TodayModel;
  lang: Lang;
  dict: Dict;
  newOccasionLabel: string;
}) {
  const copy = {
    title: dict.todayTitle, tonight: dict.todayTonight, nextUp: dict.todayNextUp,
    confirmedOf: dict.todayConfirmedOf, stepApprovals: dict.todayStepApprovals,
    reviewPrepared: dict.todayReviewPrepared, stepNonResponders: dict.todayStepNonResponders,
    stepDeadline: dict.todayStepDeadline, stepCreate: dict.todayStepCreate,
    stepOpenNext: dict.todayStepOpenNext, emptyTitle: dict.todayEmptyTitle,
    emptyWhat: dict.todayEmptyWhat,
  };
  const { next, step } = today;
  const stepHref =
    step.kind === "prepared"
      ? "/prepared#waiting"
      : step.kind === "create"
        ? "/studio"
        : step.need
          ? `/events/${step.need.eventId}${step.kind === "deadline" ? "#meals" : "#place-guests"}`
          : `/events/${next?.id ?? ""}`;
  const stepLabel =
    step.kind === "approvals"
      ? copy.stepApprovals
      : step.kind === "prepared"
        ? copy.reviewPrepared
        : step.kind === "nonResponders"
          ? copy.stepNonResponders
          : step.kind === "deadline"
            ? copy.stepDeadline
            : step.kind === "create"
              ? copy.stepCreate
              : copy.stepOpenNext;

  return (
    <section
      data-today-hero={next ? next.state : "empty"}
      className="chrome-card home-anchor mt-4 scroll-mt-8 p-5"
      aria-label={copy.title}
    >
      <p className="eyebrow eyebrow-gold">
        {next ? (next.state === "tonight" ? copy.tonight : copy.nextUp) : copy.title}
      </p>
      {next ? (
        <>
          <h2 className="chrome-title mt-2 break-words text-3xl leading-tight [overflow-wrap:anywhere] sm:text-4xl">
            <SansDigits text={next.name} />
          </h2>
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
            <bdi>{formatEventDate(new Date(next.date), lang)}</bdi>
            {next.venueName ? (
              <>
                {" · "}
                <bdi>{next.venueName}</bdi>
              </>
            ) : null}
            {next.counts ? (
              <>
                {" · "}
                {copy.confirmedOf
                  .replace("{confirmed}", String(next.counts.confirmed))
                  .replace("{invited}", String(next.counts.invited))}
              </>
            ) : null}
          </p>
        </>
      ) : (
        <>
          <h2 className="chrome-title mt-2 text-3xl leading-tight sm:text-4xl">
            {copy.emptyTitle}
          </h2>
          <p className="chrome-ink-2 mt-1 max-w-xl text-sm leading-relaxed">
            {copy.emptyWhat}
          </p>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href={stepHref}
          data-today-next-step={step.kind}
          className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold"
        >
          {stepLabel}
        </Link>
        {!next && (
          /* P1-D: the sample is the quiet second look — the vivid
             create above is the one next step (no second card). */
          <Link
            href={localizedHref("/templates/sample/wedding", lang)}
            className="quiet-link inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4"
          >
            {EMPTY_COPY[lang].occasionsSample}
          </Link>
        )}
        {step.need && step.need.eventId !== next?.id && (
          /* The gold step may act on a different occasion than
             the hero's next one — name it, or the tap lands
             somewhere the organizer did not expect. */
          <span data-today-step-event className="chrome-ink-2 text-sm font-semibold">
            <bdi>{step.need.eventName}</bdi>
          </span>
        )}
        {next && (
          <Link
            href="/studio"
            className="quiet-link inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4"
          >
            {newOccasionLabel}
          </Link>
        )}
      </div>
    </section>
  );
}
