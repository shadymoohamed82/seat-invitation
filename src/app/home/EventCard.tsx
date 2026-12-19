import Link from "next/link";
import { formatEventTime, type Dict, type Lang } from "@/lib/i18n";
import { homeReadiness, type HomeEvent, type HomeVenueMap } from "./organizer-home";
import { SeatMap } from "@/components/SeatMap";
import { SansDigits } from "@/components/ui";
import { expandTablePreviews } from "@/lib/shared/table-preview";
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
 * Step 7 (integration round, F P3): the card carries its visual
 * identity — the mini twin map (the compact SeatMap preview from
 * StepLook, looked up by venue id in the page's scoped venue
 * map; a seatless event, or an event whose venue row is gone,
 * shows no map) above the name, and the invitation-style date
 * numeral (InviteScreen's masthead block at card scale: a giant
 * gold numeral beside the stacked month / weekday + time / venue)
 * in place of the old one-line date. Same information, arranged
 * as a masthead — the numeral itself is locale-shaped.
 */
export default function EventCard({
  event,
  dict,
  lang,
  venueMaps = {},
  publishHref = null,
  showClientLabel = true,
}: {
  event: HomeEvent;
  dict: Dict;
  lang: Lang;
  /** Persona-true /home: the client-label editor is a business
   * tool — the couple/family home never shows it. The label data
   * is untouched either way; the business view edits it as before. */
  showClientLabel?: boolean;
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
      ? { background: "var(--event-tonight-bg)", color: "var(--brand-paper)", borderColor: "var(--brand-gold)" }
      : event.state === "finished"
        ? { borderColor: "var(--gold-hairline)", opacity: 0.65 }
        : { borderColor: "var(--gold-hairline-solid)" };
  const layout = event.venueId ? venueMaps[event.venueId] : undefined;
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
      className="rounded-3xl border p-5 shadow-sm"
      style={{
        borderColor: event.state === "tonight" ? "var(--brand-gold)" : "var(--gold-hairline)",
      }}
    >
      {layout && (
        <div
          className="mb-4 overflow-hidden rounded-2xl"
          style={{ background: layout.theme.bg }}
        >
          <SeatMap
            tables={expandTablePreviews(layout.tables)}
            theme={layout.theme}
            features={layout.features}
            compact
            showLegend={false}
          />
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-serif min-w-0 break-words text-2xl font-semibold leading-tight [overflow-wrap:anywhere]">
          <SansDigits text={event.name} />
        </h3>
        <span
          className="eyebrow shrink-0 rounded-full border px-3 py-1"
          style={chipStyle}
        >
          {chip}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span
          className="text-4xl font-bold leading-none"
          style={{ color: "var(--chrome-accent-strong)" }}
        >
          {dayNumeral}
        </span>
        <span className="text-start text-[11px] font-semibold uppercase leading-relaxed tracking-wide opacity-80">
          <span className="block">
            <bdi>{monthYear}</bdi>
          </span>
          <span className="block">
            <bdi>{weekday}</bdi> — <span dir="ltr">{timeStr}</span>
          </span>
          <span className="block break-words [overflow-wrap:anywhere]">
            <bdi>{event.venueName ?? dict.homeNoVenue}</bdi>
          </span>
        </span>
      </div>
      {showClientLabel && (
        <ClientLabelEditor
          eventId={event.id}
          initialLabel={event.clientLabel}
          dict={dict}
        />
      )}
      {event.state !== "finished" && homeReadiness(event.counts) && (
        <p className="mt-1 text-sm font-semibold">
          {/* The next step is a door, not a label: add-guests goes
              to the guests page, waiting/set to the replies group
              on the dashboard — one tap from home to the work. */}
          <Link
            href={
              homeReadiness(event.counts) === "add-guests"
                ? `/events/${event.id}/guests`
                : `/events/${event.id}#place-guests`
            }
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
      {event.counts !== null && (
        <p className="mt-2 text-sm">
          {dict.homeConfirmed.replace("{count}", String(event.counts.confirmed))}
          {" · "}
          {dict.homeArrived.replace("{count}", String(event.counts.arrived))}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {publishHref && (
          <Link
            href={publishHref}
            data-publish-draft
            className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
          >
            {dict.draftOpenButton}
          </Link>
        )}
        <Link
          href={`/events/${event.id}`}
          className={
            publishHref
              ? "inline-block rounded-full border px-5 py-3 text-sm font-semibold"
              : "btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
          }
          style={publishHref ? { borderColor: "var(--gold-hairline-solid)" } : undefined}
        >
          {dict.homeOpen}
        </Link>
        <Link
          href={`/events/${event.id}/duplicate`}
          className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        >
          {event.state === "finished"
            ? dict.homeRepeatNextYear
            : dict.duplicateEvent}
        </Link>
        <Link
          href={`/events/${event.id}/report`}
          className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        >
          {dict.homeReport}
        </Link>
      </div>
    </article>
  );
}
