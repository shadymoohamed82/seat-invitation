/**
 * Hall geometry — the single source of truth for the twin-map plan
 * geometry (row 3 (h), feature boundaries; moved verbatim from
 * src/lib/layout.ts).
 *
 * HOME — why shared, not behind the seating barrel: SeatMap, Hall3D
 * and the editor are client components and need these values by
 * value; a leaf a client component needs lives in shared, never
 * behind a server barrel (D-3B1-2/3 — the barrel carries db code
 * and would pull `pg` into the client bundle). The seating public
 * index re-exports this module, so server callers have one surface.
 * Geometry types live in src/lib/types.ts (step 0c); the old
 * layout.ts type re-exports died in this step.
 *
 * Hall layout — the single source of truth for the twin-map geometry.
 *
 * The hall is a plan: tables have (x, y) positions on a 100 × 128 plan
 * (stage at the top, entrance at the bottom), and the on-screen twin map
 * is drawn from the same data the booking engine uses. The layout below
 * matches the approved hall-twin image: 8 round tables (T-01…T-08, 10
 * seats each) around a central wooden dance floor, 2 LONG tables
 * (T-09, T-10, 20 seats each) standing VERTICALLY on the far sides,
 * VIP tables T-01/T-02 nearest the stage.
 *
 * WHY THIS FILE EXISTS (v1.1 — the map-overlap fix): v1 placed the long
 * tables HORIZONTALLY at x=5 / x=95 with a 34%-wide box, so they hung
 * 12% off the canvas on each side and sat directly on top of the round
 * columns (T-04 / T-07) — and the round-table rows were spaced 20%
 * apart while a seat ring is ~19.8% tall, so adjacent rows touched.
 * The dashboard looked like a pile of dots. The geometry is therefore
 * checked, not eyeballed: `checkLayout` below computes every table's
 * footprint (table box + seat dots, which are fixed px and so relatively
 * bigger on a phone screen) and reports any overlap or off-canvas table.
 * `tests/layout.test.ts` runs it at desktop (560px) and phone (358px)
 * widths. If you change a coordinate or a SeatMap size, the test must
 * still pass — that is the contract.
 *
 * Coordinates are % of the container: x is % of width, y is % of height.
 * The container's aspect ratio is 100/128, so a round table's box height
 * in % is width / 1.28 (that keeps it circular in pixels).
 *
 * Hall layout — the single source of truth for the twin-map geometry.
 *
 * The hall is a plan: tables have (x, y) positions on a 100 × 128 plan
 * (stage at the top, entrance at the bottom), and the on-screen twin map
 * is drawn from the same data the booking engine uses. The layout below
 * matches the approved hall-twin image: 8 round tables (T-01…T-08, 10
 * seats each) around a central wooden dance floor, 2 LONG tables
 * (T-09, T-10, 20 seats each) standing VERTICALLY on the far sides,
 * VIP tables T-01/T-02 nearest the stage.
 *
 * WHY THIS FILE EXISTS (v1.1 — the map-overlap fix): v1 placed the long
 * tables HORIZONTALLY at x=5 / x=95 with a 34%-wide box, so they hung
 * 12% off the canvas on each side and sat directly on top of the round
 * columns (T-04 / T-07) — and the round-table rows were spaced 20%
 * apart while a seat ring is ~19.8% tall, so adjacent rows touched.
 * The dashboard looked like a pile of dots. The geometry is therefore
 * checked, not eyeballed: `checkLayout` below computes every table's
 * footprint (table box + seat dots, which are fixed px and so relatively
 * bigger on a phone screen) and reports any overlap or off-canvas table.
 * `tests/layout.test.ts` runs it at desktop (560px) and phone (358px)
 * widths. If you change a coordinate or a SeatMap size, the test must
 * still pass — that is the contract.
 *
 * Coordinates are % of the container: x is % of width, y is % of height.
 * The container's aspect ratio is 100/128, so a round table's box height
 * in % is width / 1.28 (that keeps it circular in pixels).
 */
import type { HallFeature, LayoutKind, TableKind } from "@/lib/types";

/**
 * Seats per table, by kind — the SAME limits the editor enforces
 * (src/components/CustomVenueEditor.tsx) and the generator/vision
 * paths must respect: a generated layout that breaks these is
 * refused by validateCustomLayout, never stored. Long tables step
 * by 2 (seats run down both sides, so the sides must stay balanced);
 * the rest step by 1. Square caps at 8: three seats on one side
 * would put 12px dots 12.8px apart on a phone map (the dot-gap rule
 * in tests/layout.test.ts needs >1px of gap).
 *
 * v2.28 NOTE — why long tables start at 8, not 10: the editor used
 * to say 10, and the first draft of this round kept 10. But four
 * rows of 10-seat long tables do not fit the 100×128 plan at ANY
 * width — four 21%-tall footprints are 96% of the room before any
 * gap, against 85.5% between the stage and the entrance — so
 * Shady's photo hall (eight long tables, ~8 chairs each, 2 columns
 * × 4 rows) could not be drawn at all. Shortening the tables to
 * make 10 fit breaks the tap-target rule instead (a 10-seat table
 * short enough to fit four rows spaces its seats 11.5px apart at
 * phone width, inside the 12px tap-target half-width). Eight is
 * the smallest real banquet table — the photo proves it — and four
 * 8-seat rows fit with a 1.7% gap and every tap rule green. The
 * 4-seat table from the photo bug is still refused (clamped to 8
 * with a warning). If the 10-seat floor is ever wanted back, the
 * plan itself has to change first.
 */
export const TABLE_SEAT_LIMITS: Record<
  Exclude<TableKind, "row">,
  { min: number; max: number; step: number }
> = {
  round: { min: 6, max: 12, step: 1 },
  long: { min: 8, max: 20, step: 2 },
  square: { min: 4, max: 8, step: 1 },
  // Oval caps at 10, not 12: 11+ seats squeeze the ellipse ends so
  // the smallest chord falls below the 1px dot-gap at phone widths
  // (11 seats: 0.54px at 256px; 12: -0.28px — the dots touch).
  oval: { min: 6, max: 10, step: 1 },
};
/** Rows (the retired theatre shape, still rendered for old halls). */
export const ROW_SEAT_LIMITS = { min: 4, max: 20, step: 1 };


/**
 * Legacy rows (v1.2) — the retired cinema-rows shape, still rendered
 * for old halls. The row geometry below stays here (it is pixel
 * geometry, moving with SeatMap in Builder 3); the cinema LAYOUT
 * itself (LEGACY_CINEMA_LAYOUT) lives in the seating feature
 * (src/features/seating/demo-layout.ts).
 */
export const LEGACY_ROW_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H"];
export const LEGACY_ROW_SEATS = 16;
export const ROW_X0_PCT = 8; // leftmost seat centre, % of map width
export const ROW_X1_PCT = 92; // rightmost seat centre
export const ROW_AISLE_X0_PCT = 46; // centre aisle, % of map width
export const ROW_AISLE_X1_PCT = 54;
export const ROW_SAG_PCT = 2.5; // arc sag, % of map height
export const ROW_BOX_H_PCT = 6.5; // row box height, % of map height
export const LEGACY_ROW_Y = [18, 27.5, 37, 46.5, 56, 65.5, 75, 84.5];

/**
 * Map-% position of one seat in a row of seats.
 * Left half (indices 0–7) runs x 8→44, right half (8–15) runs x 56→92;
 * y follows the arc: centre seats are ROW_SAG_PCT closer to the stage.
 * Every row table renders through these positions; a straight row
 * passes straight=true so its drawn seats are sag-free exactly as
 * its footprint is (see tableFootprint) — gate and drawing agree.
 */
export function rowSeatMapPos(
  rowY: number,
  seatIndex: number,
  seatCount: number = LEGACY_ROW_SEATS,
  straight: boolean = false,
): { x: number; y: number } {
  const half = Math.ceil(seatCount / 2);
  const side = seatIndex < half ? 0 : 1;
  const idx = side === 0 ? seatIndex : seatIndex - half;
  const count = side === 0 ? half : seatCount - half;
  const x =
    side === 0
      ? ROW_X0_PCT + (idx / Math.max(1, count - 1)) * (44 - ROW_X0_PCT)
      : 56 + (idx / Math.max(1, count - 1)) * (ROW_X1_PCT - 56);
  // u is -1 at the far left, +1 at the far right, 0 at the centre aisle.
  const u = (x - 50) / 42;
  // A straight row has NO sag — the drawn seats must match the
  // footprint the gate proved (layout-check treats straight rows
  // as sag-free; drawing the arc anyway pushed centre seats
  // 2.5% into the row above that the gate had cleared).
  const y = straight ? rowY : rowY - ROW_SAG_PCT * (1 - u * u);
  return { x, y };
}

/** SeatMap geometry — these constants MUST match src/components/SeatMap.tsx. */
export const HALL_ASPECT = 100 / 128; // container aspect ratio (w/h)
export const ROUND_TABLE_W_PCT = 15; // round table box, % of container width
export const ROUND_TABLE_H_PCT = ROUND_TABLE_W_PCT / 1.28; // % of height
export const SEAT_ORBIT = 1.15; // seat dots sit at 50 + 50*cos*ORBIT (% of box)
export const LONG_TABLE_W_PCT = 6.5; // vertical long table box, % of width
export const LONG_TABLE_H_PCT = 42; // vertical long table box, % of height
export const LONG_TABLE_OVERHANG = 0.1; // seats sit 10% of box width outside the box
/** Short side of a HORIZONTAL long table, % of hall height: the 6.5%
 * box width turned 90° (height-% = width-% × aspect, so 6.5% of
 * width is 5.08% of height). */
export const LONG_TABLE_SHORT_H_PCT = LONG_TABLE_W_PCT * HALL_ASPECT;

/** Square table box — the same box as a round table (15% × 11.7%),
 * so a square drops into the round grid with no pitch or column
 * change: same footprint, same seat-dot spacing, same gate. */
export const SQUARE_TABLE_W_PCT = 15;
export const SQUARE_TABLE_H_PCT = SQUARE_TABLE_W_PCT / 1.28;
/** Oval table box — wider than a round table (20% × 11.7%), same
 * height, so the row pitch is unchanged but the footprint is wider:
 * an oval hall caps at 3 columns (see columnsFor in custom-venue). */
export const OVAL_TABLE_W_PCT = 20;
export const OVAL_TABLE_H_PCT = SQUARE_TABLE_H_PCT;
/** How far a square/oval seat sits outside the table edge, % of the
 * box side it hangs off — the same 10% overhang long tables use. */
export const SQUARE_SEAT_OVERHANG_PCT = 10;

/**
 * Position of one seat on a SQUARE table, in % of the table's box
 * (0–100, with the 10% overhang outside it). Seats split as evenly
 * as possible across the four sides — top, right, bottom, left —
 * so 8 seats is 2 per side, 5 is 2/1/1/1. Shared by the 2D SeatMap
 * and the 3D view, so the two can never disagree about where a seat
 * is. The side order is fixed (top first), so seat 1 is always the
 * top side's first seat.
 */
export function squareSeatPos(
  seatIndex: number,
  seatCount: number,
): { px: number; py: number } {
  const base = Math.floor(seatCount / 4);
  const rem = seatCount % 4;
  const counts = [0, 1, 2, 3].map((s) => base + (s < rem ? 1 : 0));
  let idx = seatIndex;
  for (let side = 0; side < 4; side++) {
    if (idx < counts[side]) {
      const c = counts[side];
      const f = ((idx + 0.5) / c) * 100;
      const o = SQUARE_SEAT_OVERHANG_PCT;
      if (side === 0) return { px: f, py: -o };
      if (side === 1) return { px: 100 + o, py: f };
      if (side === 2) return { px: f, py: 100 + o };
      return { px: -o, py: f };
    }
    idx -= counts[side];
  }
  return { px: 50, py: -SQUARE_SEAT_OVERHANG_PCT };
}

/** Distance between adjacent seat centres on one side of a square
 * table, in px — the dot-gap rule's input (see tests/layout.test.ts).
 * The tightest side holds ceil(seats/4) seats across the box width.
 * S-24 fix round: `scale` is the table's compact scale (1 / 0.8 /
 * 0.7) — the box shrinks with it, so the spacing does too. The
 * default (1) keeps every existing caller byte-identical. */

export const STAGE = { x0: 22, x1: 78, y0: 2, y1: 9 };
export const DANCE_FLOOR = { x0: 37, x1: 63, y0: 35, y1: 65 };
export const ENTRANCE = { x0: 37, x1: 63, y0: 94.5, y1: 98.5 };

export const STAGE_FEATURE: HallFeature = { label: "STAGE", x0: 22, x1: 78, y0: 2, y1: 9 };
export const DANCE_FLOOR_FEATURE: HallFeature = { label: "DANCE FLOOR", x0: 37, x1: 63, y0: 35, y1: 65 };
export const ENTRANCE_FEATURE: HallFeature = { label: "ENTRANCE", x0: 37, x1: 63, y0: 94.5, y1: 98.5 };

/** Features a round-tables hall must keep clear of its tables. */
export const ROUND_HALL_FEATURES: HallFeature[] = [
  STAGE_FEATURE,
  DANCE_FLOOR_FEATURE,
  ENTRANCE_FEATURE,
];

/** Which fixed features a layout's tables must not overlap —
 * a round-tables hall: stage, dance floor, entrance. Row halls
 * carry their own feature list at validation time. */
export function layoutFeatures(_kind: LayoutKind): HallFeature[] {
  return ROUND_HALL_FEATURES;
}

/**
 * Check a layout for the two ways a hall map can look broken: a table
 * hanging off the canvas, or two things drawn on top of each other.
 * Returns a list of human-readable failures (empty = the map is clean).
 * Run it at desktop width (560px) AND phone width (358px).
 * `features` are the fixed hall features for the layout's shape —
 * a row hall has no dance floor, so its rows are not checked
 * against one.
 */
