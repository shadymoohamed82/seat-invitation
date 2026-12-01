/**
 * Domain types. The service layer works with these plain objects; the
 * repository functions in db.ts / services map SQLite rows onto them.
 */

export type LinkMode = "private" | "general";
export type SeatStatus = "FREE" | "HELD" | "BOOKED";
export type GuestStatus =
  | "INVITED"
  | "CONFIRMED"
  | "DECLINED"
  | "PENDING_APPROVAL"
  | "ARRIVED";

export interface VenueTheme {
  /** Page background (60%). */
  bg: string;
  /** Card / surface background. */
  surface: string;
  /** Primary text (30%). */
  ink: string;
  /** Muted text. */
  muted: string;
  /** Accent (10%). */
  gold: string;
  goldDeep: string;
  /** Booked-seat colour. */
  burgundy: string;
}

export interface Venue {
  id: string;
  name: string;
  city: string;
  capacity: number;
  /**
   * Optional photo of the venue, provided by the ORGANIZER (uploaded
   * when they set up the event). Local path under /public — never an
   * external URL, never a hardcoded demo photo. `null` means the venue
   * has no photo and the experience is built from its layout data
   * (tables, stage, dance floor, entrance) only.
   */
  photo: string | null;
  tagline: string;
  theme: VenueTheme;
}

export interface Event {
  id: string;
  name: string;
  /** ISO date-time of the event. */
  date: string;
  venueId: string;
  linkMode: LinkMode;
  generalOpen: boolean;
  seatCap: number | null;
  mealOptions: string[];
  customQuestions: string[];
  status: string;
  createdAt: string;
}

export interface HallTable {
  id: string;
  eventId: string;
  label: string;
  kind: "round" | "long";
  /** Position in the hall plan, 0–100 (x) / 0–130 (y). */
  x: number;
  y: number;
  vip: boolean;
}

export interface Seat {
  id: string;
  tableId: string;
  eventId: string;
  label: string;
  status: SeatStatus;
  heldByGuestId: string | null;
  holdExpiresAt: string | null;
  bookedByGuestId: string | null;
}

export interface Guest {
  id: string;
  eventId: string;
  name: string;
  partySize: number;
  token: string | null;
  entryCode: string | null;
  status: GuestStatus;
  meal: string | null;
  note: string | null;
  mode: "choose" | "assigned";
  source: "private" | "general";
  approved: boolean;
  reminderSentAt: string | null;
  checkedInAt: string | null;
  createdAt: string;
}

export interface Booking {
  id: string;
  guestId: string;
  seatId: string;
  meal: string | null;
  createdAt: string;
}

/** A seat enriched with its table, for the map and the dashboard. */
export interface SeatView extends Seat {
  tableLabel: string;
  tableKind: "round" | "long";
  tableVip: boolean;
  tableX: number;
  tableY: number;
}

/** A guest enriched with their booked seats, for the dashboard. */
export interface GuestView extends Guest {
  seats: { tableLabel: string; seatLabel: string }[];
}

/** A hall table with its seats attached, for the twin map. */
export interface TableWithSeats extends HallTable {
  seats: SeatView[];
}
