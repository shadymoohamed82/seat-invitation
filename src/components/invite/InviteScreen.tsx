"use client";

/**
 * Guest journey, step 1 — the cinematic invitation.
 * Monogram seal, script event name, guest name, date/time, venue, the
 * host's welcome text when set. An assigned (VIP) guest sees their
 * reserved seat here and goes straight to confirmation; everyone else
 * goes to the hall map.
 */
import { useLang } from "@/components/LanguageProvider";
import { venueCity, venueName } from "@/lib/i18n";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";

export default function InviteScreen({
  event,
  venue,
  guest,
  seatsSummary,
  theme,
  busy,
  onChooseSeat,
  onDecline,
}: {
  event: Event;
  venue: Venue;
  guest: Guest;
  /** e.g. "T-03 · 4" or "Row C · Seat 12" — the VIP's reserved seat. */
  seatsSummary: string;
  theme: VenueTheme;
  busy: boolean;
  onChooseSeat: () => void;
  onDecline: () => void;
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
      {/* Monogram seal */}
      <div
        className="mx-auto -mt-8 flex h-16 w-16 items-center justify-center rounded-full border-2 font-serif text-3xl font-bold shadow-lg"
        style={{
          borderColor: theme.gold,
          background: theme.bg,
          color: theme.gold,
        }}
      >
        {event.name.charAt(0).toUpperCase()}
      </div>
      <p className="eyebrow mt-6" style={{ color: theme.gold }}>
        {dict.cordiallyInvited}
      </p>
      <h1 className="font-script mt-3 text-6xl leading-tight" style={{ color: theme.ink }}>
        {event.name}
      </h1>
      <div className="divider-diamond mx-auto mt-6 max-w-xs">
        <span className="text-xs" style={{ color: theme.gold }}>
          ◆
        </span>
      </div>
      <p className="mt-6 font-serif text-2xl font-semibold">{guest.name}</p>
      {event.inviteText && (
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed opacity-80">
          {event.inviteText}
        </p>
      )}
      <p className="mt-2 text-sm tracking-wide opacity-80">
        {dateStr} · <span dir="ltr">{timeStr}</span>
      </p>
      <p className="mt-1 text-sm opacity-70">
        {venueName(venue, lang)} · {venueCity(venue, lang)}
      </p>
      {guest.mode === "assigned" && seatsSummary ? (
        <div className="mt-6 rounded-2xl border p-4" style={{ borderColor: `${theme.gold}66` }}>
          <p className="font-semibold">{dict.yourReservedSeat}</p>
          <p className="mt-1 text-sm opacity-80">
            {seatsSummary} — {dict.confirmMealOnly}
          </p>
        </div>
      ) : null}
      <button
        type="button"
        onClick={onChooseSeat}
        className="btn-gold mt-8 w-full rounded-full px-6 py-4 text-base font-bold tracking-wide"
      >
        {guest.mode === "assigned" ? dict.confirmYourSeat : dict.chooseYourSeat}
      </button>
      <button
        type="button"
        onClick={onDecline}
        disabled={busy}
        className="mt-4 text-sm underline opacity-70"
      >
        {dict.cantMakeIt}
      </button>
    </section>
  );
}
