/**
 * Seat pixel sizing — dot, hit-target and spacing maths for the
 * hall twin (row 3 (h); moved verbatim from src/lib/layout.ts).
 * Shared home for the same reason as hall-geometry.ts: SeatMap is
 * a client component and sizes its dots with these functions; the
 * seating index re-exports them for server/test callers. The D2
 * dot-clamp (seatDotRenderPx) lives here — 300-seat edges were
 * re-proved after the split (tests/seat-dot-hit-overflow.test.ts).
 */
import {
  HALL_ASPECT,
  LONG_TABLE_H_PCT,
  LONG_TABLE_OVERHANG,
  LONG_TABLE_W_PCT,
  OVAL_TABLE_H_PCT,
  OVAL_TABLE_W_PCT,
  ROUND_TABLE_W_PCT,
  ROW_X0_PCT,
  SEAT_ORBIT,
  SQUARE_TABLE_W_PCT,
} from "./hall-geometry";

export function squareSeatSpacingPx(
  mapWidthPx: number,
  seatCount = 8,
  scale = 1,
): number {
  const perSide = Math.ceil(seatCount / 4);
  return (SQUARE_TABLE_W_PCT / perSide / 100) * mapWidthPx * scale;
}

/** Smallest distance between adjacent seat centres on an oval table,
 * in px — the ellipse squeezes seats together near the ends of its
 * long axis, so the minimum chord (not the average) is the rule's
 * input. Same angles the SeatMap draws, computed, not assumed.
 * S-24 fix round: `scale` is the table's compact scale — both radii
 * shrink with it. Default (1) keeps existing callers identical. */
export function ovalSeatSpacingPx(
  mapWidthPx: number,
  seatCount = 12,
  scale = 1,
): number {
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  const rx = (SEAT_ORBIT / 2) * (OVAL_TABLE_W_PCT / 100) * mapWidthPx * scale;
  const ry =
    (SEAT_ORBIT / 2) * (OVAL_TABLE_H_PCT / 100) * mapHeightPx * scale;
  let min = Infinity;
  for (let i = 0; i < seatCount; i++) {
    const a0 = (i / seatCount) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / seatCount) * Math.PI * 2 - Math.PI / 2;
    const dx = rx * (Math.cos(a1) - Math.cos(a0));
    const dy = ry * (Math.sin(a1) - Math.sin(a0));
    min = Math.min(min, Math.hypot(dx, dy));
  }
  return min;
}

/**
 * Seat dots shrink on narrow maps. Ten dots on a 15%-wide table need
 * ~20px of spacing at 18px dots, so below ~376px of map width the dots
 * step down. The hit area (the invisible tap target) is capped by
 * the TRUE seat spacing — seat count and table scale included
 * (seatHitPx / capSeatHitPx, S-24 fix round) — so a tap can never
 * land on the wrong seat. The old uncapped dot+10 assumed scale 1
 * and 10 seats; at 0.7 scale it covered the neighbour's centre
 * (see seatHitPx). The long tables had the same hole until the
 * premium round: longSeatHitPx was uncapped dot+14 (28px) against
 * ~17.5px of spacing on a phone map — see longSeatHitPx. SeatMap
 * measures its own width and uses these same functions, so the test
 * and the component can never drift apart.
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
/**
 * D2 (premium round) — the dot a guest SEES must never extend
 * beyond the tap target it sits in. The S-24 caps shrink the hit
 * box where the geometry demands it (a 30-table hall renders at
 * 0.7 scale: hit 11px), but the dot size above does not shrink
 * with it (15px) — and the dot is a flex child of the button, so
 * the button squeezes the dot's WIDTH to the button's width while
 * its HEIGHT stays 15px: the dot renders as an 11x15 ellipse that
 * overflows its button by 2px top and bottom. The neighbour below
 * (rendered later, so it paints above) then covers the bottom edge
 * of the seat above's button, and the hit test rounds sub-pixel
 * edges — a real tap 4.5px below T-01,3's centre held seat 4
 * (edge probe 1170/1200 before this clamp). Clamping the rendered
 * dot to the hit box makes what a guest sees what a guest taps,
 * and restores round dots at compact scale. It is a no-op wherever
 * the dot already fits (scale 1, 10 seats: dot 15, hit 16; demo
 * long tables: dot 14, hit 15) — see
 * tests/seat-dot-hit-overflow.test.ts, which proves the clamp
 * across every width / seat count / scale / table kind.
 */
export function seatDotRenderPx(dotPx: number, hitPx: number): number {
  return Math.min(dotPx, hitPx);
}
/**
 * S-24 fix round — the round-table hit area, capped by the TRUE
 * seat spacing. The old `seatDotPx + 10` (28 / 25 / 22) was proved
 * only at scale 1: a 30-table hall renders round tables at scale
 * 0.7, so adjacent centres sit ~12px apart on a 326px phone map
 * while the hit box reached 12.5px from its centre — a real tap on
 * T-01,1's centre held T-01,2 (worst button-box overlap 292.2 px²).
 * The cap is `floor(spacing) − 2`, the same shape as
 * rowSeatHitPx's: the hit box can never cover a neighbouring seat's
 * centre at any seat count (6–12) or scale (0.7/0.8/1) the
 * generator produces. Defaults (10 seats, scale 1) keep the old
 * value at every width — the cap only bites where the old value
 * was wrong. The 6px floor is below the tightest real spacing
 * (~8px: 12 seats, 0.7 scale, 256px map), so it never re-opens
 * the overlap it exists to close.
 */
export function seatHitPx(
  mapWidthPx: number,
  seatCount = 10,
  scale = 1,
): number {
  return capSeatHitPx(
    mapWidthPx,
    roundSeatSpacingPx(mapWidthPx, seatCount, scale),
  );
}
/**
 * The same cap for a spacing the caller computed itself (square /
 * oval tables, whose rings differ from a round table's): the hit
 * area is the dot + 10, but never wider than the spacing − 2px.
 * SeatMap passes the per-kind spacing; the layout test pins the
 * half-width < spacing rule for every kind and scale.
 */
export function capSeatHitPx(mapWidthPx: number, spacingPx: number): number {
  return Math.max(
    6,
    Math.min(seatDotPx(mapWidthPx) + 10, Math.floor(spacingPx) - 2),
  );
}
/**
 * NIT-1 (§2c): does a hall-feature label fit its zone at the
 * RENDERED width? The map renders feature labels at 9px with the
 * .caps class (0.25em letter-spacing, Latin only — globals.css
 * neutralises tracking under [dir="rtl"], so Arabic gets none).
 * The old gate (zone >= 10% wide) let the AUCTION label through:
 * its zone is 12% wide (86–98), but at 390px the map is ~358px,
 * so the zone is ~43px while "AUCTION" at 9px + tracking is ~58px
 * in the real render (measured in the browser proof: 58.2px) —
 * so it overflowed left onto the STAGE chip. Estimate per glyph
 * (0.72em Latin uppercase, 0.62em Arabic, 0.30em space) + tracking,
 * with 2px slack; the estimate is deliberately conservative (the
 * browser proof measured AUCTION 58.2px vs 61.1px estimated,
 * PERFORMANCE FLOOR 146.4px vs 144.4px estimated), so a label
 * that passes here fits in the real render too. The zone box
 * itself always renders — only the text hides.
 */
export function featureLabelFits(
  label: string,
  zoneWidthPct: number,
  mapWidthPx: number,
  fontPx = 9,
): boolean {
  const zonePx = (zoneWidthPct / 100) * mapWidthPx;
  let textPx = 0;
  for (const ch of label) {
    if (ch === " ") textPx += fontPx * 0.3;
    else if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(ch))
      textPx += fontPx * 0.62;
    else textPx += fontPx * (0.72 + 0.25);
  }
  return textPx + 2 <= zonePx;
}
export function longSeatDotPx(mapWidthPx: number): number {
  return mapWidthPx >= 300 ? 14 : 10;
}
/**
 * S-24 fix round, long tables — the same cap the round tables got,
 * which longSeatHitPx was left without. The old `longSeatDotPx +
 * 14` (28 / 24) was proved only against the 20-seat demo height: a
 * 20-seat long table spaces its seats ~17.5px apart on a 390px
 * phone map (326px map), so the 28px box reached 14px from its
 * centre while the neighbour's centre was 17.5px away — a real tap
 * 5px off-centre toward the neighbour (12.5px from the neighbour's
 * centre) sat inside BOTH boxes, and the neighbour, rendered later,
 * won the DOM hit test: T-09,2→T-09,3 and T-10,2→T-10,3, proved
 * live (button-box overlap ~274px²). The cap is
 * `floor(spacing) − 2`, the same shape as seatHitPx's: the hit box
 * can never cover a neighbouring seat's centre, at any seat count
 * or table height. Defaults keep the demo value at desktop width
 * (28px at 560px — the cap only bites where the old value was
 * wrong) and the visible dot is unchanged.
 */
export function longSeatHitPx(
  mapWidthPx: number,
  seats = 20,
  hPct = LONG_TABLE_H_PCT,
): number {
  return capSeatHitPx(
    mapWidthPx,
    longSeatSpacingPx(mapWidthPx, seats, hPct),
  );
}
/** Distance between adjacent seat centres on a round table, in px.
 * S-24 fix round: `seatCount` (the ring's chord tightens as seats
 * are added) and `scale` (compact halls shrink the whole table)
 * are real inputs — the old 10-seat / scale-1 assumption is what
 * let the 25px hit area cover a neighbour's centre at 0.7 scale.
 * Defaults keep every existing caller identical. */
export function roundSeatSpacingPx(
  mapWidthPx: number,
  seatCount = 10,
  scale = 1,
): number {
  const radiusPx =
    (SEAT_ORBIT / 2) * (ROUND_TABLE_W_PCT / 100) * mapWidthPx * scale;
  return 2 * radiusPx * Math.sin(Math.PI / seatCount);
}
/**
 * Distance between adjacent seat centres along a long table's side,
 * in px — from the table's OWN geometry, not the demo's: the box
 * height is hPct % of the map height and each side holds
 * ceil(seats / 2) seats, so the spacing is (hPct % of map height)
 * / seats-per-side. The orientation does not change it: a
 * horizontal table's box width is hPct / aspect % of the map width,
 * which is the same length in px. Defaults (20 seats, the 42%
 * demo height) keep every existing caller byte-identical — the
 * spacing is seat-count-invariant while the height follows
 * longTableHeightPct, which is why the old one-argument form was
 * right for every generated hall and wrong only for a stored table
 * whose hPct deviates from it.
 */
export function longSeatSpacingPx(
  mapWidthPx: number,
  seats = 20,
  hPct = LONG_TABLE_H_PCT,
): number {
  const h = hPct && hPct > 0 ? hPct : LONG_TABLE_H_PCT;
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  return ((h / 100) * mapHeightPx) / Math.ceil(seats / 2);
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
