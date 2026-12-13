/**
 * Hall asset — pure shared leaf (Wave 3 Slice 3, My halls).
 *
 * Client-safe shapes + rules for the versioned hall asset, shared by
 * the server feature (src/features/halls), the /home gallery and the
 * standalone builder. No server imports (1d lesson: a leaf a client
 * component needs lives in shared, never behind a server barrel).
 *
 * Laws (atlas W3-03/W3-04, wedding/host/hall design §HO):
 * - hall = versioned asset; event = pinned snapshot. Editing inserts
 *   a new setup version; nothing here ever rewrites a version.
 * - the calendar warns, the owner decides: a same-day conflict is a
 *   named warning, never a block.
 * - defaults inherit visibly: event override > hall default >
 *   organizer default > preset > built-in. This slice stores the
 *   hall level; the door PIN is NEVER a hall default (per-event
 *   credential, templates never-carry rule).
 */
import type { TableSpec } from "@/lib/types";

/** Per-hall defaults for new events in this hall. All optional:
 * absent = no hall opinion, the next precedence level decides. */
export interface HallDefaults {
  mealOptions?: string[];
  mealOptionsAr?: string[];
  doorMode?: "qr" | "name-list";
  linkMode?: "private" | "general";
  pickMode?: "instant" | "approval";
}

export interface HallSetupVersionSummary {
  id: string;
  versionNo: number;
  capacity: number;
  createdAt: string;
}

export interface HallSetupSummary {
  id: string;
  name: string;
  isDefault: boolean;
  latestVersion: HallSetupVersionSummary;
  versions: HallSetupVersionSummary[];
}

/** One hall card / list row: photo, capacity, setups, past nights. */
export interface HallSummary {
  id: string;
  name: string;
  nameAr: string | null;
  city: string;
  photoUrl: string | null;
  capacity: number;
  setups: HallSetupSummary[];
  pastNights: number;
  nextNight: { eventId: string; name: string; date: string } | null;
  defaults: HallDefaults;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Capacity is computed from the twin the guest picks seats in —
 * never a marketing number typed once (design Idea 3). */
export function layoutCapacity(layout: TableSpec[]): number {
  return layout.reduce((n, t) => n + t.seats, 0);
}

/** The hall's name in the reader's language; host-typed data shows
 * the matching translation where one exists (language purity rule). */
export function hallDisplayName(
  hall: { name: string; nameAr: string | null },
  lang: "en" | "ar",
): string {
  return lang === "ar" && hall.nameAr?.trim() ? hall.nameAr : hall.name;
}

/** Calendar day key of an event date value (YYYY-MM-DD prefix). */
export function hallDayKey(date: string): string {
  return date.slice(0, 10);
}

/**
 * Same-day conflicts for a hall calendar check: events already
 * pinned to this hall on the requested calendar day. Pure so the
 * server check and the builder's inline warning agree on one rule.
 */
export function sameDayConflicts<T extends { date: string }>(
  events: T[],
  date: string,
): T[] {
  const day = hallDayKey(date);
  return events.filter((e) => hallDayKey(e.date) === day);
}
