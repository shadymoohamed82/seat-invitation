"use client";

/**
 * Guest journey, step 4 — the QR entry card.
 * QR + entry code + guest name + seat + meal + date, and Add to
 * Calendar (Google + .ics). The card is white, so its text is always
 * dark ink — on a dark theme the event ink is light cream, which
 * would be unreadable on white (v1.2: the cinema theme caught this).
 */
import { useLang } from "@/components/LanguageProvider";
import { googleCalendarUrl } from "@/lib/calendar";
import { mealDisplayName } from "@/lib/i18n";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";

export default function EntryCard({
  guest,
  event,
  venue,
  theme,
  seatsSummary,
  qrUrl,
  token,
}: {
  guest: Guest;
  event: Event;
  venue: Venue;
  theme: VenueTheme;
  seatsSummary: string;
  qrUrl: string | null;
  token: string;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const dateStr = date.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const timeStr = date.toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <section className="rise mt-4 text-center">
      <p className="eyebrow" style={{ color: theme.gold }}>
        {dict.youAreIn}
      </p>
      <h2 className="font-script mt-2 text-5xl leading-tight">{dict.seeYouThere}</h2>
      <div
        className="mx-auto mt-6 max-w-sm rounded-3xl border bg-white p-6 shadow-lg"
        style={{ borderColor: `${theme.gold}66`, color: "#2A1D13" }}
      >
        {qrUrl ? (
          <img src={qrUrl} alt={dict.entryCode} className="mx-auto h-56 w-56" />
        ) : (
          <p className="py-24 text-sm opacity-60">{dict.loading}</p>
        )}
        <p className="mt-3 font-mono text-2xl font-bold tracking-[0.2em]" dir="ltr">
          {guest.entryCode}
        </p>
        <p className="mt-3 font-serif text-xl font-semibold">{guest.name}</p>
        <p className="mt-1 text-sm opacity-80">{seatsSummary}</p>
        <p className="mt-1 text-sm opacity-70">
          {dateStr} · <span dir="ltr">{timeStr}</span>
        </p>
        {guest.meal && (
          <p className="mt-1 text-sm font-semibold">
            {mealDisplayName(event.mealOptions, event.mealOptionsAr, guest.meal, lang)}
          </p>
        )}
      </div>
      <p className="mt-4 text-sm opacity-70">{dict.showAtDoor}</p>
      <div className="mt-6 space-y-2">
        <a
          href={googleCalendarUrl(event, venue, guest, seatsSummary)}
          target="_blank"
          rel="noreferrer"
          className="btn-gold block rounded-full px-6 py-3.5 text-sm font-bold"
        >
          {dict.addToCalendar} — Google
        </a>
        <a
          href={`/api/invite/${token}/ics`}
          download
          className="block rounded-full border px-6 py-3.5 text-sm font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {dict.addToCalendar} — .ics
        </a>
      </div>
    </section>
  );
}
