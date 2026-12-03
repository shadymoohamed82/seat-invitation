"use client";

/**
 * Guest journey, step 4 — the QR entry card.
 * QR + entry code + guest name + seat + meal + date, and Add to
 * Calendar (Google + .ics). The card is white, so its text is always
 * dark ink — on a dark theme the event ink is light cream, which
 * would be unreadable on white (v1.2: the cinema theme caught this).
 */
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { googleCalendarUrl } from "@/lib/calendar";
import { formatEventDate, formatEventTime, mealDisplayName } from "@/lib/i18n";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";

export default function EntryCard({
  guest,
  event,
  venue,
  theme,
  seatsSummary,
  qrUrl,
  token,
  onChangeSeat,
  onChangeMeal,
}: {
  guest: Guest;
  event: Event;
  venue: Venue;
  theme: VenueTheme;
  seatsSummary: string;
  qrUrl: string | null;
  token: string;
  /** v2.6 (P0-3): a confirmed guest changes seat/meal before the
      freeze — after it, the server refuses with a reason. */
  onChangeSeat?: () => void;
  onChangeMeal?: () => void;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const dateStr = formatEventDate(date, lang);
  const timeStr = formatEventTime(date, lang);

  return (
    <section className="rise mt-4 text-center">
      <p className="eyebrow" style={{ color: theme.gold }}>
        {dict.youAreIn}
      </p>
      <h2 className="font-script mt-2 text-6xl leading-tight">{dict.seeYouThere}</h2>
      <div
        className="entry-ticket mx-auto mt-6 max-w-sm rounded-3xl border-2 p-6 shadow-xl"
        style={{ borderColor: `${theme.gold}66`, color: "#2A1D13" }}
      >
        {qrUrl ? (
          <img src={qrUrl} alt={dict.entryCode} className="mx-auto h-56 w-56" />
        ) : (
          <p className="py-24 text-sm opacity-60">{dict.loading}</p>
        )}
        <p className="mt-4 font-mono text-2xl font-bold tracking-[0.2em]" dir="ltr">
          {guest.entryCode}
        </p>
        <p className="mt-4 font-serif text-xl font-semibold">
          <SansDigits text={guest.name} />
        </p>
        <p className="mt-2 text-sm opacity-80">{seatsSummary}</p>
        {/* v2.5 (B): the date + time line is bidi-isolated, like the
            invitation — in Arabic the time used to land in the wrong
            place. */}
        <p className="mt-2 text-sm opacity-70">
          <bdi>{dateStr}</bdi> · <span dir="ltr">{timeStr}</span>
        </p>
        {guest.meal && (
          <p className="mt-2 text-sm font-semibold">
            {mealDisplayName(event.mealOptions, event.mealOptionsAr, guest.meal, lang)}
          </p>
        )}
      </div>
      <p className="mt-4 text-sm opacity-70">{dict.showAtDoor}</p>
      {(onChangeSeat || onChangeMeal) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {onChangeSeat && (
            <button
              type="button"
              onClick={onChangeSeat}
              className="rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: `${theme.gold}88` }}
            >
              {dict.changeMySeat}
            </button>
          )}
          {onChangeMeal && (
            <button
              type="button"
              onClick={onChangeMeal}
              className="rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: `${theme.gold}88` }}
            >
              {dict.changeMyMeal}
            </button>
          )}
        </div>
      )}
      <div className="mt-6 space-y-2">
        <a
          href={googleCalendarUrl(event, venue, guest, seatsSummary, lang)}
          target="_blank"
          rel="noreferrer"
          className="btn-gold block rounded-full px-6 py-3.5 text-sm font-bold"
        >
          {dict.addToCalendarGoogle}
        </a>
        <a
          href={`/api/invite/${token}/ics`}
          download
          className="block rounded-full border px-6 py-3.5 text-sm font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {/* v2.5 (B): ".ics" rides in its own LTR span — at the end
              of the Arabic label it used to render as "ics.". */}
          {dict.addToCalendarFile.split(".ics")[0]}
          <span dir="ltr">.ics</span>
        </a>
      </div>
    </section>
  );
}
