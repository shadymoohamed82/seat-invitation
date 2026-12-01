/**
 * Calendar files.
 * - Add to Calendar: a Google Calendar template link + a downloadable ICS
 *   file (RFC 5545). Both are generated from the event, never invented.
 * - Pure functions: the venue is passed in by the caller (the page
 *   already has it), so this module never touches the database and is
 *   safe to import from client components.
 */
import type { Event, Guest, Venue } from "./types";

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

export function buildIcs(
  event: Event,
  venue: Venue | undefined,
  guest: Guest,
  seats: string,
): string {
  const start = new Date(event.date);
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
    `DESCRIPTION:${icsEscape(`${guest.name} — ${seats}. Entry code: ${guest.entryCode ?? ""}`)}`,
    `LOCATION:${icsEscape(venue ? `${venue.name}, ${venue.city}` : "")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function googleCalendarUrl(
  event: Event,
  venue: Venue | undefined,
  guest: Guest,
  seats: string,
): string {
  const start = new Date(event.date);
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.name,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `${guest.name} — ${seats}. Entry code: ${guest.entryCode ?? ""}`,
    location: venue ? `${venue.name}, ${venue.city}` : "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
