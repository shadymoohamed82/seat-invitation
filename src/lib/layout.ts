/**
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
/** Geometry for the hall twin map — no runtime imports (pure data + math). */

export interface TableSpec {
  label: string;
  kind: "round" | "long" | "row";
  x: number;
  y: number;
  vip: boolean;
  seats: number;
  /**
   * v2.5 (A1): visual scale for dense custom halls. A round table at
   * scale 0.8 is 12% wide instead of 15% — the same table, drawn
   * smaller, so 17–25 round tables fit the room. 1 (default) is the
   * standard size every built-in hall uses; nothing existing changes.
   */
  scale?: number;
  /**
   * v2.5 (A1): long-table height, % of hall height. A long table's
   * height is proportional to its seats (a 10-seat long table is half
   * as tall as a 20-seat one), so two shorter long tables can stack on
   * one side. Default: LONG_TABLE_H_PCT (the 20-seat height).
   */
  hPct?: number;
  /**
   * v2.5 (A1): long-table orientation. "v" (default) stands vertical
   * on the far sides; "h" lies horizontal along the bottom of the
   * hall — the only place a long table fits beside 9–16 round tables,
   * whose side columns already cover the far sides.
   */
  orient?: "v" | "h";
  /**
   * v2.6 (P0-4): this table's seats are step-free / near the entrance.
   */
  accessible?: boolean;
  /**
   * v2.6 (P0-5): a display name for a named table — a sponsor table
   * or the head table. Undefined = the label is the name.
   */
  displayName?: string;
  /**
   * v2.6 (P0-5): a STRAIGHT row, not a curved row.
   * A straight row has no arc sag, so its footprint is only the
   * seat dots tall — that is what lets 15 straight rows reach 300
   * seats where 8 curved rows reach 128.
   */
  straight?: boolean;
}

/** The hall shape a NEW event can pick (v2.23: round tables only —
 * the cinema-rows shape was retired from the options). */
export type LayoutKind = "round";
/**
 * The layout stored on an existing venue row. "cinema" survives
 * ONLY for venues created before the cinema shape was retired
 * (v2.23): their events keep rendering from their stored tables,
 * and duplicating one rebuilds its rows from LEGACY_CINEMA_LAYOUT
 * below. It is never offered anywhere — no picker, no API option —
 * and no new venue row is ever stored with it.
 */
export type StoredLayoutKind = "round" | "cinema";

/** The demo hall layout every new round-tables event is created with. */
export const DEMO_LAYOUT: TableSpec[] = [
  { label: "T-01", kind: "round", x: 37, y: 20, vip: true, seats: 10 },
  { label: "T-02", kind: "round", x: 63, y: 20, vip: true, seats: 10 },
  { label: "T-03", kind: "round", x: 24, y: 42, vip: false, seats: 10 },
  { label: "T-04", kind: "round", x: 24, y: 61, vip: false, seats: 10 },
  { label: "T-05", kind: "round", x: 24, y: 80, vip: false, seats: 10 },
  { label: "T-06", kind: "round", x: 76, y: 42, vip: false, seats: 10 },
  { label: "T-07", kind: "round", x: 76, y: 61, vip: false, seats: 10 },
  { label: "T-08", kind: "round", x: 76, y: 80, vip: false, seats: 10 },
  { label: "T-09", kind: "long", x: 6.5, y: 61, vip: false, seats: 20 },
  { label: "T-10", kind: "long", x: 93.5, y: 61, vip: false, seats: 20 },
];

/**
 * Legacy rows (v1.2) — the retired cinema-rows shape, kept ONLY so
 * an existing cinema event can be duplicated: duplicating rebuilds
 * the new event's tables from its venue's stored layout, and the
 * venue row for a pre-retirement cinema hall carries no layout_json.
 * Nothing offers this shape, nothing new is created from it except
 * a duplicate of an event that already has it. Rows A–H face a
 * stage with a main screen, a centre aisle, VIP rows A–B at the
 * front.
 *
 * Geometry: each row is an arc of 16 seats — 8 on the left of the aisle
 * (x 8–44) and 8 on the right (x 56–92), so the centre aisle (x 46–54)
 * stays empty. The arc sags toward the stage: the centre seats sit
 * ROW_SAG_PCT higher (closer to the stage) than the edge seats, the
 * way real cinema rows curve. Rows are 9.5% apart; a row's footprint is
 * ~5% tall, so neighbouring rows never touch. Row labels sit at the far
 * left (x ≈ 2%), clear of the first seat (x 8%).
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

export const LEGACY_CINEMA_LAYOUT: TableSpec[] = LEGACY_ROW_LABELS.map((label, i) => ({
  label,
  kind: "row",
  x: 50,
  y: LEGACY_ROW_Y[i],
  vip: i < 2, // rows A–B are the VIP rows, nearest the stage
  seats: LEGACY_ROW_SEATS,
}));

/** The shapes a new event can pick — round tables only (v2.23). */
export const LAYOUTS: Record<LayoutKind, TableSpec[]> = {
  round: DEMO_LAYOUT,
};

/**
 * Map-% position of one seat in a row of seats.
 * Left half (indices 0–7) runs x 8→44, right half (8–15) runs x 56→92;
 * y follows the arc: centre seats are ROW_SAG_PCT closer to the stage.
 * Every row table renders through these positions — straight rows
 * included, as before; only the footprint treats straight rows as
 * sag-free (see tableFootprint).
 */
export function rowSeatMapPos(
  rowY: number,
  seatIndex: number,
  seatCount: number = LEGACY_ROW_SEATS,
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
  const y = rowY - ROW_SAG_PCT * (1 - u * u);
  return { x, y };
}

/**
 * The v1 layout — kept ONLY so databases created by v1 can be detected
 * and repaired (`repairLegacyHallLayouts` in db.ts). Never use it to
 * create a new event.
 */
export const LEGACY_DEMO_LAYOUT: TableSpec[] = [
  { label: "T-01", kind: "round", x: 30, y: 18, vip: true, seats: 10 },
  { label: "T-02", kind: "round", x: 70, y: 18, vip: true, seats: 10 },
  { label: "T-03", kind: "round", x: 18, y: 38, vip: false, seats: 10 },
  { label: "T-04", kind: "round", x: 18, y: 58, vip: false, seats: 10 },
  { label: "T-05", kind: "round", x: 18, y: 78, vip: false, seats: 10 },
  { label: "T-06", kind: "round", x: 82, y: 38, vip: false, seats: 10 },
  { label: "T-07", kind: "round", x: 82, y: 58, vip: false, seats: 10 },
  { label: "T-08", kind: "round", x: 82, y: 78, vip: false, seats: 10 },
  { label: "T-09", kind: "long", x: 5, y: 58, vip: false, seats: 20 },
  { label: "T-10", kind: "long", x: 95, y: 58, vip: false, seats: 20 },
];

/**
 * A v1 database is recognised by its long tables: in v1 they sat at the
 * far edges (x=5 / x=95). Any event whose tables match that signature
 * gets the corrected coordinates — matched by label, so seats, guests
 * and bookings (attached to table ids) are untouched.
 */
export function isLegacyLayout(
  tables: Array<{ label: string; kind: string; x: number; y: number }>,
): boolean {
  const byLabel = new Map(tables.map((t) => [t.label, t]));
  const t09 = byLabel.get("T-09");
  const t10 = byLabel.get("T-10");
  return (
    tables.length === 10 &&
    t09?.kind === "long" &&
    t10?.kind === "long" &&
    t09.x === 5 &&
    t10.x === 95
  );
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

/**
 * Seat dots shrink on narrow maps. Ten dots on a 15%-wide table need
 * ~20px of spacing at 18px dots, so below ~376px of map width the dots
 * step down. The hit area (the invisible tap target) is always smaller
 * than the seat spacing, so a tap can never land on the wrong seat —
 * v1 used a fixed 36px hit area, which covered neighbouring seats'
 * centres on phones: a guest's finger (and Playwright) hit the wrong
 * seat. SeatMap measures its own width and uses these same functions,
 * so the test and the component can never drift apart.
 */
/** Round-table seat dot: 18px on desktop, 15px on a phone map — the
 * v2.5 fix for "~10px dots": at 326px the seat spacing is ~17px, so
 * 15px leaves a real gap (the layout test proves it at every width).
 * Below 300px the spacing itself is ~14px, so the dot stays 12. */
export function seatDotPx(mapWidthPx: number): number {
  if (mapWidthPx >= 376) return 18;
  if (mapWidthPx >= 300) return 15;
  return 12;
}
export function seatHitPx(mapWidthPx: number): number {
  return seatDotPx(mapWidthPx) + 10; // 28 / 25 / 22
}
export function longSeatDotPx(mapWidthPx: number): number {
  return mapWidthPx >= 300 ? 14 : 10;
}
export function longSeatHitPx(mapWidthPx: number): number {
  return longSeatDotPx(mapWidthPx) + 14; // 28 / 24
}
/** Distance between adjacent seat centres on a round table, in px. */
export function roundSeatSpacingPx(mapWidthPx: number): number {
  const radiusPx = (SEAT_ORBIT / 2) * (ROUND_TABLE_W_PCT / 100) * mapWidthPx;
  return 2 * radiusPx * Math.sin(Math.PI / 10);
}
/** Distance between adjacent seat centres along a long table's side, in px. */
export function longSeatSpacingPx(mapWidthPx: number): number {
  return (LONG_TABLE_H_PCT / 10 / 100) * (mapWidthPx / HALL_ASPECT);
}
/** Row seat dot: smaller than a round-table dot, because row seats sit closer together (5.1% apart vs ~6.3% on a round table's ring). */
export function rowSeatDotPx(mapWidthPx: number): number {
  if (mapWidthPx >= 376) return 14;
  if (mapWidthPx >= 300) return 13;
  return 10;
}
/** Row tap target: always smaller than the row seat spacing, so a tap can never pick the neighbour (see the test). */
export function rowSeatHitPx(mapWidthPx: number): number {
  return Math.min(
    rowSeatDotPx(mapWidthPx) + 8,
    Math.floor(rowSeatSpacingPx(mapWidthPx)) - 2,
  );
}
/** Distance between adjacent seat centres in a row, in px. */
export function rowSeatSpacingPx(mapWidthPx: number): number {
  // 8 seats across 36% of the map width (x 8–44 on the left of the aisle).
  return ((44 - ROW_X0_PCT) / 7 / 100) * mapWidthPx;
}

/** Fixed features of the hall, in % of the container (x0/x1/y0/y1). */
export const STAGE = { x0: 22, x1: 78, y0: 2, y1: 9 };
export const DANCE_FLOOR = { x0: 37, x1: 63, y0: 35, y1: 65 };
export const ENTRANCE = { x0: 37, x1: 63, y0: 94.5, y1: 98.5 };

export interface Footprint {
  label: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * The full visual footprint of one table: the table box plus its seat
 * dots. Dots are fixed px, so the footprint is computed for a given
 * rendered map width (dots loom larger on a narrow phone screen).
 */
export function tableFootprint(
  t: { label: string; kind: string; x: number; y: number; scale?: number; hPct?: number; orient?: string; straight?: boolean },
  mapWidthPx: number,
): Footprint {
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  if (t.kind === "row") {
    // Row: the arc of seats plus the row label at the far left.
    // The footprint spans the whole row (label → last seat) and the arc
    // height (sag + dot radius); rows are 9.5% apart, so they never touch.
    // v2.6: a STRAIGHT row has no sag — its footprint is only
    // the dots tall, which is what makes 300 straight-row seats fit.
    const dotPx = seatDotPx(mapWidthPx);
    const dotR = (dotPx / 2 / mapWidthPx) * 100;
    const dotRy = (dotPx / 2 / mapHeightPx) * 100;
    const sag = t.straight ? 0 : ROW_SAG_PCT;
    return {
      label: t.label,
      x0: 1.2,
      x1: ROW_X1_PCT + dotR,
      y0: t.y - sag - dotRy,
      y1: t.y + dotRy,
    };
  }
  if (t.kind === "round") {
    const dotPx = seatDotPx(mapWidthPx);
    const dotR = (dotPx / 2 / mapWidthPx) * 100;
    const dotRy = (dotPx / 2 / mapHeightPx) * 100;
    // v2.5 (A1): a scaled table's footprint shrinks with it.
    const s = t.scale && t.scale > 0 && t.scale <= 1 ? t.scale : 1;
    const ex = (SEAT_ORBIT / 2) * ROUND_TABLE_W_PCT * s + dotR;
    const ey = (SEAT_ORBIT / 2) * ROUND_TABLE_H_PCT * s + dotRy;
    return { label: t.label, x0: t.x - ex, x1: t.x + ex, y0: t.y - ey, y1: t.y + ey };
  }
  // Vertical long table: seats run down both long (vertical) sides.
  // v2.5 (A1): height follows the seat count (hPct), and a horizontal
  // long table swaps width and height — with units converted, not
  // just swapped: the length is hPct % of HEIGHT turned into % of
  // width (÷ aspect), and the short side is 6.5% of width turned
  // into % of height (× aspect).
  const dotPx = longSeatDotPx(mapWidthPx);
  const dotR = (dotPx / 2 / mapWidthPx) * 100;
  const dotRy = (dotPx / 2 / mapHeightPx) * 100;
  const hPct = t.hPct && t.hPct > 0 ? t.hPct : LONG_TABLE_H_PCT;
  if (t.orient === "h") {
    const wPct = hPct / HALL_ASPECT; // length, % of map width
    const ex = wPct / 2 + dotR;
    const ey =
      LONG_TABLE_SHORT_H_PCT / 2 +
      LONG_TABLE_OVERHANG * LONG_TABLE_W_PCT * HALL_ASPECT +
      dotRy;
    return { label: t.label, x0: t.x - ex, x1: t.x + ex, y0: t.y - ey, y1: t.y + ey };
  }
  const ex = LONG_TABLE_W_PCT / 2 + LONG_TABLE_OVERHANG * LONG_TABLE_W_PCT + dotR;
  const ey = hPct / 2 + dotRy;
  return { label: t.label, x0: t.x - ex, x1: t.x + ex, y0: t.y - ey, y1: t.y + ey };
}

/** Render size of a long table, in map-% (width %, height %).
 * SeatMap and the footprint agree because both use this. */
export function longTableRenderSize(t: {
  hPct?: number;
  orient?: string;
}): { wPct: number; hPct: number } {
  const hPct = t.hPct && t.hPct > 0 ? t.hPct : LONG_TABLE_H_PCT;
  if (t.orient === "h") {
    return { wPct: hPct / HALL_ASPECT, hPct: LONG_TABLE_SHORT_H_PCT };
  }
  return { wPct: LONG_TABLE_W_PCT, hPct };
}

/** Height of a long table with `seats` seats, % of hall height. Seat
 * spacing along a side stays constant (2.1% of hall height per seat),
 * so a 10-seat long table is exactly half as tall as a 20-seat one. */
export function longTableHeightPct(seats: number): number {
  return (LONG_TABLE_H_PCT / 20) * seats;
}

function overlap(a: Footprint, b: Footprint): { ox: number; oy: number } | null {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return ox > 0 && oy > 0 ? { ox, oy } : null;
}

/** Fixed features of a hall, in % of the container (x0/x1/y0/y1). */
export interface HallFeature {
  label: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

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
export function checkLayout(
  tables: Array<{ label: string; kind: string; x: number; y: number }>,
  mapWidthPx: number,
  features: HallFeature[] = ROUND_HALL_FEATURES,
): string[] {
  const failures: string[] = [];
  const fps = tables.map((t) => tableFootprint(t, mapWidthPx));
  for (const f of fps) {
    if (f.x0 < 0 || f.x1 > 100 || f.y0 < 0 || f.y1 > 100) {
      failures.push(
        `${f.label} hangs off the canvas: x ${f.x0.toFixed(1)}..${f.x1.toFixed(1)}, y ${f.y0.toFixed(1)}..${f.y1.toFixed(1)}`,
      );
    }
  }
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const o = overlap(fps[i], fps[j]);
      if (o) {
        failures.push(
          `${fps[i].label} overlaps ${fps[j].label} by ${o.ox.toFixed(1)}% × ${o.oy.toFixed(1)}%`,
        );
      }
    }
  }
  for (const f of fps) {
    for (const feat of features) {
      const o = overlap(f, feat);
      if (o) {
        failures.push(
          `${f.label} overlaps ${feat.label} by ${o.ox.toFixed(1)}% × ${o.oy.toFixed(1)}%`,
        );
      }
    }
  }
  return failures;
}

/** The smallest clear gap between any two neighbouring table footprints. */
export function minTableGap(
  tables: Array<{ label: string; kind: string; x: number; y: number }>,
  mapWidthPx: number,
): { gapPct: number; pair: string } {
  const fps = tables.map((t) => tableFootprint(t, mapWidthPx));
  let best = { gapPct: Infinity, pair: "" };
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const gx = Math.max(fps[j].x0 - fps[i].x1, fps[i].x0 - fps[j].x1);
      const gy = Math.max(fps[j].y0 - fps[i].y1, fps[i].y0 - fps[j].y1);
      const gap = Math.max(gx, gy); // separated if either axis clears
      if (gap < best.gapPct) best = { gapPct: gap, pair: `${fps[i].label}–${fps[j].label}` };
    }
  }
  return best;
}
