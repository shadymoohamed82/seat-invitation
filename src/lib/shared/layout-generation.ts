/**
 * Layout generation — from a HallSpec to a twin map (v2.3).
 *
 * The generator is deterministic (the same spec always draws the same
 * hall) and lives with the geometry: it reuses the constants and the
 * `checkLayout` gate from ../layout.ts, and it REFUSES to return a
 * failing layout instead of drawing a broken map. A failure surfaces
 * as a clear error the form shows — never a broken map in the DB.
 *
 * Moved here from src/lib/custom-venue.ts (row 3 (f), feature
 * boundaries) and renamed by job: this module generates hall
 * layouts. The old path stays as a legacy re-export shim.
 *
 * HOME — why shared, not the seating feature (D-3B2-2, same class
 * as D-3B2-1 for venue-parsing): pure geometry, needed by value
 * from client components (CustomVenueEditor, SeatMap, Hall3D,
 * SettingsForm, TemplatePreview, StepReview, useNewEventForm) —
 * behind the server barrel it would pull `pg` into the client
 * bundle (build-3e.log). The seating public index re-exports it;
 * the API surface is the seating feature's, the home is shared.
 *
 * Placement (round halls only — the only shape v2.3 generates):
 * - Columns by count: ≤8 → 2 (x 24/76), 9–12 → 3 (x 20/50/80),
 *   13–16 → 4 (x 12.5/37.5/62.5/87.5), 17–30 → 5, drawn at compact
 *   scale (0.8 for 17–25, 0.7 for 26–30) so five columns fit.
 * - Rows fill front to back (nearest the stage first). The row pitch
 *   is COMPUTED from the round-table footprint at the narrowest
 *   rendered width (256px) + a 1% gap, so rows never touch on any
 *   phone. The first row starts just clear of the stage (y≈18 full
 *   size, ≈16 compact) — starting at the top is what leaves room for
 *   a sixth compact row and for a horizontal long table at the bottom.
 *   At most 6 compact rows fit, so a hall holds at most 30 round tables.
 * - Long tables: vertical on the far sides beside ≤8 round tables
 *   (stacked two per side when there are 3–4, their height following
 *   their seat count); ONE horizontal long table along the bottom
 *   beside 9–16 round tables; none beside 17+ round tables — the
 *   rule, with its reasons, lives in longTablePlacement().
 * - VIP: the first vipTables round tables in reading order (front
 *   row, left to right). Labels T-01… in reading order, then long
 *   tables continue the numbering — the same scheme as DEMO_LAYOUT.
 * - Dance floor: shown only when no table sits on it (2-column
 *   halls). With 3–5 columns the middle column covers the dance
 *   floor, so there is none — the review screen says so in one line
 *   instead of drawing one under a table, and offers the fix that
 *   restores it (8 round tables or fewer). SeatMap hides it on the
 *   same rule, so the drawn map and the gate can never disagree.
 */
import { checkLayout, tableFootprint, longTableHeightPct } from "@/lib/shared/layout-check";
import {
  DANCE_FLOOR_FEATURE,
  ENTRANCE_FEATURE,
  ROUND_TABLE_H_PCT,
  ROW_SEAT_LIMITS,
  SEAT_ORBIT,
  STAGE_FEATURE,
  TABLE_SEAT_LIMITS,
  HALL_ASPECT,
} from "@/lib/shared/hall-geometry";
import { seatDotPx } from "@/lib/shared/seat-pixels";
import type { HallFeature, TableSpec } from "@/lib/types";
import { hallSpecSeatTotal, type HallSpec } from "./venue-parsing";

export const MAX_ROUND_TABLES = 30;
export const MAX_LONG_TABLES = 8;
export const MAX_SQUARE_TABLES = 30;
export const MAX_OVAL_TABLES = 15;
export const MAX_CUSTOM_SEATS = 300;
export const CUSTOM_LAYOUT_WIDTHS = [560, 358, 326, 256];

/**
 * Compact tiers (v2.5, A1). Full-size tables fit 16 (4 cols × 4
 * rows); at 0.8 scale five columns × five rows fit 25; at 0.7 scale
 * five columns × six rows fit 30 — 300 seats at 10 per table. Each
 * tier is proved by checkLayout in the tests, not assumed.
 *
 * One list (row 3 (f)): the two threshold/scale pairs used to be
 * COMPACT_THRESHOLD/COMPACT_SCALE + COMPACT_THRESHOLD_2/COMPACT_SCALE_2.
 * Every use reads from this list, so the tiers cannot drift apart.
 */
export const COMPACT_TIERS: Array<{ threshold: number; scale: number }> = [
  { threshold: 16, scale: 0.8 },
  { threshold: 25, scale: 0.7 },
];

/** Scale for a hall with `count` grid tables: the highest tier whose
 * threshold the count passes, else full size. */
export function compactScaleFor(count: number): number {
  let scale = 1;
  for (const tier of COMPACT_TIERS) {
    if (count > tier.threshold) scale = tier.scale;
  }
  return scale;
}

/** Scale for a grid with `rows` rows: full size to 4 rows, the first
 * compact tier at 5, the second at 6+. */
export function compactScaleForRows(rows: number): number {
  if (rows <= 4) return 1;
  if (rows === 5) return COMPACT_TIERS[0].scale;
  return COMPACT_TIERS[1].scale;
}

export interface GeneratedLayout {
  tables: TableSpec[];
  /** False when the middle column covers the dance floor. */
  danceFloor: boolean;
  /** The feature list the twin draws (v2.24): stage, entrance,
   * dance floor when it survives, screen / auction area when the
   * spec asked for them. Creation persists this list, so the live
   * map shows what the host approved. */
  features: HallFeature[];
  /** Plain-language notes for the review screen (e.g. why there is
   * no dance floor). Empty when nothing needs saying. */
  notes: string[];
  /**
   * v2.5 (A1): when the host asked for a dance floor but it does not
   * fit, this says HOW to get one back — the review screen offers it
   * as an action instead of a dead toggle. Null when the dance floor
   * fits, or the host did not ask for one.
   */
  danceFloorFix:
    | { action: "reduce-round-to-8"; roundTables: number }
    | { action: "reserve-centre-clearing"; roundTables: number }
    | null;
}

const COLUMN_X: Record<number, number[]> = {
  2: [24, 76],
  3: [20, 50, 80],
  4: [12.5, 37.5, 62.5, 87.5],
  // 5 columns only exist at the first compact tier (0.8): full-size tables are
  // 21.8% wide with their seat dots, so five of them cannot fit side
  // by side. Compact tables are 17.4% wide; 19.5% spacing leaves a
  // ~2% gap at desktop width, ~1% at phone width — proved by
  // checkLayout in the tests, not assumed.
  5: [11, 30.5, 50, 69.5, 89],
};

/** Scale for a hall with `roundTables` round tables. */
/** Scale for a hall with `roundTables` round tables. */
export function roundTableScale(roundTables: number): number {
  return compactScaleFor(roundTables);
}

/** Half the footprint height of a round table at `scale`, % of hall
 * height at the narrowest rendered width (256px). */
export function roundHalfHeightPct(scale = 1): number {
  const mapWidthPx = 256;
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  const dotRy = (seatDotPx(mapWidthPx) / 2 / mapHeightPx) * 100;
  return (SEAT_ORBIT / 2) * ROUND_TABLE_H_PCT * scale + dotRy;
}

/** Row pitch in % of map height: the round-table footprint height at
 * the narrowest rendered width (256px, where fixed-px seat dots loom
 * largest) + a clear gap, so rows never touch on any phone.
 * v2.28: the gap is 2.5% on full-size and 0.8-scale halls — Shady
 * looked at the 3D view and the tables were stuck together with no
 * space. The 0.7-scale tier (26–30 tables, six rows) keeps the old
 * 1% gap: six rows at a 2.5% gap do not fit between the stage and
 * the entrance, and a dense hall's crowding is the price of 300
 * seats, not a packing bug. */
export function roundRowGapPct(scale = 1, bottomLong = false): number {
  // A horizontal long table along the bottom (9–16 grid tables + 1
  // long) leaves no room for the wider pitch: four rows at 2.5% end
  // at y 85.6 and graze the long table (top edge y 84.6 at phone
  // width), so a bottom long table keeps the old 1% gap. Every
  // other hall gets the wider spacing Shady asked for.
  if (bottomLong) return 1;
  return scale >= 0.8 ? 2.5 : 1;
}
export function roundRowPitchPct(scale = 1, bottomLong = false): number {
  return 2 * roundHalfHeightPct(scale) + roundRowGapPct(scale, bottomLong);
}

export const FIRST_ROW_Y = 20;

/** First row centre y: just clear of the stage (which ends at y 9),
 * at the narrowest width — the rows start as high as they can, which
 * is what leaves room for a sixth compact row and for a horizontal
 * long table along the bottom. */
export function firstRowY(scale = 1): number {
  return 9.5 + roundHalfHeightPct(scale);
}

/** Row centre y-values for `count` rows, front to back. `bottomLong`
 * is true when a horizontal long table lies along the bottom of the
 * hall (9–16 grid tables + 1 long): those rows keep the old 1% gap
 * so the last row clears the long table (see roundRowGapPct). */
export function rowYs(count: number, scale = 1, bottomLong = false): number[] {
  const pitch = roundRowPitchPct(scale, bottomLong);
  const start = firstRowY(scale);
  return Array.from({ length: count }, (_, i) => start + i * pitch);
}

/**
 * Grid tables (round + square + oval) share one grid: a square has
 * the round table's box, an oval the same height, so the pitch and
 * the row math never change for them. The one exception is columns:
 * an oval's footprint is 26.7% wide at phone width, so a 4-column
 * grid (25% spacing) would overlap — an oval hall caps at 3 columns
 * (15 tables at most: 3 columns × 5 rows).
 */
function columnsFor(gridTables: number, hasOval = false): number {
  if (gridTables <= 1) return 1;
  if (gridTables <= 8) return 2;
  if (gridTables <= 12) return 3;
  if (hasOval) return 3;
  if (gridTables <= 16) return 4;
  return 5;
}

/**
 * Scale for a grid hall: the count tier (columns) AND the row tier.
 * Oval halls cap at 3 columns, so 13–15 oval tables are FIVE rows —
 * full-size rows do not fit five deep, and the count tier (≤16 → 1)
 * would say otherwise. The row tier (≤4 rows → 1, 5 rows → 0.8,
 * 6 rows → 0.7) is the second constraint; the smaller wins. For
 * halls without ovals the two tiers always agree, so nothing that
 * drew before changes scale.
 */
export function gridTableScale(gridTables: number, hasOval = false): number {
  const cols = columnsFor(gridTables, hasOval);
  const rows = gridTables === 0 ? 0 : Math.ceil(gridTables / cols);
  const rowScale = compactScaleForRows(rows);
  return Math.min(roundTableScale(gridTables), rowScale);
}

/** Long-table heights stacked on one side: do they fit between the
 * stage (y 9) and the entrance (y 94.5)? Heights are proportional to
 * seats, with a 4% gap between stacked tables. */
export function longStackFits(seatCounts: number[]): boolean {
  const total =
    seatCounts.reduce((n, s) => n + longTableHeightPct(s), 0) +
    Math.max(0, seatCounts.length - 1) * 4;
  return total <= 84;
}

/**
 * The long-table GRID (v2.28) — five to eight long tables and no
 * round tables, the banquet hall in Shady's photo: two columns with
 * a centre aisle, four rows at most. Columns sit at x 30/70 (the
 * aisle between them is the room's centre, the way the photo reads).
 * Rows start just below the stage and spread to just above the
 * entrance, the gap shared out evenly — four 8-seat rows fit with a
 * 1.7% gap; four 10-seat rows do not fit at all (their footprints
 * alone are taller than the room), and the spec is refused with the
 * reason instead of a squeezed map.
 */
export const LONG_GRID_X = [30, 70];
export function longGridRowYs(longTables: number, seatsPerLong: number): number[] {
  const rows = Math.ceil(longTables / 2);
  const half = longTableHeightPct(seatsPerLong) / 2 + 1.53; // + dot radius at 256px
  if (rows <= 1) return [9.5 + half];
  // First centre just below the stage, last centre just above the
  // entrance, rows spread evenly between them.
  const first = 9.5 + half;
  const last = 94 - half;
  const pitch = (last - first) / (rows - 1);
  return Array.from({ length: rows }, (_, i) => first + i * pitch);
}
export function longGridFits(longTables: number, seatsPerLong: number): boolean {
  const ys = longGridRowYs(longTables, seatsPerLong);
  if (ys.length <= 1) return true;
  const half = longTableHeightPct(seatsPerLong) / 2 + 1.53;
  // Rows must clear each other, not just the stage and the entrance:
  // four 10-seat rows fit the band end to end but overlap each other
  // by ~4%, so the pitch has to clear two half-footprints + a gap.
  const pitch = ys[1] - ys[0];
  return pitch >= 2 * half + 0.5;
}

/**
 * Where the long tables go, and how.
 *
 * THE GEOMETRIC RULE (v2.5, A1 — found by reproducing every size
 * Shady listed, not by guessing):
 * - 0–8 round tables: the sides are free (2 columns at x 24/76), so
 *   long tables stand VERTICALLY on the far sides, stacked two per
 *   side when there are 3–4 of them (and up to four per side when
 *   there are 5–8, when they are short enough to stack — the stack
 *   check below decides). Their height follows their seat count, so
 *   short long tables stack.
 * - 9–16 round tables: the side columns (x 20 / 12.5) already cover
 *   the far sides, so a vertical long table cannot fit — but the
 *   bottom of the hall is free (the last round row ends at y≈86 and
 *   the entrance starts at y 94.5), so ONE long table lies
 *   HORIZONTALLY along the bottom (y 90). Two or more do not fit
 *   there, and the error says so.
 * - 17–25 round tables: five compact columns fill the room floor to
 *   ceiling — there is no side and no bottom left for a long table.
 *   The error says so, with what to change.
 * - v2.28 (grid): no round tables and 5–8 long tables is a banquet
 *   hall of long tables only — two columns with a centre aisle, not
 *   two stacks squeezed onto the far sides. The grid-fit check
 *   (longGridFits) decides whether the rows clear each other.
 */
export function longTablePlacement(
  roundTables: number,
  longTables: number,
): "vertical" | "horizontal" | "grid" | "none" {
  if (longTables === 0) return "none";
  if (roundTables === 0 && longTables > 4) return "grid";
  if (roundTables <= 8) return "vertical";
  if (roundTables <= 16 && longTables === 1) return "horizontal";
  return "none";
}

function layoutFeatures(danceFloor: boolean): HallFeature[] {
  const features = [STAGE_FEATURE, ENTRANCE_FEATURE];
  if (danceFloor) features.push(DANCE_FLOOR_FEATURE);
  return features;
}

/**
 * v2.24 — the spec's named features as first-class geometry
 * (parse-venue.ts parses them; until now the generator ignored
 * them, so a host who wrote "screen" or "auction area" never saw
 * either on any map, despite the parser comment claiming the
 * generator places them).
 *
 * - screen: a strip ABOVE the stage (the cabaret precedent: the
 *   screen sits over the stage, the stage below it), so the stage
 *   chip still renders — a screen overlapping the stage band would
 *   make SeatMap drop the stage chip (its fallback treats a band
 *   occupant as the top of the hall). The strip is y 2–5 and the
 *   stage compresses to y 5–9 (its full height is y 2–9): the first
 *   row's top edge is y 9.5, so nothing moves and a 30-table hall
 *   still fits — the rows never shift for a screen.
 * - auctionArea: the front corner opposite the stage (the gala
 *   precedent: front right, x 86–98); y 2–9, not the gala's y 2–10
 *   — the custom first row's top edge is y 9.5, so a zone ending at
 *   y 10 grazes it (the gate caught 0.3% at phone width).
 *   A stage on the right pushes the auction to the front left.
 * - stagePosition front/left/right: the stage bar anchors to the
 *   front, the left wall, or the right wall. "back" is NOT drawn:
 *   a stage at the back (by the entrance) would need the whole hall
 *   mirrored — rows face the stage — and this version draws one
 *   orientation only; the stage stays at the front (reported, not
 *   faked).
 * - entrancePosition centre/left/right: the entrance chip anchors
 *   to the bottom centre, the bottom left, or the bottom right.
 *   "back" is NOT drawn for the same reason (it would sit on the
 *   stage); the entrance stays at the bottom centre.
 */
export const SCREEN_FEATURE: HallFeature = { label: "SCREEN", x0: 30, x1: 70, y0: 2, y1: 5 };
export const AUCTION_FEATURE: HallFeature = { label: "AUCTION", x0: 86, x1: 98, y0: 2, y1: 9 };
export const AUCTION_FEATURE_LEFT: HallFeature = { label: "AUCTION", x0: 2, x1: 14, y0: 2, y1: 9 };

/** The stage box for a spec: position + the screen shift. */
export function stageFeatureFor(spec: HallSpec): HallFeature {
  const y0 = spec.screen ? 5 : 2;
  const y1 = 9;
  switch (spec.stagePosition) {
    case "left":
      return { label: "STAGE", x0: 2, x1: 58, y0, y1 };
    case "right":
      return { label: "STAGE", x0: 42, x1: 98, y0, y1 };
    // "back" falls through to the front — see the note above.
    default:
      return { label: "STAGE", x0: 22, x1: 78, y0, y1 };
  }
}

/** The entrance box for a spec: position along the bottom. */
export function entranceFeatureFor(spec: HallSpec): HallFeature {
  switch (spec.entrancePosition) {
    case "left":
      return { label: "ENTRANCE", x0: 2, x1: 28, y0: 94.5, y1: 98.5 };
    case "right":
      return { label: "ENTRANCE", x0: 72, x1: 98, y0: 94.5, y1: 98.5 };
    // "back" falls through to the centre — see the note above.
    default:
      return ENTRANCE_FEATURE;
  }
}

/**
 * The full feature list for a spec + whether its dance floor
 * survives (the same rule the generator proves: the spec asked for
 * one AND no table sits on it). The review preview, the generator
 * and the persisted venue all build from this one function, so the
 * three can never disagree.
 */
export function specFeatures(spec: HallSpec, danceFloor: boolean): HallFeature[] {
  const features = [stageFeatureFor(spec), entranceFeatureFor(spec)];
  if (danceFloor) features.push(DANCE_FLOOR_FEATURE);
  if (spec.screen) features.push(SCREEN_FEATURE);
  if (spec.auctionArea) {
    features.push(
      spec.stagePosition === "right" ? AUCTION_FEATURE_LEFT : AUCTION_FEATURE,
    );
  }
  return features;
}

/**
 * The features for a finished table list + the spec that drew it
 * (v2.24): the dance floor follows the TABLES (a map edit that
 * moves a table onto the floor removes it — the review preview's
 * rule), the rest follows the spec. Creation persists exactly this
 * list, so the live map shows what the host approved.
 */
export function featuresForLayout(spec: HallSpec, tables: TableSpec[]): HallFeature[] {
  const danceFloor =
    spec.danceFloor && !tables.some((t) => tableOverlapsDanceFloor(t));
  return specFeatures(spec, danceFloor);
}

/**
 * Validate a spec before drawing it. Returns human-readable reasons
 * (empty = the spec is drawable). The form shows these; the server
 * refuses the spec with the same reasons (400).
 */
/** Round-table counts: count, seats per table, mixed groups, head-table cap. */
function validateRoundCounts(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.roundTables) || !Number.isInteger(spec.roundTables) || spec.roundTables < 0 || spec.roundTables > MAX_ROUND_TABLES) {
    problems.push(`Round tables must be between 0 and ${MAX_ROUND_TABLES}.`);
  }
  // v2.6 (live fix): a head table takes the front of the room — stage
  // + head table + round rows + entrance only fit 20 round tables.
  // Refused here with a reason, not by a bare "does not fit" at the
  // gate: the host described a hall, they deserve to know the limit.
  if (spec.headTable && n(spec.roundTables) && spec.roundTables > 20) {
    problems.push(
      "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
    );
  }
  if (!n(spec.seatsPerRound) || !Number.isInteger(spec.seatsPerRound) || spec.seatsPerRound < 6 || spec.seatsPerRound > 12) {
    problems.push("Round tables hold 6 to 12 seats.");
  }
  // v2.6 (P1-1): mixed table groups — each group is a count of
  // tables at one size. The group totals must agree with the scalar
  // summary, and every group size must be drawable (6–12 seats).
  if (spec.tableGroups) {
    if (!Array.isArray(spec.tableGroups) || spec.tableGroups.length === 0) {
      problems.push("Table groups must list at least one group.");
    } else {
      for (const g of spec.tableGroups) {
        if (!Number.isInteger(g.count) || g.count < 1 || g.count > MAX_ROUND_TABLES) {
          problems.push("Each table group must hold 1 to 30 tables.");
        }
        if (!Number.isInteger(g.seats) || g.seats < 6 || g.seats > 12) {
          problems.push("Round tables hold 6 to 12 seats.");
        }
      }
      const total = spec.tableGroups.reduce((n, g) => n + g.count, 0);
      if (total > MAX_ROUND_TABLES) {
        problems.push(`Round tables must be between 0 and ${MAX_ROUND_TABLES}.`);
      }
    }
  }
  // v2.6 (P1-1): a head table is a long table at the front — 8 to
  // 20 seats, even (seats run down both sides). v2.28: the floor is
  // 8, not 6 — the editor never lets a long table below 8, and a
  // generated layout must pass the same validation as the editor.
  // (Why 8 and not 10: see TABLE_SEAT_LIMITS in layout.ts — four
  // rows of 10-seat long tables do not fit the plan at any width.)
  if (spec.headTable) {
    const hs = spec.headTableSeats ?? 12;
    if (!Number.isInteger(hs) || hs < 8 || hs > 20) {
      problems.push("A head table holds 8 to 20 seats.");
    }
  }
}

/** Long tables: count and seats per table. */
function validateLongCounts(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.longTables) || !Number.isInteger(spec.longTables) || spec.longTables < 0 || spec.longTables > MAX_LONG_TABLES) {
    problems.push(`Long tables must be 0 to ${MAX_LONG_TABLES}.`);
  }
  // v2.28: long tables hold 8 to 20 seats — the editor's minimum,
  // which used to be 6 here. A spec that asks for 6-seat long tables
  // is refused with this reason instead of drawing a hall the editor
  // would not let the host keep.
  if (!n(spec.seatsPerLong) || !Number.isInteger(spec.seatsPerLong) || spec.seatsPerLong < 8 || spec.seatsPerLong > 20) {
    problems.push("Long tables hold 8 to 20 seats.");
  }
}

/** Square and oval tables (v2.28): counts, seats, and the oval grid cap. */
function validateSquareOvalCounts(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  // v2.28: square and oval tables, the two new shapes. Squares hold
  // 4 to 8 seats (three on a side would put 12px dots 12.8px apart
  // on a phone map); ovals hold 6 to 12. An oval hall caps at 3
  // columns (15 grid tables), so the total is refused above that.
  const squareTables = spec.squareTables ?? 0;
  const seatsPerSquare = spec.seatsPerSquare ?? 8;
  const ovalTables = spec.ovalTables ?? 0;
  const seatsPerOval = spec.seatsPerOval ?? 10;
  if (!n(squareTables) || !Number.isInteger(squareTables) || squareTables < 0 || squareTables > MAX_SQUARE_TABLES) {
    problems.push(`Square tables must be between 0 and ${MAX_SQUARE_TABLES}.`);
  }
  if (!n(seatsPerSquare) || !Number.isInteger(seatsPerSquare) || seatsPerSquare < 4 || seatsPerSquare > 8) {
    problems.push("Square tables hold 4 to 8 seats.");
  }
  if (!n(ovalTables) || !Number.isInteger(ovalTables) || ovalTables < 0 || ovalTables > MAX_OVAL_TABLES) {
    problems.push(`Oval tables must be between 0 and ${MAX_OVAL_TABLES}.`);
  }
  if (!n(seatsPerOval) || !Number.isInteger(seatsPerOval) || seatsPerOval < 6 || seatsPerOval > 10) {
    problems.push("Oval tables hold 6 to 10 seats.");
  }
  const gridTables = spec.roundTables + squareTables + ovalTables;
  if (ovalTables > 0 && gridTables > 15) {
    problems.push("Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.");
  }
}

/** VIP tables, the dance-floor clearing, and the dance-floor flag. */
function validateVipAndFloor(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.vipTables) || !Number.isInteger(spec.vipTables) || spec.vipTables < 0 || spec.vipTables > 4) {
    problems.push("VIP tables must be between 0 and 4.");
  }
  // v2.7: a centre clearing only makes sense in a 3-column hall
  // (9–12 round tables) that asked for a dance floor — elsewhere
  // there is no middle column to clear, or no floor to clear for.
  if (spec.danceFloorClearing) {
    const gridTables = spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
    if (!spec.danceFloor) {
      problems.push("A dance-floor clearing needs a dance floor — turn the dance floor on first.");
    }
    if (n(gridTables) && (gridTables < 9 || gridTables > 12)) {
      problems.push("The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.");
    }
  }
  if (typeof spec.danceFloor !== "boolean") {
    problems.push("Dance floor must be on or off.");
  }
}

/** Cross-field totals: at least one table, VIP within the rounds, seat cap. */
function validateHallTotals(spec: HallSpec, problems: string[], gridTables: number): void {
  if (gridTables === 0 && spec.longTables === 0) {
    problems.push("A hall needs at least one table.");
  }
  if (spec.vipTables > spec.roundTables) {
    problems.push("There are more VIP tables than round tables.");
  }
  if (hallSpecSeatTotal(spec) > MAX_CUSTOM_SEATS) {
    problems.push(
      `This version draws up to ${MAX_CUSTOM_SEATS} seats — this hall would have ${hallSpecSeatTotal(spec)}. Use fewer tables or fewer seats per table.`,
    );
  }
}

/** Long-table placement fit: the geometric reason, naming the geometry. */
function validateLongPlacement(spec: HallSpec, problems: string[], gridTables: number): void {
  // Long tables: the reason is geometric, and the message says which
  // geometry. A vertical long table needs the far sides free (2
  // columns); beside 9–16 round tables only ONE long table fits, lying
  // along the bottom; beside 17+ round tables none fits at all.
  // v2.28 (grid): five to eight long tables with no round tables
  // draw as two columns with a centre aisle — but only when the rows
  // clear each other (four 10-seat rows do not fit; the reason says
  // the seat count that does).
  if (spec.longTables > 0) {
    const placement = longTablePlacement(gridTables, spec.longTables);
    if (placement === "grid" && !longGridFits(spec.longTables, spec.seatsPerLong)) {
      problems.push(
        "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.",
      );
    } else if (placement === "none" && gridTables > 16) {
      problems.push(
        "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.",
      );
    } else if (placement === "none") {
      problems.push(
        "Only one long table fits beside 9 to 16 round tables — it lies along the bottom of the hall. Use 8 round tables or fewer for more long tables, or keep just one.",
      );
    } else if (placement === "vertical") {
      // Stacked heights must fit one side: two 20-seat long tables on
      // one side are taller than the room.
      const left = Array.from(
        { length: Math.ceil(spec.longTables / 2) },
        () => spec.seatsPerLong,
      );
      const right = Array.from(
        { length: Math.floor(spec.longTables / 2) },
        () => spec.seatsPerLong,
      );
      if (!longStackFits(left) || !longStackFits(right)) {
        // The old message stays VERBATIM for two-per-side stacks: it
        // is allowlisted in src/lib/api.ts (KNOWN_PLAIN_ERRORS), and
        // rewording it without updating that list would turn a 400
        // into a 500. Three-or-more stacks get their own fixed
        // message, allowlisted the same way (see the v2.28 note in
        // the coordinator's report — api.ts needs both entries).
        const k = Math.max(left.length, right.length);
        problems.push(
          k <= 2
            ? "Those long tables are too tall to stack two on one side — use fewer seats per long table (18 or fewer fits two per side), or fewer long tables."
            : "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.",
        );
      }
    }
  }
}

/** Grid fit: the round rows must end clear of the entrance. */
function validateGridFit(spec: HallSpec, problems: string[], gridTables: number): void {
  if (gridTables > 0) {
    const ovalTables = spec.ovalTables ?? 0;
    const cols = columnsFor(gridTables, ovalTables > 0);
    const rows = Math.ceil(gridTables / cols);
    // v2.6 (live fix): with a head table the round tables shrink to
    // compact scale — stage + head table + full-size rows + entrance
    // do not fit in one hall, and the host's hall must not silently
    // lose its last row to the entrance.
    const scale = spec.headTable
      ? Math.min(gridTableScale(gridTables, ovalTables > 0), COMPACT_TIERS[0].scale)
      : gridTableScale(gridTables, ovalTables > 0);
    // v2.28: a hall with a horizontal long table along the bottom
    // draws its rows at the old 1% gap (see roundRowGapPct) — the
    // fit check must use the same geometry the generator draws, or
    // it would pass a hall the generator then refuses.
    const bottomLong =
      longTablePlacement(gridTables, spec.longTables) === "horizontal";
    const ys = rowYs(rows, scale, bottomLong);
    // v2.6: a head table at the front pushes the round rows down by
    // the head table's height plus a gap — the fit check must count it.
    const headOffset = spec.headTable ? 10 : 0;
    if (ys[ys.length - 1] + headOffset + roundHalfHeightPct(scale) > 94) {
      problems.push("This hall does not fit — too many round tables for the room.");
    }
  }
}

/**
 * Validate a spec before drawing it. Returns human-readable reasons
 * (empty = the spec is drawable). The form shows these; the server
 * refuses the spec with the same reasons (400).
 *
 * Shape (row 3 (f) split): one validator per concern, composed here
 * in the original order — the count checks first (any problem stops
 * the rest), then the cross-field totals, the long-table placement
 * and the grid fit. Every message string is verbatim: several are
 * allowlisted in src/lib/api.ts (KNOWN_PLAIN_ERRORS) and in the
 * i18n refusal tables, so rewording one without syncing those lists
 * would turn a 400 into a 500.
 */
export function validateHallSpec(spec: HallSpec): string[] {
  const problems: string[] = [];
  validateRoundCounts(spec, problems);
  validateLongCounts(spec, problems);
  validateSquareOvalCounts(spec, problems);
  validateVipAndFloor(spec, problems);
  if (problems.length > 0) return problems;
  const gridTables = spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
  validateHallTotals(spec, problems, gridTables);
  validateLongPlacement(spec, problems, gridTables);
  validateGridFit(spec, problems, gridTables);
  return problems;
}

/**
 * Validate a finished table list the way the server does before it
 * touches the database: shape rules + checkLayout at every rendered
 * width, with the dance-floor feature only when the layout shows one.
 * Returns human-readable reasons (empty = the map is clean).
 * v2.6: kind "row" is allowed (row tables from a retired shape or
 * a generated row hall), and a layout may carry
 * its own feature list (stage/screen/auction/paths) to check against
 * instead of the round-hall defaults.
 */
export function validateCustomLayout(
  tables: TableSpec[],
  features?: HallFeature[],
): string[] {
  const problems: string[] = [];
  if (!Array.isArray(tables) || tables.length === 0) {
    return ["A hall needs at least one table."];
  }
  const labels = new Set<string>();
  let seats = 0;
  for (const t of tables) {
    if (typeof t.label !== "string" || !t.label.trim()) {
      problems.push("Every table needs a label.");
      continue;
    }
    if (labels.has(t.label)) problems.push(`Two tables are called ${t.label}.`);
    labels.add(t.label);
    if (
      t.kind !== "round" &&
      t.kind !== "long" &&
      t.kind !== "row" &&
      t.kind !== "square" &&
      t.kind !== "oval"
    ) {
      problems.push(`Table ${t.label} has an unknown shape.`);
      continue;
    }
    if (!Number.isFinite(t.x) || t.x < 0 || t.x > 100 || !Number.isFinite(t.y) || t.y < 0 || t.y > 100) {
      problems.push(`Table ${t.label} sits outside the hall.`);
    }
    // v2.28: the SAME seat limits the editor enforces — a generated
    // or vision layout that breaks them is refused here, never stored.
    // (The old rule was 1–20 for every kind, which is how a vision
    // suggestion of one long table with 4 chairs sailed through the
    // gate.) The message keeps the "Table X must hold A to B seats."
    // shape so the api.ts allowlist pattern still matches it — the
    // companion change there widens the pattern from "1 to 20" to
    // any range (see the coordinator's report).
    const limits =
      t.kind === "row"
        ? ROW_SEAT_LIMITS
        : TABLE_SEAT_LIMITS[t.kind as Exclude<typeof t.kind, "row">];
    if (!Number.isInteger(t.seats) || t.seats < limits.min || t.seats > limits.max) {
      problems.push(
        `Table ${t.label} must hold ${limits.min} to ${limits.max} seats.`,
      );
    }
    if (t.kind === "long" && t.seats % 2 !== 0) {
      problems.push(`Long table ${t.label} needs an even seat count — seats run down both sides.`);
    }
    seats += t.seats;
  }
  if (seats > MAX_CUSTOM_SEATS) {
    problems.push(`This version draws up to ${MAX_CUSTOM_SEATS} seats — this hall would have ${seats}.`);
  }
  if (problems.length > 0) return problems;
  // Dance floor: shown only when no table sits on it. The generator
  // and SeatMap use the same rule, so the gate checks exactly what
  // the guest will see.
  const danceFloor = !tables.some((t) =>
    tableOverlapsDanceFloor(t),
  );
  const featureList =
    features ?? layoutFeatures(danceFloor);
  for (const w of CUSTOM_LAYOUT_WIDTHS) {
    const failures = checkLayout(tables, w, featureList);
    for (const f of failures) problems.push(`${f} (at ${w}px)`);
  }
  return problems;
}

/** Does one table's footprint cover any part of the dance floor? */
export function tableOverlapsDanceFloor(t: {
  label: string;
  kind: string;
  x: number;
  y: number;
  scale?: number;
  hPct?: number;
  orient?: string;
}): boolean {
  // One geometry: the same footprint checkLayout uses, so the
  // generator, the gate and the map can never disagree (v2.5 — the
  // old copy of this math ignored scale/hPct/orient).
  const fp = tableFootprint(t, 256);
  const f = DANCE_FLOOR_FEATURE;
  return Math.min(fp.x1, f.x1) - Math.max(fp.x0, f.x0) > 0 && Math.min(fp.y1, f.y1) - Math.max(fp.y0, f.y0) > 0;
}

/**
 * The working state of one generateLayout run: the spec, the tables
 * built so far, and the grid geometry the steps share. Steps take
 * this object and nothing else, so generateLayout below is just the
 * call order — which is behaviour (the head table shifts the rows
 * before the clearing probes them; the clearing removes cells before
 * the grid is drawn).
 */
interface LayoutBuild {
  spec: HallSpec;
  tables: TableSpec[];
  notes: string[];
  /** Next table number (labels T-01… in reading order). */
  n: number;
  /** Long-table seats, rounded down to even. */
  seatsPerLong: number;
  gridTables: number;
  scale: number;
  cols: number;
  xs: number[];
  ys: number[];
  placement: "vertical" | "horizontal" | "grid" | "none";
  gridKinds: Array<"round" | "square" | "oval">;
  sizeQueues: Record<"round" | "square" | "oval", number[]>;
  cells: Array<{ r: number; c: number; i: number }>;
}

// The grid geometry: counts, scale, columns, row positions, long
// placement — decided BEFORE the rows are drawn, because a
// horizontal long table along the bottom needs the old 1% row gap
// (see roundRowGapPct), so the rows must know about it.
function startLayoutBuild(spec: HallSpec): LayoutBuild {
  // An odd long-table seat count is rounded DOWN to the even value
  // (seats run down both sides); the form shows the even value.
  const seatsPerLong = spec.seatsPerLong % 2 === 0 ? spec.seatsPerLong : spec.seatsPerLong - 1;
  // v2.28: the grid holds round + square + oval tables (a square has
  // the round box, an oval the same height), so the scale, columns
  // and rows all count GRID tables, not round tables alone.
  const gridTables =
    spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
  const scale = spec.headTable
    ? Math.min(gridTableScale(gridTables, (spec.ovalTables ?? 0) > 0), COMPACT_TIERS[0].scale)
    : gridTableScale(gridTables, (spec.ovalTables ?? 0) > 0);
  const cols = columnsFor(gridTables, (spec.ovalTables ?? 0) > 0);
  const xs = gridTables === 1 ? [50] : COLUMN_X[cols];
  const rows = gridTables === 0 ? 0 : Math.ceil(gridTables / cols);
  // v2.28: the placement is decided BEFORE the rows are drawn — a
  // horizontal long table along the bottom needs the old 1% row gap
  // (see roundRowGapPct), so the rows must know about it.
  const placement = longTablePlacement(gridTables, spec.longTables);
  const ys = rowYs(rows, scale, placement === "horizontal");
  // v2.6 (P1-1): mixed table groups — the round tables are drawn
  // group by group, each group at its own size, in reading order.
  const roundSizes: number[] = spec.tableGroups
    ? spec.tableGroups.flatMap((g) => Array.from({ length: g.count }, () => g.seats))
    : Array.from({ length: spec.roundTables }, () => spec.seatsPerRound);
  // v2.28: the grid's kinds, in reading order — rounds first, then
  // squares, then ovals — and one size queue per kind. A cell takes
  // its size from its own kind's queue, so a dance-floor clearing
  // that removes a middle cell cannot shift a square's size onto a
  // round table (or a 10-seat size onto an 8-seat one).
  const gridKinds: Array<"round" | "square" | "oval"> = [
    ...Array.from({ length: spec.roundTables }, () => "round" as const),
    ...Array.from({ length: spec.squareTables ?? 0 }, () => "square" as const),
    ...Array.from({ length: spec.ovalTables ?? 0 }, () => "oval" as const),
  ];
  const sizeQueues: Record<"round" | "square" | "oval", number[]> = {
    round: [...roundSizes],
    square: Array.from({ length: spec.squareTables ?? 0 }, () => spec.seatsPerSquare ?? 8),
    oval: Array.from({ length: spec.ovalTables ?? 0 }, () => spec.seatsPerOval ?? 10),
  };
  const cells: Array<{ r: number; c: number; i: number }> = [];
  for (let i = 0; i < gridTables; i++) {
    cells.push({ r: Math.floor(i / cols), c: i % cols, i });
  }
  return {
    spec, tables: [], notes: [], n: 0, seatsPerLong,
    gridTables, scale, cols, xs, ys, placement,
    gridKinds, sizeQueues, cells,
  };
}

// v2.6 (P1-1): a head table is drawn FIRST, at the front — a long
// table lying along the top of the hall — and the round rows start
// 15% lower so nothing sits on it. Its seat count is rounded down
// to even, like every long table. y 17 (not 12): the map draws the
// stage bar at y 2–9, and the head table's footprint must start
// below it — at y 12 the head table sat ON the stage, and the
// creation-path gate (which checks the stage) refused the hall
// live while the generator's own gate (which skipped the stage)
// passed it. One geometry, one gate.
function placeHeadTable(build: LayoutBuild): void {
  const { spec } = build;
  if (!spec.headTable) return;
  // v2.6 (live fix): with a head table the round tables shrink to
  // compact scale — stage + head table + full-size rows + entrance
  // do not fit in one hall, and the host's hall must not silently
  // lose its last row to the entrance.
  const headSeats = (spec.headTableSeats ?? 12) % 2 === 0 ? (spec.headTableSeats ?? 12) : (spec.headTableSeats ?? 12) - 1;
  build.n++;
  build.tables.push({
    label: `T-${String(build.n).padStart(2, "0")}`,
    kind: "long",
    x: 50,
    y: 17,
    vip: true,
    seats: headSeats,
    hPct: longTableHeightPct(headSeats),
    orient: "h",
    displayName: "Head Table",
  });
  for (let i = 0; i < build.ys.length; i++) build.ys[i] += 15;
  build.notes.push("The head table sits at the front of the hall, facing the room.");
}

// Which middle-column cells a clearing would remove, nearest the
// floor centre first, until no middle table overlaps the floor.
// Used both to apply the clearing and to offer it as the fix for
// a hall generated without it (so the offered count is the real
// one, not a guessed constant).
function middleCellsToClear(
  build: LayoutBuild,
  list: Array<{ r: number; c: number; i: number }>,
): Array<{ r: number; c: number; i: number }> {
  const { xs, ys, scale, gridKinds } = build;
  const middle = list
    .filter((cell) => cell.c === 1)
    .sort((a, b) => Math.abs(ys[a.r] - 50) - Math.abs(ys[b.r] - 50));
  const removed: Array<{ r: number; c: number; i: number }> = [];
  const remaining = [...list];
  for (const cell of middle) {
    // The probe uses the cell's own kind: an oval's footprint is
    // wider than a round table's, so a round probe would call a
    // middle oval clear when it still covers the floor.
    const stillOverlapping = remaining.some(
      (c) =>
        c.c === 1 &&
        tableOverlapsDanceFloor({
          label: "T",
          kind: gridKinds[c.i],
          x: xs[1],
          y: ys[c.r],
          ...(scale !== 1 ? { scale } : {}),
        }),
    );
    if (!stillOverlapping) break;
    removed.push(cell);
    remaining.splice(remaining.indexOf(cell), 1);
  }
  return removed;
}

// v2.7 (P2-3): a centre clearing for the dance floor. In a 3-column
// hall the middle column (x 50) covers the dance floor (x 37–63,
// y 35–65). Clearing removes middle-column cells nearest the
// floor's centre (y 50) — cost: 2 tables in a 10-table hall, 3 in
// an 11–12-table hall, where the bottom middle table's top edge
// still grazes the floor — and the floor is free. The grid shape
// does not change; cells simply stay empty. The removal is greedy
// (remove until no middle table overlaps the floor) and the note
// states the ACTUAL count, because a fixed "2" was wrong for 12
// tables (the bottom middle table at y 72 still overlapped).
function applyDanceFloorClearing(build: LayoutBuild): void {
  const { spec } = build;
  if (!spec.danceFloorClearing || build.cols !== 3) return;
  const toRemove = middleCellsToClear(build, build.cells);
  for (const cell of toRemove) {
    const idx = build.cells.indexOf(cell);
    if (idx >= 0) build.cells.splice(idx, 1);
  }
  const clearedTables = toRemove.length;
  if (clearedTables > 0) {
    // The note counts tables, not round tables — a mixed grid can
    // lose a square or an oval to the clearing too.
    const noun =
      (spec.squareTables ?? 0) + (spec.ovalTables ?? 0) > 0
        ? "tables"
        : "round tables";
    build.notes.push(
      clearedTables === 1
        ? `One table was left out to clear the dance floor — this hall seats ${build.gridTables - 1} ${noun} instead of ${build.gridTables}.`
        : `${clearedTables} tables were left out to clear the dance floor — this hall seats ${build.gridTables - clearedTables} ${noun} instead of ${build.gridTables}.`,
    );
  }
}

/** Draw the grid tables into the remaining cells, in reading order. */
function placeGridTables(build: LayoutBuild): void {
  const { spec, xs, ys, scale, gridKinds, sizeQueues } = build;
  for (let i = 0; i < build.cells.length; i++) {
    const { r, c, i: g } = build.cells[i];
    const kind = gridKinds[g];
    build.n++;
    build.tables.push({
      label: `T-${String(build.n).padStart(2, "0")}`,
      kind,
      x: xs[c],
      y: ys[r],
      // VIP is a round-table thing in the generator: the first
      // vipTables ROUND tables in reading order.
      vip: kind === "round" && i < spec.vipTables,
      seats: sizeQueues[kind].shift() ?? spec.seatsPerRound,
      ...(scale !== 1 ? { scale } : {}),
    });
  }
}

/** Long tables in two columns with a centre aisle (the banquet hall
 * in Shady's photo). Rows fill front to back; the grid-fit check
 * already proved they clear each other. */
function placeLongTablesGrid(build: LayoutBuild): void {
  const gridYs = longGridRowYs(build.spec.longTables, build.seatsPerLong);
  for (let i = 0; i < build.spec.longTables; i++) {
    build.n++;
    const r = Math.floor(i / 2);
    const c = i % 2;
    build.tables.push({
      label: `T-${String(build.n).padStart(2, "0")}`,
      kind: "long",
      x: LONG_GRID_X[c],
      y: gridYs[r],
      vip: false,
      seats: build.seatsPerLong,
      hPct: longTableHeightPct(build.seatsPerLong),
    });
  }
  build.notes.push("Long tables stand in two columns with a centre aisle.");
}

/** Long tables stacked vertically on the far sides. Stack two per
 * side, centred on y 61 (the demo position): the stack's total
 * height decides the centres, so short tables sit closer together
 * and tall ones never run off the canvas. */
function placeLongTablesVertical(build: LayoutBuild): void {
  const { seatsPerLong } = build;
  const heights = Array.from({ length: build.spec.longTables }, () =>
    longTableHeightPct(seatsPerLong),
  );
  const perSide: number[][] = [[], []];
  heights.forEach((h, i) => perSide[i % 2].push(h));
  // The i-th long table goes to side i%2, position floor(i/2) in its stack.
  const sideStacks: Array<Array<{ h: number; y: number }>> = [[], []];
  for (const side of [0, 1]) {
    const hs = perSide[side];
    const total = hs.reduce((a, b) => a + b, 0) + (hs.length - 1) * 4;
    let y = 61 - total / 2;
    for (const h of hs) {
      sideStacks[side].push({ h, y: y + h / 2 });
      y += h + 4;
    }
  }
  for (let i = 0; i < build.spec.longTables; i++) {
    build.n++;
    const side = i % 2;
    const slot = sideStacks[side][Math.floor(i / 2)];
    build.tables.push({
      label: `T-${String(build.n).padStart(2, "0")}`,
      kind: "long",
      x: side === 0 ? 6.5 : 93.5,
      y: slot.y,
      vip: false,
      seats: seatsPerLong,
      hPct: slot.h,
    });
  }
}

/** One horizontal long table along the bottom of the hall. */
function placeLongTablesHorizontal(build: LayoutBuild): void {
  build.n++;
  build.tables.push({
    label: `T-${String(build.n).padStart(2, "0")}`,
    kind: "long",
    x: 50,
    y: 89,
    vip: false,
    seats: build.seatsPerLong,
    hPct: longTableHeightPct(build.seatsPerLong),
    orient: "h",
  });
  build.notes.push("The long table lies along the bottom of the hall — the sides are full of round tables.");
}

/** Place the long tables with the placement decided before the rows
 * were drawn — `placement` was decided before the rows were drawn
 * (above) — the long tables are placed with the same decision. */
function placeLongTables(build: LayoutBuild): void {
  if (build.placement === "grid") placeLongTablesGrid(build);
  else if (build.placement === "vertical") placeLongTablesVertical(build);
  else if (build.placement === "horizontal") placeLongTablesHorizontal(build);
}

// The dance floor survives only when the spec asked for it AND no
// table sits on it (2-column halls). With 3–5 columns the middle
// column covers it — say so once, on the review screen.
function resolveDanceFloor(build: LayoutBuild): {
  danceFloor: boolean;
  danceFloorFix: GeneratedLayout["danceFloorFix"];
} {
  const { spec } = build;
  const danceFloor =
    spec.danceFloor && !build.tables.some((t) => tableOverlapsDanceFloor(t));
  let danceFloorFix: GeneratedLayout["danceFloorFix"] = null;
  if (spec.danceFloor && !danceFloor) {
    build.notes.push("No dance floor fits with this many tables.");
    // v2.7 (P2-3): a 3-column hall (9–12 round tables) can clear the
    // centre instead of shrinking to 8 — cost 2 tables in a 10-table
    // hall, 3 in an 11–12-table hall — offered as the fix. The cost
    // is computed from the same greedy rule that applies the
    // clearing, so the offered count is the real one. Above 12 the
    // room is too full to clear; the old reduce-to-8 fix is still
    // the answer there. v2.28: the count is GRID tables (round +
    // square + oval) — the field keeps its name (nothing consumes
    // it yet) but carries the grid count.
    if (build.gridTables >= 9 && build.gridTables <= 12 && !spec.danceFloorClearing) {
      const cost = middleCellsToClear(build, build.cells).length;
      danceFloorFix = { action: "reserve-centre-clearing", roundTables: build.gridTables - cost };
    } else if (build.gridTables > 8) {
      danceFloorFix = { action: "reduce-round-to-8", roundTables: 8 };
    }
  }
  return { danceFloor, danceFloorFix };
}

export function generateLayout(spec: HallSpec): GeneratedLayout {
  const problems = validateHallSpec(spec);
  if (problems.length > 0) throw new Error(problems[0]);
  const build = startLayoutBuild(spec);
  placeHeadTable(build);
  applyDanceFloorClearing(build);
  placeGridTables(build);
  placeLongTables(build);
  const { danceFloor, danceFloorFix } = resolveDanceFloor(build);
  // The generator proves its own map: a failing layout is a generator
  // bug, caught here — never a map the host sees. The gate runs
  // against the GENERATED feature list (stage / entrance positions,
  // screen, auction area included): exactly the list createCustomVenue
  // validates when the venue is created with it, so a hall that
  // passes here cannot fail at creation (v2.6 live bug: the banquet
  // hall passed its tests and failed live on a different gate).
  const features = specFeatures(spec, danceFloor);
  const failures = validateCustomLayout(build.tables, features);
  if (failures.length > 0) {
    throw new Error(
      `This hall does not fit — ${failures[0]}`,
    );
  }
  return { tables: build.tables, danceFloor, features, notes: build.notes, danceFloorFix };
}

/** A generated (or edited) layout as preview tables with all seats
 * FREE — what the picker and the review screen draw. */
export function layoutTablesToPreview(layout: TableSpec[]): import("../types").TableWithSeats[] {
  return layout.map((spec) => ({
    id: `preview-${spec.label}`,
    eventId: "",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    // v2.6 UI (picker fix): the preview is the map the host judges
    // the hall by - it must carry the spec's orientation, height,
    // accessibility and display name. Dropping `orient` made every
    // horizontal banquet table render as a vertical bar stacked on
    // the stage (caught on the picker screenshot, 2026-12-03).
    orient: spec.orient,
    hPct: spec.hPct,
    accessible: spec.accessible,
    displayName: spec.displayName,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `preview-${spec.label}-${i + 1}`,
      tableId: `preview-${spec.label}`,
      eventId: "",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })),
  }));
}

/**
 * Derive a HallSpec back from a table list (the Settings editor's
 * "Reset" needs a spec to re-generate from).
 *
 * Fidelity contract (twin/vision proof round): Reset must redraw
 * the hall the host REQUESTED, not merely a hall that looks like
 * the drawn one. So mixed round sizes come back as tableGroups
 * (run-length, reading order — homogenising to the first size
 * silently dropped seats), a head table comes back as a head
 * table (not a side long table), and when the caller passes the
 * venue's stored features, the dance floor / stage / screen /
 * auction / entrance choices come from that record — a declined
 * dance floor stays declined even though the centre is clear.
 * Without features (legacy venues) the dance floor is inferred
 * from the tables, as before. Known loss, by design of the spec
 * shape: mixed long/square/oval sizes have no group field and
 * redraw at the first size (pinned in tests/twin-vision-proof).
 */
export function tablesToSpec(
  tables: TableSpec[],
  features?: HallFeature[] | null,
): import("./venue-parsing").HallSpec {
  const byLabel = (a: TableSpec, b: TableSpec) =>
    a.label.localeCompare(b.label, undefined, { numeric: true });
  const rounds = tables.filter((t) => t.kind === "round").sort(byLabel);
  const squares = tables.filter((t) => t.kind === "square");
  const ovals = tables.filter((t) => t.kind === "oval");
  // The generator's head table is the one named long table lying
  // across the front; a bottom horizontal long (9-16 rounds) sits
  // at the back and is never mistaken for it.
  const head = tables.find(
    (t) =>
      t.kind === "long" &&
      t.displayName === "Head Table" &&
      t.orient === "h" &&
      t.x >= 40 && t.x <= 60 && t.y < 30,
  );
  const longs = tables.filter((t) => t.kind === "long" && t !== head);
  const danceFloor = features
    ? features.some((f) => f.label === "DANCE FLOOR")
    : !tables.some((t) => tableOverlapsDanceFloor(t));
  // v2.28: the clearing inference runs on GRID tables (round +
  // square + oval — a square in the middle column covers the floor
  // just like a round one), and the probe uses the oval footprint
  // when any oval exists (widest). The restored count still lands
  // on roundTables: cleared middle cells sit in the upper-middle
  // rows, where rounds live unless the hall has almost no rounds —
  // a mixed hall with a clearing and almost no rounds is the one
  // case Reset may misplace, and it is recorded as such.
  const grid = [...rounds, ...squares, ...ovals];
  const probeKind = ovals.length > 0 ? "oval" : "round";
  // v2.12 (Wave 3, Worker C): a dance-floor centre clearing must
  // survive Reset. The stored tables carry no spec — the clearing is
  // only visible as a GAP: with the floor free (danceFloor above)
  // and a middle-column row (x 50) empty where a table WOULD have
  // covered the floor, that row was cleared, not merely absent. A
  // missing cell outside the floor band (e.g. the last row of a
  // partial grid) is not a clearing, and neither is a hall whose
  // middle column covers the floor (danceFloor false there, so this
  // block never runs). The cleared count restores the ORIGINAL round
  // count — the stored tables are already post-clearing (12 tables
  // with a clearing store 9) — and the clearing only applies to
  // 9–12 round tables (validateCustomLayout's rule), so a gap in a
  // bigger hall never invents one. Reset then re-generates the exact
  // map the host saved, floor included.
  let danceFloorClearing: boolean | undefined;
  let roundTables = rounds.length;
  // A 3-column hall is the only shape a clearing applies to — and
  // its front middle table always survives a clearing (the front row
  // never reaches the floor), so a stored map with NO table near x 50
  // is a 2-column hall, not a cleared one. Without this guard an
  // 8-table hall (x 24/76) would "gain" a clearing from its empty
  // middle.
  const hasMiddleColumn = grid.some((t) => Math.abs(t.x - 50) <= 12);
  if (danceFloor && grid.length > 0 && hasMiddleColumn) {
    const scale = grid[0]?.scale ?? 1;
    const rowYs = [...new Set(grid.map((t) => t.y))].sort((a, b) => a - b);
    let cleared = 0;
    for (let i = 0; i < rowYs.length; i++) {
      const y = rowYs[i];
      // A middle table may have been nudged a step (5%) by the
      // editor; 12% tolerance still separates it from the side
      // columns (x 20 / 80 in a 3-column hall).
      const hasMiddle = grid.some((t) => t.y === y && Math.abs(t.x - 50) <= 12);
      if (hasMiddle) continue;
      // The last row is ambiguous when it holds a single table: the
      // original grid's last row may have held one cell (no middle
      // to clear) or two (middle cleared) — both store the same map.
      // Take the minimal reading (no clearing there): Reset
      // re-generates the identical map either way, and the smaller
      // count is the spec the host most likely described.
      const isLastRow = i === rowYs.length - 1;
      const rowCount = grid.filter((t) => t.y === y).length;
      if (isLastRow && rowCount <= 1) continue;
      if (
        tableOverlapsDanceFloor({ label: "T", kind: probeKind, x: 50, y, scale })
      ) {
        cleared++;
      }
    }
    if (cleared > 0 && grid.length + cleared >= 9 && grid.length + cleared <= 12) {
      danceFloorClearing = true;
      roundTables = rounds.length + cleared;
    }
  }
  // Mixed round sizes -> tableGroups, run-length in reading order.
  // One size -> no groups; the scalar summary carries it. With a
  // clearing, the groups describe the DRAWN rounds (the cleared
  // cells' sizes were never drawn) and roundTables restores the
  // requested count — the redrawn map is identical either way.
  const groups: Array<{ count: number; seats: number }> = [];
  for (const t of rounds) {
    const last = groups[groups.length - 1];
    if (last && last.seats === t.seats) last.count++;
    else groups.push({ count: 1, seats: t.seats });
  }
  const stage = features?.find((f) => f.label === "STAGE");
  const entrance = features?.find((f) => f.label === "ENTRANCE");
  return {
    roundTables,
    seatsPerRound: rounds[0]?.seats ?? 10,
    ...(groups.length > 1 ? { tableGroups: groups } : {}),
    squareTables: squares.length,
    seatsPerSquare: squares[0]?.seats ?? 8,
    ovalTables: ovals.length,
    seatsPerOval: ovals[0]?.seats ?? 10,
    longTables: longs.length,
    seatsPerLong: longs[0]?.seats ?? 20,
    vipTables: rounds.filter((t) => t.vip).length,
    danceFloor,
    ...(danceFloorClearing ? { danceFloorClearing } : {}),
    ...(head ? { headTable: true, headTableSeats: head.seats } : {}),
    ...(features
      ? {
          ...(stage
            ? {
                stagePosition: (stage.x0 <= 5
                  ? "left"
                  : stage.x1 >= 95
                    ? "right"
                    : "front") as "left" | "right" | "front",
              }
            : {}),
          screen: features.some((f) => f.label === "SCREEN"),
          auctionArea: features.some((f) => f.label === "AUCTION"),
          ...(entrance
            ? {
                entrancePosition: (entrance.x1 <= 30
                  ? "left"
                  : entrance.x0 >= 70
                    ? "right"
                    : "centre") as "left" | "right" | "centre",
              }
            : {}),
        }
      : {}),
  };
}

/**
 * Find the next free grid slot for "Add a table" (front row first,
 * then the next row). Returns null when no slot fits — the button
 * says so instead of adding a broken table.
 */
export function nextFreeSlot(tables: TableSpec[]): { x: number; y: number } | null {
  // v2.28: the grid counts round + square + oval tables — an added
  // table takes the next grid cell whatever shape the hall already
  // holds. (The slot is always a grid cell: the editor's shape
  // picker adds round/square/oval there, and long tables through
  // their own side slots — see CustomVenueEditor.)
  const grid = tables.filter((t) => t.kind === "round" || t.kind === "square" || t.kind === "oval").length;
  const longs = tables.filter((t) => t.kind === "long");
  const next = grid + 1;
  if (next > MAX_ROUND_TABLES) return null;
  // Adding a round table beside long tables keeps the placement rule:
  // vertical long tables need the sides free (≤8 round tables); a
  // horizontal long table along the bottom allows up to 16.
  const verticalLongs = longs.filter((t) => t.orient !== "h").length;
  const horizontalLongs = longs.length - verticalLongs;
  if (verticalLongs > 0 && next > 8) return null;
  if (horizontalLongs > 0 && next > 16) return null;
  const hasOval = tables.some((t) => t.kind === "oval");
  const cols = columnsFor(next, hasOval);
  const xs = next === 1 ? [50] : COLUMN_X[cols];
  const rows = Math.ceil(next / cols);
  const scale = gridTableScale(next, hasOval);
  // S-4 (NIT-2): the generator draws grid rows on the narrow 1% pitch
  // when a horizontal long table lies along the bottom (placement ===
  // "horizontal", y 89) — the slot must use the same pitch, or it
  // lands up to 4.5% off-row (3 rows x 1.5%). A head table also
  // carries orient "h" but sits at the FRONT (y 17), and the
  // generator does NOT narrow the pitch for it — so only a horizontal
  // long in the bottom half counts. (The head table's own +15 row
  // shift is a separate pre-existing gap in nextFreeSlot, not fixed
  // here; see the S-4 report note.)
  const bottomLong = longs.some((t) => t.orient === "h" && t.y > 50);
  const ys = rowYs(rows, scale, bottomLong);
  // Rows must end clear of the entrance (y 94.5), footprint included —
  // five compact rows fit, six 0.7-scale rows fit, five full-size rows
  // do not.
  const lastY = ys[ys.length - 1];
  if (lastY + roundHalfHeightPct(scale) > 94) {
    return null;
  }
  const taken = new Set(tables.map((t) => `${t.x},${t.y}`));
  // Re-lay the whole round grid for the new count and take the slot
  // the new table would occupy — but only if the re-laid grid keeps
  // every existing table where it is. In practice the grid is stable
  // while the column count does not change; when it changes (8→9
  // tables: 2→3 columns) the existing tables move, so there is no
  // free slot to add into — return null and let the host use the
  // structured form instead.
  const prevCols = columnsFor(grid, hasOval);
  if (grid > 0 && prevCols !== cols) return null;
  const r = Math.floor((next - 1) / cols);
  const c = (next - 1) % cols;
  const slot = { x: xs[c], y: ys[r] };
  if (taken.has(`${slot.x},${slot.y}`)) return null;
  return slot;
}

/* ==================================================================
 * v2.6 (P0-5) — the four hall types (v2.23: theatre retired).
 *
 * Each type is a shape + a feature set + a segment story, drawn by a
 * generator through the SAME checkLayout gate as every other map — a
 * failing layout never ships. Feature geometry (stage, screen,
 * auction area, head table, paths, trees) is first-class data on the
 * venue row, not a label: the 3D view and the map render from it.
 * Every generator is proved by tests/hall-types.test.ts at all four
 * rendered widths (560/358/326/256px).
 * ================================================================== */

export type HallType = "gala" | "cabaret" | "garden" | "banquet";

/** The hall types a host can pick (v2.23). Any other stored
 * hall_type (a retired type on an old venue row) is never offered. */
export const OFFERED_HALL_TYPES: HallType[] = ["gala", "garden", "banquet"];

export interface HallTypeLayout {
  tables: TableSpec[];
  features: HallFeature[];
  danceFloor: boolean;
  notes: string[];
}

/**
 * Straight rows (P1-1 rows generator). Rows are labelled A, B, C…
 * from the stage; the first `vipRows` are VIP (speakers / front
 * rows) and the LAST row is the accessible row near the entrance.
 * Straight rows have no arc sag, so 15 rows × 20 seats = 300 fits
 * between the stage (y 9) and the entrance (y 94.5) at a 5.6% pitch
 * — proved by checkLayout, not assumed.
 *
 * v2.7 — curved rows (`{ curved: true }`): a row arc (sag 2.5%,
 * the same arc the retired Summit Hall's rows used) reads as a
 * theatre, not a classroom — but the arc costs vertical room. The
 * probe (2026-12-03) proved it: curved rows at the straight 5.6%
 * pitch PASS at 560px and FAIL at phone widths (adjacent rows
 * overlap 0.2–0.6% at 256–358px, where the fixed-px seat dots loom
 * largest). So curved rows run at a 6.6% pitch and cap at 12 rows
 * (240 seats): 13–15 curved rows are refused with a clear reason
 * ("curved rows fit 12 rows — use straight rows for 300 seats").
 * The gate below proves whichever shape is asked for at all four
 * widths; a curved layout that fails the gate is never returned.
 *
 * v2.23: the Theatre hall type that wrapped this generator was
 * retired from the options. The generator stays as the generic row
 * engine — existing row halls render from their stored tables, and
 * no new theatre event is offered.
 */
export function generateRowsLayout(
  rows = 15,
  seatsPerRow = 20,
  vipRows = 2,
  opts?: { curved?: boolean },
): TableSpec[] {
  const curved = opts?.curved ?? false;
  const maxRows = curved ? 12 : 15;
  // NOTE (v2.23): these two messages still say "theatre" — they are
  // allowlisted VERBATIM in src/lib/api.ts (KNOWN_PLAIN_ERRORS), so
  // rewording them here without updating that list would turn a 400
  // into a 500. The reword + allowlist sync belong in one change by
  // the api.ts owner; the strings are user-facing but generic.
  if (!Number.isInteger(rows) || rows < 1 || rows > maxRows) {
    throw new Error(
      curved
        ? `Curved rows fit up to ${maxRows} rows (240 seats) — use straight rows for 300 seats.`
        : "A theatre holds 1 to 15 rows.",
    );
  }
  if (!Number.isInteger(seatsPerRow) || seatsPerRow < 4 || seatsPerRow > 20) {
    throw new Error("A theatre row holds 4 to 20 seats.");
  }
  if (!Number.isInteger(vipRows) || vipRows < 0 || vipRows > rows) {
    throw new Error("VIP rows must be between 0 and the number of rows.");
  }
  const labels = "ABCDEFGHIJKLMNO".split("");
  const y0 = 13;
  const pitch = curved ? 6.6 : 5.6;
  const tables: TableSpec[] = labels.slice(0, rows).map((label, i) => ({
    label,
    kind: "row" as const,
    x: 50,
    y: y0 + i * pitch,
    vip: i < vipRows,
    seats: seatsPerRow,
    straight: !curved,
    ...(i === rows - 1 ? { accessible: true } : {}),
  }));
  const features: HallFeature[] = [
    { label: "STAGE", x0: 20, x1: 80, y0: 2, y1: 7 },
    { label: "SCREEN", x0: 35, x1: 65, y0: 2, y1: 5 },
    ENTRANCE_FEATURE,
  ];
  const failures = validateCustomLayout(tables, features);
  if (failures.length > 0) {
    throw new Error(`This hall does not fit — ${failures[0]}`);
  }
  return tables;
}

function roundTable(label: string, x: number, y: number, seats: number, opts?: { vip?: boolean; accessible?: boolean; displayName?: string }): TableSpec {
  return {
    label,
    kind: "round",
    x,
    y,
    vip: opts?.vip ?? false,
    seats,
    ...(opts?.accessible ? { accessible: true } : {}),
    ...(opts?.displayName ? { displayName: opts.displayName } : {}),
  };
}

/**
 * One hall-type spec per preset (row 3 (f)): the four near-identical
 * generate*Layout builders are now ONE table-driven generator
 * (generateHallTypeLayout below) over these data rows. A preset is
 * a shape + a feature set + a segment story — the data says where
 * the tables go, the builder draws them through the SAME
 * checkLayout gate as every other map.
 */
interface HallTypeSpec {
  /** How the tables are laid out. */
  build: "grid" | "positions" | "banquet";
  /** Grid: column x positions and row y positions. */
  gridXs?: number[];
  gridYs?: number[];
  /** Positions: explicit [x, y] per table. */
  positions?: Array<[number, number]>;
  /** Default seats per table (grid/positions). */
  seats: number;
  /** First N tables are VIP. */
  vipFirst: number;
  /** Gala: sponsor names for the first tables, in order. */
  sponsorNames?: string[];
  /** Grid: the row index whose tables are accessible. */
  accessibleRow?: number;
  /** Positions: the y whose tables are accessible. */
  accessibleY?: number;
  /** The feature list the twin draws. */
  features: HallFeature[];
  notes: string[];
  /** "features" = gate against the preset's own feature list;
   * "default" = gate against the default features (the banquet has
   * no stage of its own, but the creation path re-validates the
   * stored layout against the default features — the generator must
   * prove what creation proves, or the hall passes its tests and
   * fails live). */
  gate: "features" | "default";
  /** Banquet only: head-table seats and the long-table row ys. */
  banquetHeadSeats?: number;
  banquetLongYs?: number[];
}

const HALL_TYPE_SPECS: Record<HallType, HallTypeSpec> = {
  gala: {
    build: "grid",
    gridXs: [20, 50, 80],
    gridYs: [24, 42, 60, 78],
    seats: 10,
    vipFirst: 2,
    sponsorNames: ["Sponsor Table 1", "Sponsor Table 2"],
    accessibleRow: 3,
    features: [
      { label: "STAGE", x0: 15, x1: 85, y0: 2, y1: 9 },
      { label: "AUCTION", x0: 86, x1: 98, y0: 2, y1: 10 },
      ENTRANCE_FEATURE,
    ],
    notes: ["Sponsor tables sit at the front, nearest the stage.", "The auction area is marked at the front right."],
    gate: "features",
  },
  cabaret: {
    build: "positions",
    positions: [
      [25, 28], [50, 28], [75, 28],
      [15, 48], [38, 48], [62, 48], [85, 48],
      [25, 68], [50, 68], [75, 68],
    ],
    seats: 10,
    vipFirst: 2,
    accessibleY: 68,
    features: [
      { label: "STAGE", x0: 15, x1: 85, y0: 6, y1: 10 },
      { label: "SCREEN", x0: 30, x1: 70, y0: 2, y1: 6 },
      { label: "PERFORMANCE FLOOR", x0: 40, x1: 60, y0: 11, y1: 17 },
      ENTRANCE_FEATURE,
    ],
    notes: ["Every table faces the stage — no table has its back to the show.", "The floor in front of the stage is a performance space, not a dance floor."],
    gate: "features",
  },
  garden: {
    build: "positions",
    positions: [
      [24, 26], [50, 22], [76, 26],
      [18, 52], [50, 58], [82, 52],
      [32, 82], [68, 82],
    ],
    seats: 10,
    vipFirst: 0,
    accessibleY: 82,
    features: [
      { label: "COVERED AREA", x0: 35, x1: 65, y0: 2, y1: 9 },
      { label: "TREES", x0: 2, x1: 10, y0: 14, y1: 26 },
      { label: "TREES", x0: 90, x1: 98, y0: 14, y1: 26 },
      { label: "PATH", x0: 44, x1: 56, y0: 70, y1: 94 },
      ENTRANCE_FEATURE,
    ],
    notes: ["Tables sit in loose clusters with paths between them — no walls.", "Trees are soft markers, not walls."],
    gate: "features",
  },
  banquet: {
    build: "banquet",
    seats: 16,
    vipFirst: 0,
    banquetHeadSeats: 12,
    banquetLongYs: [32, 49, 66, 83],
    features: [ENTRANCE_FEATURE],
    notes: ["Long tables only — the head table sits at the front, facing the room."],
    gate: "default",
  },
};

/**
 * The one table-driven hall-type generator: the spec row says where
 * the tables go, this draws them and proves them through the gate.
 * The four generate*Layout functions below are thin named entry
 * points over it (their signatures are the public API the tests and
 * the picker use); the logic lives here, once.
 */
export function generateHallTypeLayout(
  type: HallType,
  opts?: { roundTables?: number; seatsPerRound?: number; longTables?: number; seatsPerLong?: number },
): HallTypeLayout {
  const spec = HALL_TYPE_SPECS[type];
  if (!spec) throw new Error(`Unknown hall type: ${type}`);
  let tables: TableSpec[];
  if (spec.build === "banquet") {
    tables = buildBanquetTables(spec, opts?.longTables ?? 4, opts?.seatsPerLong ?? 16);
  } else if (spec.build === "grid") {
    tables = buildGalaTables(spec, opts?.roundTables ?? 12, opts?.seatsPerRound ?? 10);
  } else {
    tables = buildPositionedTables(spec);
  }
  const failures = validateCustomLayout(tables, spec.gate === "default" ? undefined : spec.features);
  if (failures.length > 0) throw new Error(`This hall does not fit — ${failures[0]}`);
  // Fresh copies: the spec rows are shared data, and a caller that
  // mutates a returned layout must never mutate the preset itself.
  return {
    tables,
    features: spec.features.map((f) => ({ ...f })),
    danceFloor: false,
    notes: [...spec.notes],
  };
}

/** Gala — round tables + wide stage + auction area + named sponsor tables at the front. */
function buildGalaTables(spec: HallTypeSpec, roundTables: number, seatsPerRound: number): TableSpec[] {
  const xs = spec.gridXs!;
  const ys = spec.gridYs!;
  const tables: TableSpec[] = [];
  for (let i = 0; i < roundTables; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    tables.push(
      roundTable(`T-${String(i + 1).padStart(2, "0")}`, xs[c], ys[r], seatsPerRound, {
        vip: i < (spec.vipFirst ?? 0),
        displayName: spec.sponsorNames?.[i],
        accessible: spec.accessibleRow !== undefined && r === spec.accessibleRow,
      }),
    );
  }
  return tables;
}

/** Cabaret / garden — round tables at fixed positions, facing the stage. */
function buildPositionedTables(spec: HallTypeSpec): TableSpec[] {
  return (spec.positions ?? []).map(([x, y], i) =>
    roundTable(`T-${String(i + 1).padStart(2, "0")}`, x, y, spec.seats, {
      vip: i < (spec.vipFirst ?? 0),
      accessible: spec.accessibleY !== undefined && y === spec.accessibleY,
    }),
  );
}

/** Banquet / Long-table — long tables only + one long head table at the front. */
function buildBanquetTables(spec: HallTypeSpec, longTables: number, seatsPerLong: number): TableSpec[] {
  if (!Number.isInteger(longTables) || longTables < 1 || longTables > 4) {
    throw new Error("A banquet holds 1 to 4 long tables.");
  }
  if (!Number.isInteger(seatsPerLong) || seatsPerLong < 8 || seatsPerLong > 20 || seatsPerLong % 2 !== 0) {
    throw new Error("Long tables hold 8 to 20 seats, an even number.");
  }
  const headSeats = spec.banquetHeadSeats ?? 12;
  const tables: TableSpec[] = [
    {
      label: "T-01",
      kind: "long",
      x: 50,
      y: 17,
      vip: true,
      seats: headSeats,
      hPct: longTableHeightPct(headSeats),
      orient: "h",
      displayName: "Head Table",
    },
  ];
  const ys = spec.banquetLongYs ?? [];
  for (let i = 0; i < longTables; i++) {
    tables.push({
      label: `T-${String(i + 2).padStart(2, "0")}`,
      kind: "long",
      x: 50,
      y: ys[i],
      vip: false,
      seats: seatsPerLong,
      hPct: longTableHeightPct(seatsPerLong),
      orient: "h",
      ...(i === longTables - 1 ? { accessible: true } : {}),
    });
  }
  return tables;
}

export function generateGalaLayout(roundTables = 12, seatsPerRound = 10): HallTypeLayout {
  return generateHallTypeLayout("gala", { roundTables, seatsPerRound });
}

export function generateCabaretLayout(): HallTypeLayout {
  return generateHallTypeLayout("cabaret");
}

export function generateGardenLayout(): HallTypeLayout {
  return generateHallTypeLayout("garden");
}

export function generateBanquetLayout(longTables = 4, seatsPerLong = 16): HallTypeLayout {
  return generateHallTypeLayout("banquet", { longTables, seatsPerLong });
}

export const HALL_TYPE_GENERATORS: Record<HallType, () => HallTypeLayout> = {
  gala: () => generateGalaLayout(),
  cabaret: () => generateCabaretLayout(),
  garden: () => generateGardenLayout(),
  banquet: () => generateBanquetLayout(),
};

/**
 * Segment-correct defaults a hall type pre-fills at creation (P0-5).
 * Gala → private links, VIP-heavy (the picker already makes its front
 * tables VIP). Banquet → private links and host-assigned seating by
 * default (the wedding rule: self-pick is a risk at a banquet, a
 * relief at a company dinner).
 */
export const HALL_TYPE_DEFAULTS: Record<
  HallType,
  { linkMode: "private" | "general"; generalOpen: boolean; hostAssigned: boolean }
> = {
  gala: { linkMode: "private", generalOpen: false, hostAssigned: false },
  cabaret: { linkMode: "private", generalOpen: false, hostAssigned: false },
  garden: { linkMode: "private", generalOpen: false, hostAssigned: false },
  banquet: { linkMode: "private", generalOpen: false, hostAssigned: true },
};

export function hallTypeLayout(type: HallType): HallTypeLayout {
  const gen = HALL_TYPE_GENERATORS[type];
  if (!gen) throw new Error(`Unknown hall type: ${type}`);
  return gen();
}
