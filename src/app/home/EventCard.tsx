import Link from "next/link";
import {
  formatEventTime,
  formatPartyPeople,
  type Dict,
  type Lang,
} from "@/lib/i18n";
import { homeReadiness, type HomeEvent, type HomeVenueMap } from "./organizer-home";
import { SansDigits } from "@/components/ui";
import ClientLabelEditor from "./ClientLabelEditor";

/**
 * One Direction B event card (Phase 4, O2): name, date, venue,
 * status chip, honest counts, Open + Duplicate.
 *
 * The chip: Upcoming (bordered), Tonight (filled gold — it is
 * tonight), Finished (muted). The counts line renders ONLY when
 * the counts were freshly loaded (counts !== null) — a card whose
 * stats could not be read shows date/status only, never a stale
 * number.
 *
 * Quick actions reuse the existing flows, never a rebuild: Open
 * goes to the dashboard (the session cookie resolves the account
 * owner — no host secret needed in the tab), Duplicate goes to the
 * existing duplicate form (same authorisation, same never-carry
 * rules). No ?host= anywhere on this page.
 *
 * Design transformation B: no mini hall map and no giant gold
 * date numeral on every card — name, one quiet date line (ink,
 * never gold-as-text), the confirmed-people line with its unit,
 * and the next step as a door. Gold is spent once, on publish;
 * Open is a bordered step, the rest quiet. The nearest occasion
 * (isNext) says its count and next step once, in TodayHero.
 */
export default function EventCard({
  event,
  dict,
  lang,
  venueMaps = {},
  publishHref = null,
  showClientLabel = true,
  isNext = false,
}: {
  event: HomeEvent;
  dict: Dict;
  lang: Lang;
  /** Persona-true /home: the client-label editor is a business
   * tool — the couple/family home never shows it. The label data
   * is untouched either way; the business view edits it as before. */
  showClientLabel?: boolean;
  /** Cohesion22: the nearest occasion's count + next step already
   * lead in TodayHero — its card does not say them a second time. */
  isNext?: boolean;
  /** Market journey: draft publish entry (flag on + draft), else
   * null — the card is unchanged while the funnel is off. */
  publishHref?: string | null;
  /** Scoped venue maps, built by the page for its own events'
   * venue ids only (see organizer-home HomeVenueMap). */
  venueMaps?: Record<string, HomeVenueMap>;
}) {
  const chip =
    event.state === "tonight"
      ? dict.homeChipTonight
      : event.state === "finished"
        ? dict.homeChipFinished
        : dict.homeChipUpcoming;
  const chipStyle =
    event.state === "tonight"
      ? { background: "var(--vivid)", color: "var(--vivid-ink)", borderColor: "var(--vivid)" }
      : event.state === "finished"
        ? { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))", color: "var(--chrome-ink-2)" }
        : { borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" };
  void venueMaps;
  const date = new Date(event.date);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const dayNumeral = date.toLocaleDateString(locale, { day: "numeric" });
  const monthYear = date.toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  const weekday = date.toLocaleDateString(locale, { weekday: "long" });
  const timeStr = formatEventTime(date, lang);

  return (
    <article
      className="rounded-2xl border p-5"
      style={{
        borderColor: event.state === "tonight" ? "var(--vivid)" : "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="chrome-title min-w-0 break-words text-xl leading-tight [overflow-wrap:anywhere]">
          <SansDigits text={event.name} />
        </h3>
        <span
          className="eyebrow shrink-0 rounded-full border px-3 py-1"
          style={chipStyle}
        >
          {chip}
        </span>
      </div>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        <bdi>{weekday} {dayNumeral} {monthYear}</bdi>
        {" · "}
        <span dir="ltr">{timeStr}</span>
        {event.venueName ? <>{" · "}<bdi>{event.venueName}</bdi></> : null}
      </p>
      {showClientLabel && (
        <ClientLabelEditor
          eventId={event.id}
          initialLabel={event.clientLabel}
          dict={dict}
        />
      )}
      {!isNext && event.state !== "finished" && homeReadiness(event.counts) && (
        <p className="mt-1 text-sm font-semibold">
          {/* The next step is a door, not a label: add-guests goes
              to the guests page, waiting/set to the replies group
              on the dashboard — one tap from home to the work. */}
          <Link
            href={`/events/${event.id}#place-guests`}
            data-home-next-step
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {homeReadiness(event.counts) === "add-guests"
              ? dict.homeReadyNoGuests
              : homeReadiness(event.counts) === "waiting"
                ? dict.homeReadyWaiting
                : dict.homeReadySet}
          </Link>
        </p>
      )}
      {!isNext && event.counts !== null && (
        <p className="mt-2 text-sm">
          {lang === "ar"
            ? `${formatPartyPeople(event.counts.confirmed, lang)} أكّدوا الحضور`
            : `${formatPartyPeople(event.counts.confirmed, lang)} confirmed`}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {publishHref && (
          <Link
            href={publishHref}
            data-publish-draft
            className="btn-primary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold"
          >
            {dict.draftOpenButton}
          </Link>
        )}
        {/* Crowding diet: gold is Today/publish, not every card.
            Open stays a clear bordered step; the rest quiet. */}
        <Link
          href={`/events/${event.id}`}
          className="btn-secondary inline-flex min-h-11 items-center rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        >
          {dict.homeOpen}
        </Link>
        {event.state === "finished" && (
          <Link
            href={`/events/${event.id}/report`}
            className="quiet-link inline-flex min-h-11 items-center px-2 text-sm font-semibold"
          >
            {dict.homeReport}
          </Link>
        )}
        <Link
          href={`/events/${event.id}/duplicate`}
          className="quiet-link inline-flex min-h-11 items-center px-2 text-sm font-semibold"
        >
          {event.state === "finished"
            ? dict.homeRepeatNextYear
            : dict.duplicateEvent}
        </Link>
      </div>
    </article>
  );
}
