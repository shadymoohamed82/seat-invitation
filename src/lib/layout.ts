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
  kind: "round" | "long";
  x: number;
  y: number;
  vip: boolean;
  seats: number;
}

/** The demo hall layout every new event is created with. */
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
export function seatDotPx(mapWidthPx: number): number {
  if (mapWidthPx >= 376) return 18;
  if (mapWidthPx >= 300) return 14;
  return 12;
}
export function seatHitPx(mapWidthPx: number): number {
  return seatDotPx(mapWidthPx) + 10; // 28 / 24 / 22
}
export function longSeatDotPx(mapWidthPx: number): number {
  return mapWidthPx >= 300 ? 12 : 10;
}
export function longSeatHitPx(mapWidthPx: number): number {
  return longSeatDotPx(mapWidthPx) + 14; // 26 / 24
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
  t: { label: string; kind: string; x: number; y: number },
  mapWidthPx: number,
): Footprint {
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  if (t.kind === "round") {
    const dotPx = seatDotPx(mapWidthPx);
    const dotR = (dotPx / 2 / mapWidthPx) * 100;
    const dotRy = (dotPx / 2 / mapHeightPx) * 100;
    const ex = (SEAT_ORBIT / 2) * ROUND_TABLE_W_PCT + dotR;
    const ey = (SEAT_ORBIT / 2) * ROUND_TABLE_H_PCT + dotRy;
    return { label: t.label, x0: t.x - ex, x1: t.x + ex, y0: t.y - ey, y1: t.y + ey };
  }
  // Vertical long table: seats run down both long (vertical) sides.
  const dotPx = longSeatDotPx(mapWidthPx);
  const dotR = (dotPx / 2 / mapWidthPx) * 100;
  const dotRy = (dotPx / 2 / mapHeightPx) * 100;
  const ex = LONG_TABLE_W_PCT / 2 + LONG_TABLE_OVERHANG * LONG_TABLE_W_PCT + dotR;
  const ey = LONG_TABLE_H_PCT / 2 + dotRy;
  return { label: t.label, x0: t.x - ex, x1: t.x + ex, y0: t.y - ey, y1: t.y + ey };
}

function overlap(a: Footprint, b: Footprint): { ox: number; oy: number } | null {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return ox > 0 && oy > 0 ? { ox, oy } : null;
}

/**
 * Check a layout for the two ways a hall map can look broken: a table
 * hanging off the canvas, or two things drawn on top of each other.
 * Returns a list of human-readable failures (empty = the map is clean).
 * Run it at desktop width (560px) AND phone width (358px).
 */
export function checkLayout(
  tables: Array<{ label: string; kind: string; x: number; y: number }>,
  mapWidthPx: number,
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
    for (const feat of [
      { label: "STAGE", ...STAGE },
      { label: "DANCE FLOOR", ...DANCE_FLOOR },
      { label: "ENTRANCE", ...ENTRANCE },
    ]) {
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
