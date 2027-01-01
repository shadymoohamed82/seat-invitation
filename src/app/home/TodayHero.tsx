import Link from "next/link";
import { formatEventDate, type Lang } from "@/lib/i18n";
import { SansDigits } from "@/components/ui";
import type { TodayModel } from "./today-model";
import type { Dict } from "@/lib/i18n-core";
import { EMPTY_COPY } from "@/lib/help-journeys";
import { localizedHref } from "@/lib/shared/public-lang";
import cmd from "@/components/organizer/command-center.module.css";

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
/* Counter copy, local EN/AR parity with true Arabic plurals
   (1 شخص / 2 شخصين / 3-10 أشخاص / 11+ شخص; same for حاجة). */
const arCount = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n <= 10 ? few : many;
const COUNTER_COPY = {
  en: {
    needs: (n: number) => (n === 1 ? "person needs you" : "people need you"),
    prepared: (n: number) =>
      `${n === 1 ? "prepared item" : "prepared items"} waiting for your approval — nothing sends itself`,
  },
  ar: {
    needs: (n: number) =>
      `${arCount(n, "شخص", "شخصين", "أشخاص", "شخص")} محتاج${n === 2 ? "ين" : n >= 3 && n <= 10 ? "ين" : ""} قرارك`,
    prepared: (n: number) =>
      `${arCount(n, "حاجة", "حاجتين", "حاجات", "حاجة")} جاهزة ومستنية موافقتك — مفيش حاجة بتتبعت لوحدها`,
  },
} as const;

export default function TodayHero({
  today,
  lang,
  dict,
}: {
  today: TodayModel;
  lang: Lang;
  dict: Dict;
}) {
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
      ? dict.todayStepApprovals
      : step.kind === "prepared"
        ? dict.todayReviewPrepared
        : step.kind === "nonResponders"
          ? dict.todayStepNonResponders
          : step.kind === "deadline"
            ? dict.todayStepDeadline
            : step.kind === "create"
              ? dict.todayStepCreate
              : dict.todayStepOpenNext;

  return (
    <section
      data-today-hero={next ? next.state : "empty"}
      className="home-anchor mt-4 scroll-mt-8 border-b pb-5" data-work-verdict-block
      aria-label={dict.todayTitle}
    >
      <p className="eyebrow">
        {next ? (next.state === "tonight" ? dict.todayTonight : dict.todayNextUp) : dict.todayTitle}
      </p>
      {next ? (
        <>
          <h2 data-work-verdict className="chrome-title mt-2 break-words [overflow-wrap:anywhere]">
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
                {dict.todayConfirmedOf
                  .replace("{confirmed}", String(next.counts.confirmed))
                  .replace("{invited}", String(next.counts.invited))}
              </>
            ) : null}
          </p>
        </>
      ) : (
        <>
          <h2 data-work-verdict className="chrome-title mt-2">
            {dict.todayEmptyTitle}
          </h2>
          <p className="chrome-ink-2 mt-1 max-w-xl text-sm leading-relaxed">
            {dict.todayEmptyWhat}
          </p>
        </>
      )}

      {/* Command counters with units: people who need the
          organizer, and prepared items waiting for their approval
          (reminders/proposals are prepared, never auto-sent —
          the organizer approves the exact thing first). Zero
          segments are absent, never a wall of zeros. */}
      {(today.needsPeople > 0 || (today.preparedWaiting ?? 0) > 0) && (
        <div data-command-counters className={cmd.counters}>
          {today.needsPeople > 0 && (
            <p className={cmd.counter}>
              <b>{today.needsPeople}</b>
              <span>{COUNTER_COPY[lang].needs(today.needsPeople)}</span>
            </p>
          )}
          {(today.preparedWaiting ?? 0) > 0 && (
            <p className={cmd.counter}>
              <b>{today.preparedWaiting}</b>
              <span>{COUNTER_COPY[lang].prepared(today.preparedWaiting ?? 0)}</span>
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href={stepHref}
          data-today-next-step={step.kind}
          className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold"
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
      </div>
    </section>
  );
}
