/**
 * Layout generation — geometry: caps, compact tiers, grid scale/rows,
 * long-table placement, and the dance-floor overlap predicate.
 * Split verbatim from layout-generation.ts (god-file extraction);
 * the public API stays on the layout-generation barrel. COLUMN_X and
 * columnsFor are exported for the sibling modules only — not barrel API.
 */
import type { HallFeature, TableSpec } from "@/lib/types";
import { DANCE_FLOOR_FEATURE, HALL_ASPECT, ROUND_TABLE_H_PCT, SEAT_ORBIT } from "@/lib/shared/hall-geometry";
import { longTableHeightPct, tableFootprint } from "@/lib/shared/layout-check";
import { seatDotPx } from "@/lib/shared/seat-pixels";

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

export const COLUMN_X: Record<number, number[]> = {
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
export function columnsFor(gridTables: number, hasOval = false): number {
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
