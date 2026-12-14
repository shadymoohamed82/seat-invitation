/**
 * Calendar files.
 * - Add to Calendar: a Google Calendar template link + a downloadable ICS
 *   file (RFC 5545). Both are generated from the event, never invented.
 * - Pure functions: the venue is passed in by the caller (the page
 *   already has it), so this module never touches the database and is
 *   safe to import from client components.
 * - Language (v1.4): the guest's language. An Arabic guest gets an
 *   Arabic description and venue name; an English guest gets English.
 *   The event name itself is host-entered data and stays as typed,
 *   like everywhere else. Both `lang` and the `dict` for it are passed
 *   in by the caller (S-16) — the dict is NOT looked up here, so this
 *   module stays free of the server i18n entry (see description()).
 */
import type { Event, Guest, Venue } from "./types";
import { venueCity, venueName, type Dict, type Lang } from "./i18n-core";
import { EVENT_TIME_ZONE } from "./shared/days-to-go";
import { isSimpleConfirmation } from "./shared/persona-defaults";

/**
 * The event's timezone. Event dates are entered by the host as LOCAL
 * wall time with no offset ("2027-03-12T19:00:00" means 7pm at the
 * venue), and the product's market is Egypt — so the venue's local
 * time is Africa/Cairo. v2.5 (A5): the .ics used to read that wall
 * time as UTC, so a 7pm dinner became 10pm Cairo in the guest's
 * calendar (19:00Z). The Google link had the same bug in the code —
 * Shady saw it as correct because Google re-interprets template
 * links in the viewer's timezone; the file is now right on its own.
 */
// Defined once in src/lib/shared/days-to-go.ts (the shared
// calendar-day count reads the same venue zone); re-exported here
// so existing calendar imports keep working.
export { EVENT_TIME_ZONE };

/**
 * Convert a wall-time ISO string (no offset) in `timeZone` to the UTC
 * instant it names. Pure Intl, no dependency: format the guess in the
 * zone, measure how far the zone's reading is from the wall time, and
 * shift by that offset (two passes converge even across DST changes).
 */
export function wallTimeToUtcIso(isoLocal: string, timeZone: string): string {
  const m = isoLocal.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/,
  );
  if (!m) return new Date(isoLocal).toISOString();
  const [, y, mo, d, h, mi, s] = m;
  const wallMs = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s ?? "0"),
  );
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = (date: Date) => {
    const p = Object.fromEntries(
      fmt.formatToParts(date).map((x) => [x.type, x.value]),
    ) as Record<string, string>;
    return Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second),
    );
  };
  // First guess: the wall time read as UTC, shifted by the zone offset
  // at that instant; second pass refines across a DST boundary (the
  // offset is always measured at the CURRENT guess, against the guess
  // itself — not against the wall time).
  let guess = new Date(wallMs - (parts(new Date(wallMs)) - wallMs));
  guess = new Date(wallMs - (parts(guess) - guess.getTime()));
  return guess.toISOString();
}

function icsDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
    d.getUTCHours(),
  )}${pad(d.getUTCMinutes())}00Z`;
}

function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/**
 * The description line for the calendar entry. The dict is passed in
 * by the caller (S-16): this module is imported by client components
 * (EntryCard's Google link), so it must not import the server i18n
 * entry — that would re-bundle both dictionaries into the client.
 * The server caller passes getDict(lang); the client caller passes
 * its useLang() dict (the active language, already in hand).
 */
function description(
  event: Event,
  guest: Guest,
  seats: string,
  dict: Dict,
): string {
  // Persona-true (Shady 2026-12-14): confirmation-only wedding —
  // the calendar entry is the simple confirmation too, with no
  // entry code riding along where the guest would guard it.
  if (
    isSimpleConfirmation({
      eventType: event.eventType,
      doorMode: event.doorMode,
      hasSeating: seats.trim() !== "",
      mealCount: event.mealOptions.length,
    })
  ) {
    return `${guest.name} — ${dict.ticketConfirmedSimple}`;
  }
  return `${guest.name} — ${seats}. ${dict.entryCode}: ${guest.entryCode ?? ""}`;
}

function location(venue: Venue | null | undefined, lang: Lang): string {
  return venue ? `${venueName(venue, lang)}, ${venueCity(venue, lang)}` : "";
}

export function buildIcs(
  event: Event,
  venue: Venue | undefined,
  guest: Guest,
  seats: string,
  lang: Lang,
  dict: Dict,
): string {
  // v2.5 (A5): the event date is Cairo wall time — convert it to the
  // UTC instant it names before formatting. A 7pm dinner in March
  // (EET, UTC+2) is 17:00Z, not 19:00Z.
  const start = new Date(wallTimeToUtcIso(event.date, EVENT_TIME_ZONE));
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000); // 3-hour event
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Seat Invitation//EN",
    "BEGIN:VEVENT",
    `UID:${guest.id}@seat-invitation`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(start.toISOString())}`,
    `DTEND:${icsDate(end.toISOString())}`,
    `SUMMARY:${icsEscape(event.name)}`,
    `DESCRIPTION:${icsEscape(description(event, guest, seats, dict))}`,
    `LOCATION:${icsEscape(location(venue, lang))}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function googleCalendarUrl(
  event: Event,
  // Phase 3 (M3): null for a no-hall event — location() already
  // renders "" for a missing venue.
  venue: Venue | null | undefined,
  guest: Guest,
  seats: string,
  lang: Lang,
  dict: Dict,
): string {
  // Same Cairo conversion as the .ics (v2.5, A5): the template link
  // carries UTC instants, so the wall time must be converted first.
  const start = new Date(wallTimeToUtcIso(event.date, EVENT_TIME_ZONE));
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.name,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: description(event, guest, seats, dict),
    location: location(venue, lang),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
