import Link from "next/link";
import { formatEventDateTime, type Dict, type Lang } from "@/lib/i18n";
import type { HomeEvent } from "@/lib/organizer-home";
import { SansDigits } from "@/components/ui";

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
 */
export default function EventCard({
  event,
  dict,
  lang,
}: {
  event: HomeEvent;
  dict: Dict;
  lang: Lang;
}) {
  const chip =
    event.state === "tonight"
      ? dict.homeChipTonight
      : event.state === "finished"
        ? dict.homeChipFinished
        : dict.homeChipUpcoming;
  const chipStyle =
    event.state === "tonight"
      ? { background: "#1a1a1a", color: "#FAF6EF", borderColor: "#C9A227" }
      : event.state === "finished"
        ? { borderColor: "#C9A22744", opacity: 0.65 }
        : { borderColor: "#C9A22788" };

  return (
    <article
      className="rounded-3xl border p-5 shadow-sm"
      style={{
        borderColor: event.state === "tonight" ? "#C9A227" : "#C9A22744",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-serif min-w-0 text-2xl font-semibold leading-tight">
          <SansDigits text={event.name} />
        </h3>
        <span
          className="eyebrow shrink-0 rounded-full border px-3 py-1"
          style={chipStyle}
        >
          {chip}
        </span>
      </div>
      <p className="mt-1 text-sm opacity-70">
        {event.venueName ?? dict.homeNoVenue}
        {" · "}
        <span className="whitespace-nowrap">
          {formatEventDateTime(new Date(event.date), lang)}
        </span>
      </p>
      {event.counts !== null && (
        <p className="mt-2 text-sm">
          {dict.homeConfirmed.replace("{count}", String(event.counts.confirmed))}
          {" · "}
          {dict.homeArrived.replace("{count}", String(event.counts.arrived))}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          href={`/events/${event.id}`}
          className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {dict.homeOpen}
        </Link>
        <Link
          href={`/events/${event.id}/duplicate`}
          className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "#C9A22788" }}
        >
          {dict.duplicateEvent}
        </Link>
      </div>
    </article>
  );
}
