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
  /** Host focal point (percents); absent = centre crop. */
  focalX?: number;
  focalY?: number;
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
  | "gallery"
  | "details"
  | "gifts";

import { hallRecord } from "@/lib/shared/hall-identity";
import { normalizeHttpsUrl } from "@/lib/shared/input-normalize";
import { resolveSectionOrder } from "@/lib/shared/invitation-editor";
import type { EditorSectionId } from "@/lib/shared/wedding-film";
import {
  weddingWorldForDesignId,
  type WeddingWorldId,
} from "@/lib/shared/wedding-design";
import type { GuestDesign } from "@/lib/shared/guest-design";

export interface CeremonyFacts {
  photoCount: number;
  programmeCount: number;
  hasVenue: boolean;
  hasStory: boolean;
  /** Host-typed place words without a venue record still make a
   *  location chapter (the no-hall wedding's garden, home, beach). */
  hasLocationNote?: boolean;
  hasDetails?: boolean;
  hasGifts?: boolean;
  /** Countdown only while the day is still ahead. */
  countdownLive: boolean;
}

/** Which sections render, in the couple's order. The hero always
 *  does; everything else exists only when its data does AND the
 *  couple did not remove it in the editor (hidden = no ghost).
 *  Legacy showCountdown/showMap=false hide the same way. */
export function ceremonySections(
  facts: CeremonyFacts,
  prefs?: {
    sectionOrder?: EditorSectionId[];
    hiddenSections?: EditorSectionId[];
    showCountdown?: boolean;
    showMap?: boolean;
  },
): CeremonySection[] {
  const hidden = new Set(prefs?.hiddenSections ?? []);
  if (prefs?.showCountdown === false) hidden.add("countdown");
  if (prefs?.showMap === false) hidden.add("location");
  const present = new Set<CeremonySection>();
  if (facts.countdownLive) present.add("countdown");
  if (facts.programmeCount > 0) present.add("programme");
  if (facts.hasVenue || facts.hasLocationNote) present.add("location");
  if (facts.hasStory) present.add("story");
  if (facts.hasDetails) present.add("details");
  if (facts.hasGifts) present.add("gifts");
  // The first photo is the hero portrait; the gallery is the rest.
  if (facts.photoCount > 1) present.add("gallery");
  const ordered = resolveSectionOrder(prefs?.sectionOrder)
    .filter((id) => present.has(id as CeremonySection) && !hidden.has(id))
    .map((id) => id as CeremonySection);
  return ["hero", ...ordered];
}

/** Directions, in trust order: the host's own maps link, then the
 *  place exactly as the host typed it for the map (mapQuery), then
 *  — only for a real custom venue — a search for its name + city.
 *  Built-in/sample halls are fictional: searching their name lands
 *  on a different real place (the wrong-map bug, 2026-12-15), so
 *  they get NO search fallback; the host adds a link or place name
 *  in the editor and the button appears. Never an invented address. */
export function ceremonyDirectionsUrl(input: {
  mapsUrl?: string | null;
  mapQuery?: string | null;
  venueId?: string | null;
  venueName?: string | null;
  venueCity?: string | null;
}): string | null {
  // Legacy rows may hold a bare/http link saved before save-time
  // normalization; normalize on read, refuse non-web schemes.
  const own = input.mapsUrl ? normalizeHttpsUrl(input.mapsUrl) : null;
  if (own) return own;
  const place = input.mapQuery?.trim();
  if (place) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;
  }
  if (input.venueId && hallRecord(input.venueId)) return null;
  const query = [input.venueName, input.venueCity]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
  if (!query) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

/** Ticket directions (Design43 lane C): the SAME trust order as the
 *  ceremony, plus the host's own visibility choice — a hidden
 *  location section (showMap off / location removed in the editor)
 *  means no directions on the ticket either. Absent feed fields
 *  (feed not loaded / fetch failed) fall back to the venue rule
 *  alone, exactly as the ceremony renders without rich data. */
export function ticketDirectionsUrl(input: {
  mapsUrl?: string | null;
  mapQuery?: string | null;
  showMap?: boolean;
  hiddenSections?: readonly string[];
  venueId?: string | null;
  venueName?: string | null;
  venueCity?: string | null;
}): string | null {
  if (input.showMap === false) return null;
  if (input.hiddenSections?.includes("location")) return null;
  return ceremonyDirectionsUrl(input);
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

/**
 * ONE date format on every guest surface (Product41 Lane B):
 * sealed cover, opened hero, occasion worlds and the sample all
 * read the same full line — weekday, day, month, year — so the
 * date never changes shape when the seal opens (the wedding hero
 * used to drop the year the cover had just shown). Time rides
 * beside it via formatEventTime, never inside this string.
 */
export function formatCeremonyDate(date: Date, locale: string): string {
  return date.toLocaleDateString(locale, {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

/** Return visits skip the opening (research: land on names/date/
 *  RSVP, never replay the film). One marker per event, this browser. */
export function ceremonyOpenedKey(eventId: string): string {
  return `ceremony-opened:${eventId}`;
}

/* ---- Invite35 wedding worlds ----------------------------------
 * World resolution + the quiet countdown line. The world is
 * presentation vocabulary (material, ritual, composition); it
 * never gates a capability — sections still exist only when
 * their data does. */

export type { WeddingWorldId };

/**
 * Which world the ceremony renders. The couple's designId is the
 * truth; a confirmed GuestDesign without an id (agent pattern)
 * maps by its exact catalogue shape combo, anything else opens
 * in the house world (Linen Letter) dressed in its own theme —
 * never a crash, never a recoloured skeleton pretending.
 */
export function weddingWorldFor(
  designId: string | null | undefined,
  design?: GuestDesign | null,
): WeddingWorldId {
  if (designId) return weddingWorldForDesignId(designId);
  const shape = design?.shape;
  if (!shape) return "linen";
  if (shape.motif === "winter" || shape.layout === "night-arch") return "winter";
  if (shape.layout === "letter-column" && shape.motif === "botanical") return "kosha";
  if (shape.layout === "editorial-grid" && shape.motif === "line") return "dusk-bank";
  return "linen";
}

export interface CountdownTilesParts {
  days: number;
  hours: number;
  minutes: number;
}

/**
 * The countdown as one quiet line (Invite35 research: a line,
 * not dashboard tiles). Null once the day has begun or the date
 * is invalid — the section then simply does not exist.
 */
export function countdownTilesParts(
  eventDateIso: string,
  now: Date,
): CountdownTilesParts | null {
  const diff = Date.parse(eventDateIso) - now.getTime();
  if (!Number.isFinite(diff) || diff <= 0) return null;
  const minutes = Math.floor(diff / 60_000);
  return {
    days: Math.floor(minutes / (24 * 60)),
    hours: Math.floor((minutes % (24 * 60)) / 60),
    minutes: minutes % 60,
  };
}
