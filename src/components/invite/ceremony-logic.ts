/**
 * Wedding ceremony — pure presentation rules (slice A, 2026-12-15).
 *
 * Research-derived order (invitation-ceremony-research-20261215):
 * sealed object with the couple's names before the tap → reveal →
 * names/date hero → countdown + add-to-calendar → programme lines
 * (each its own time, each its own map button when it has one) →
 * location/map → gallery → RSVP. Optional sections are invisible
 * when the host added nothing: no ghost programme, no empty photo
 * shell, no music pill without a chosen track. Capability follows
 * data; only the presentation vocabulary follows the wedding label.
 */

export interface CeremonyPhoto {
  src: string;
  caption?: string;
}

export interface CeremonyProgrammeItem {
  time: string;
  label: string;
  /** This moment's own directions link, when it happens elsewhere
   *  (katb kitab at the mosque, then the hall). Absent = no button. */
  mapsUrl?: string;
}

export type CeremonySection =
  | "hero"
  | "countdown"
  | "programme"
  | "location"
  | "story"
  | "gallery";

export interface CeremonyFacts {
  photoCount: number;
  programmeCount: number;
  hasVenue: boolean;
  hasStory: boolean;
  /** Countdown only while the day is still ahead. */
  countdownLive: boolean;
}

/** Which sections render, in ceremony order. The hero always does;
 *  everything else exists only when its data does. */
export function ceremonySections(facts: CeremonyFacts): CeremonySection[] {
  const sections: CeremonySection[] = ["hero"];
  if (facts.countdownLive) sections.push("countdown");
  if (facts.programmeCount > 0) sections.push("programme");
  if (facts.hasVenue) sections.push("location");
  if (facts.hasStory) sections.push("story");
  // The first photo is the hero portrait; the gallery is the rest.
  if (facts.photoCount > 1) sections.push("gallery");
  return sections;
}

/** Directions: the host's own maps link wins; otherwise a native-maps
 *  search for the real venue name + city. Never an invented address. */
export function ceremonyDirectionsUrl(input: {
  mapsUrl?: string | null;
  venueName?: string | null;
  venueCity?: string | null;
}): string | null {
  const own = input.mapsUrl?.trim();
  if (own && own.startsWith("https://")) return own;
  const query = [input.venueName, input.venueCity]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Add-to-calendar (Google template) from the event's own facts —
 *  the countdown's pair, before any RSVP exists. `startUtcIso` is
 *  the caller-converted instant; three hours, as the entry card. */
export function ceremonyCalendarUrl(input: {
  name: string;
  startUtcIso: string;
  location?: string | null;
}): string | null {
  const start = new Date(input.startUtcIso);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: input.name,
    dates: `${fmt(start)}/${fmt(end)}`,
  });
  if (input.location?.trim()) params.set("location", input.location.trim());
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Return visits skip the opening (research: land on names/date/
 *  RSVP, never replay the film). One marker per event, this browser. */
export function ceremonyOpenedKey(eventId: string): string {
  return `ceremony-opened:${eventId}`;
}
