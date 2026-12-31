/**
 * Layout checking — table footprints and the overlap gate (row 3
 * (h); moved verbatim from src/lib/layout.ts). Seating-internal in
 * spirit (checkLayout/tableFootprint gate every generated or
 * vision-drawn hall), but the implementation lives in shared
 * because layout-generation (shared, D-3B2-2) and SeatMap (client)
 * consume it; the seating index re-exports it.
 */
import {
  HALL_ASPECT,
  LONG_TABLE_H_PCT,
  LONG_TABLE_OVERHANG,
  LONG_TABLE_SHORT_H_PCT,
  LONG_TABLE_W_PCT,
  OVAL_TABLE_H_PCT,
  OVAL_TABLE_W_PCT,
  ROUND_HALL_FEATURES,
  ROUND_TABLE_H_PCT,
  ROUND_TABLE_W_PCT,
  ROW_SAG_PCT,
  ROW_X1_PCT,
  SEAT_ORBIT,
  SQUARE_SEAT_OVERHANG_PCT,
  SQUARE_TABLE_H_PCT,
  SQUARE_TABLE_W_PCT,
} from "./hall-geometry";
import { longSeatDotPx, seatDotPx } from "./seat-pixels";
import type { Footprint, HallFeature, TableSpec } from "@/lib/types";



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
  if (t.kind === "square") {
    // v2.28: seats sit just outside the four edges (10% overhang),
    // so the footprint is the box + overhang + dot radius — a hair
    // wider than a round table's, which is why a square drops into
    // the round grid unchanged.
    const dotPx = seatDotPx(mapWidthPx);
    const dotR = (dotPx / 2 / mapWidthPx) * 100;
    const dotRy = (dotPx / 2 / mapHeightPx) * 100;
    const s = t.scale && t.scale > 0 && t.scale <= 1 ? t.scale : 1;
    const ex =
      (SQUARE_TABLE_W_PCT / 2) * s +
      (SQUARE_SEAT_OVERHANG_PCT / 100) * SQUARE_TABLE_W_PCT * s +
      dotR;
    const ey =
      (SQUARE_TABLE_H_PCT / 2) * s +
      (SQUARE_SEAT_OVERHANG_PCT / 100) * SQUARE_TABLE_H_PCT * s +
      dotRy;
    return { label: t.label, x0: t.x - ex, x1: t.x + ex, y0: t.y - ey, y1: t.y + ey };
  }
  if (t.kind === "oval") {
    // v2.28: seats ride the same 1.15 orbit as a round table, on an
    // ellipse — the footprint is the orbit's bounding box + dots.
    const dotPx = seatDotPx(mapWidthPx);
    const dotR = (dotPx / 2 / mapWidthPx) * 100;
    const dotRy = (dotPx / 2 / mapHeightPx) * 100;
    const s = t.scale && t.scale > 0 && t.scale <= 1 ? t.scale : 1;
    const ex = (SEAT_ORBIT / 2) * OVAL_TABLE_W_PCT * s + dotR;
    const ey = (SEAT_ORBIT / 2) * OVAL_TABLE_H_PCT * s + dotRy;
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

/**
 * One geometric truth for long tables: length DERIVES from seat
 * count (longTableHeightPct), never from a stored hPct that can
 * go stale. The editor's seat stepper used to change seats
 * without hPct, so an 8-seat table grown to 20 kept its 8-seat
 * length — capacity said 20, the drawn table (2D and 3D alike)
 * was built for 8, seats squeezed to half spacing, and the gate
 * (which reads hPct) never saw the growth it claimed to check.
 * Every boundary where a layout is stored or materialised runs
 * this first, so seats, footprint, 2D, 3D and capacity cannot
 * disagree; a layout already stored with a stale hPct heals on
 * its next read/write instead of being refused.
 */
export function normalizeLayoutGeometry(tables: TableSpec[]): TableSpec[] {
  return tables.map((t) =>
    t.kind === "long"
      ? { ...t, hPct: longTableHeightPct(t.seats) }
      : t,
  );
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

/**
 * Efficiency37 placement gate (gate §1/§2): a placement that clips
 * a label/seat at the canvas edge or overlaps a neighbour is
 * REFUSED, not drawn squeezed — the clipped T-09/T-10 class must be
 * impossible. Returns plain issue strings (empty = placeable);
 * callers block save and say so in words the host understands.
 * Margin keeps the whole footprint (table + chairs + label, which
 * lives inside the table) clear of the frame at phone width.
 */
export function placementIssues(
  tables: Array<{ label: string; kind: string; x: number; y: number; scale?: number; hPct?: number; orient?: string; straight?: boolean }>,
  mapWidthPx: number,
  marginPct = 1,
): string[] {
  const issues: string[] = [];
  const fps = tables.map((t) => tableFootprint(t, mapWidthPx));
  for (const f of fps) {
    if (f.x0 < marginPct || f.x1 > 100 - marginPct || f.y0 < marginPct || f.y1 > 100 - marginPct) {
      issues.push(`${f.label} clips the hall edge`);
    }
  }
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      if (overlap(fps[i], fps[j])) issues.push(`${fps[i].label} overlaps ${fps[j].label}`);
    }
  }
  return issues;
}
