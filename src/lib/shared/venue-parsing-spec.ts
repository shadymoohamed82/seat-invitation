/**
 * HallSpec — the structured hall a venue description parses into,
 * plus the spec-only helpers (seat total, capacity note, assumed
 * fields). Extracted verbatim from venue-parsing.ts (check7 slice A,
 * file-size ratchet); venue-parsing.ts re-exports this API, so no
 * importer changed. Pure data + pure functions, no parser state.
 */

export interface TableGroup {
  /** How many tables of this size. */
  count: number;
  /** Seats on each of those tables. */
  seats: number;
}

export type StagePosition = "front" | "left" | "right" | "back";
export type EntrancePosition = "centre" | "left" | "right" | "back";

export interface HallSpec {
  roundTables: number;
  seatsPerRound: number;
  longTables: number;
  seatsPerLong: number;
  vipTables: number;
  danceFloor: boolean;
  /**
   * v2.28: square and oval tables — the two new shapes. Optional
   * (older literals omit them) and defaulted to 0 / 8 / 0 / 10
   * wherever a spec is read.
   */
  squareTables?: number;
  seatsPerSquare?: number;
  ovalTables?: number;
  seatsPerOval?: number;
  /**
   * v2.6 (P1-1): mixed table sizes — a list of groups, not two
   * scalars. "Six tables of 8 and four of 10" is [{count:6,seats:8},
   * {count:4,seats:10}]. Null = the scalar fields above are the spec
   * (one size per kind). The generator draws the groups; the scalar
   * fields stay as the summary (total round tables / seats of the
   * first group) so older readers keep working.
   */
  tableGroups?: TableGroup[] | null;
  /** v2.6: a long head table at the front (banquet/gala), with its seat count. */
  headTable?: boolean;
  headTableSeats?: number;
  /** v2.6: where the stage sits, and whether it is large. */
  stagePosition?: StagePosition;
  stageSize?: "small" | "large";
  /** v2.6: a screen behind/above the stage. */
  screen?: boolean;
  /** v2.7: reserve a centre clearing for the dance floor in a
   * 3-column hall (9–12 round tables) — the two middle-column tables
   * nearest the dance floor are not drawn (cost: 2 tables). The
   * review screen offers this as the fix; it is not parsed from
   * free text, the host picks it. */
  danceFloorClearing?: boolean;
  /** v2.6: a marked auction area (gala). */
  auctionArea?: boolean;
  /** v2.6: where the entrance sits. */
  entrancePosition?: EntrancePosition;
  /** v2.6: optional names for VIP tables ("Acme"), in order. */
  vipNames?: string[];
}

export type HallSpecField =
  | "roundTables"
  | "seatsPerRound"
  | "longTables"
  | "seatsPerLong"
  | "vipTables"
  | "danceFloor"
  | "tableGroups"
  | "headTable"
  | "stagePosition"
  | "screen"
  | "auctionArea"
  | "entrancePosition"
  | "squareTables"
  | "seatsPerSquare"
  | "ovalTables"
  | "seatsPerOval";

/** The standard hall (8 round × 10 + 2 long × 20) — the fallback when
 * the parser understood nothing, and the default for every field the
 * description did not name. All of it is marked ASSUMED, never
 * presented as understood. One exception, in parseVenueDescription:
 * when the host named round tables but not long ones, longTables
 * falls to 0 — the standard hall's long tables do not fit beside
 * more than 8 round tables. */
export const DEFAULT_HALL_SPEC: HallSpec = {
  roundTables: 8,
  seatsPerRound: 10,
  longTables: 2,
  seatsPerLong: 20,
  vipTables: 2,
  danceFloor: true,
  squareTables: 0,
  seatsPerSquare: 8,
  ovalTables: 0,
  seatsPerOval: 10,
};

export const MAX_VENUE_DESCRIPTION_CHARS = 500;

export interface ParsedVenueDescription {
  spec: HallSpec;
  /** True when the value was matched explicitly in the text. */
  understood: Record<HallSpecField, boolean>;
  /** Text the parser did not use — shown to the host, never dropped. */
  unparsed: string;
  /** A guest count the host mentioned ("200 guests") — a sanity hint
   * only. It never invents tables. Null when not mentioned. */
  guestCount: number | null;
  /** The stage was mentioned ("stage at the far end"). Recognised as
   * a word, NOT acted on: the stage stays at the far end in v2.3. */
  stageMentioned: boolean;
  /**
   * v2.6 (P1-1): a field the host named twice with different numbers
   * ("10 tables… no wait, 12") — the LAST number wins, and the review
   * screen flags it ("you said 10, then 12 — we used 12") instead of
   * hoping the host spots it. One entry per contradicted field.
   */
  contradictions: string[];
  /**
   * v2.6 (P1-1): capacity vs the mentioned guest count, for the
   * review screen ("your tables seat 120 — you mentioned 200
   * guests"). Null when they agree (within 10%) or no guest count
   * was mentioned.
   */
  capacityNote: string | null;
  /**
   * v2.6 (P1-1): things the host asked for that this version cannot
   * draw — two rooms, an outdoor area, a second floor. Named
   * honestly on the review screen instead of silently drawing half
   * the event.
   */
  unsupported: string[];
}

/** Total seats a spec draws (round + square + oval + long). */
export function hallSpecSeatTotal(spec: HallSpec): number {
  const round = spec.tableGroups
    ? spec.tableGroups.reduce((n, g) => n + g.count * g.seats, 0)
    : spec.roundTables * spec.seatsPerRound;
  const square = (spec.squareTables ?? 0) * (spec.seatsPerSquare ?? 8);
  const oval = (spec.ovalTables ?? 0) * (spec.seatsPerOval ?? 10);
  const head = spec.headTable ? spec.headTableSeats ?? 12 : 0;
  return round + square + oval + spec.longTables * spec.seatsPerLong + head;
}

/**
 * v2.6 (P1-1): capacity vs the mentioned guest count, for the review
 * screen. Null when they agree (within 10%) or no guest count was
 * mentioned — the mismatch is the host's most expensive mistake.
 */
export function capacityNoteFor(spec: HallSpec, guestCount: number | null): string | null {
  if (guestCount === null) return null;
  const seats = hallSpecSeatTotal(spec);
  if (seats === 0) return null;
  if (guestCount > seats * 1.1) {
    return `Your tables seat ${seats} — you mentioned ${guestCount} guests. Add tables or seats per table.`;
  }
  if (guestCount < seats * 0.6) {
    return `Your tables seat ${seats} — you mentioned only ${guestCount} guests. Fewer tables would fit the room better.`;
  }
  return null;
}

/**
 * v2.5 (B): the fields the description did NOT name — the review
 * screen must ask the host to confirm these instead of silently
 * using defaults ("٥ طاولات و٢ طاولة طويلة" used to take defaults
 * for seats-per-table, VIP and the dance floor without asking).
 */
export function assumedFields(parsed: ParsedVenueDescription): HallSpecField[] {
  const fields: HallSpecField[] = [
    "roundTables",
    "seatsPerRound",
    "longTables",
    "seatsPerLong",
    "vipTables",
    "danceFloor",
  ];
  return fields.filter((f) => !parsed.understood[f]);
}
