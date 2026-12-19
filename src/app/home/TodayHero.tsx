import Link from "next/link";
import { formatEventDate, type Lang } from "@/lib/i18n";
import { SansDigits } from "@/components/ui";
import { TODAY_COPY, type TodayModel } from "./today-model";

/**
 * Shape S5 — the Today hero: the one distinct element on the
 * signed-in home. Tonight/next occasion is the hero (emotion
 * before features: whose night, how full, what needs you), one
 * gold next step from the ranked model, prepared-and-waiting
 * named only when something truly waits. 60-30-10: calm chrome
 * ground, occasion ink, gold on the step (and tonight) only.
 * Catalogue, halls and business tools live below occasions in
 * their rooms — never in this first screen.
 */
export default function TodayHero({
  today,
  lang,
  newOccasionLabel,
}: {
  today: TodayModel;
  lang: Lang;
  newOccasionLabel: string;
}) {
  const copy = TODAY_COPY[lang];
  const { next, step } = today;
  const stepHref =
    step.kind === "prepared"
      ? "/prepared#waiting"
      : step.kind === "create"
        ? "/studio"
        : step.need
          ? `/events/${step.need.eventId}${step.kind === "deadline" ? "#meals" : "#non-responders"}`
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
      className="chrome-card home-anchor mt-6 scroll-mt-8 p-5"
      aria-label={copy.title}
    >
      <p className="eyebrow eyebrow-gold">
        {next ? (next.state === "tonight" ? copy.tonight : copy.nextUp) : copy.title}
      </p>
      {next ? (
        <>
          <h2 className="font-serif mt-2 break-words text-3xl font-semibold leading-tight [overflow-wrap:anywhere]">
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
          <h2 className="font-serif mt-2 text-3xl font-semibold leading-tight">
            {copy.emptyTitle}
          </h2>
          <p className="chrome-ink-2 mt-1 max-w-xl text-sm leading-relaxed">
            {copy.emptyWhat}
          </p>
        </>
      )}

      {today.needsPeople > 0 ? (
        <p data-today-needs className="mt-3 text-sm font-semibold">
          {today.needsPeople === 1
            ? copy.needsSummaryOne
            : copy.needsSummary.replace("{count}", String(today.needsPeople))}
        </p>
      ) : next ? (
        <p className="chrome-ink-2 mt-3 text-sm">{copy.allClear}</p>
      ) : null}

      {today.preparedWaiting !== null && (
        <p data-today-prepared className="mt-1 text-sm leading-relaxed">
          <span className="font-semibold">
            {today.preparedWaiting === 1
              ? copy.preparedWaitingOne
              : copy.preparedWaiting.replace(
                  "{count}",
                  String(today.preparedWaiting),
                )}
          </span>{" "}
          <span className="chrome-ink-2">{copy.preparedWhat}</span>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href={stepHref}
          data-today-next-step={step.kind}
          className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {stepLabel}
        </Link>
        {next && (
          <Link
            href="/studio"
            className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-semibold"
          >
            {newOccasionLabel}
          </Link>
        )}
      </div>
    </section>
  );
}
