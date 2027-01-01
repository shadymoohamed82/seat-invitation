/**
 * SeatMap night-path helpers — the golden path curve, the frame
 * inset / zoom transform, and the "Your seat" tag placement rule
 * (row 3 (h), feature boundaries; moved verbatim from SeatMap.tsx).
 * Pure functions, proved without a DOM by the night-unfolds tests.
 * SeatMap re-exports them so existing importers keep one surface.
 */
import { HALL_ASPECT } from "@/lib/shared/hall-geometry";
import { ZOOM_2D_SCALE } from "../hall3d/geometry";
import type { TableWithSeats } from "@/lib/types";

/**
 * B-PATH — the golden path's curve, pure so the test can prove it
 * without a DOM: from the entrance (sx, sy) to the chosen seat
 * (ex, ey), an S-curve with horizontal tangents at both ends — the
 * path leaves the entrance heading up the hall and arrives at the
 * seat heading up too, like the mockup's fly-over line.
 */
export function goldenPathD(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
): string {
  const my = (sy + ey) / 2;
  return `M ${sx} ${sy} C ${sx} ${my}, ${ex} ${my}, ${ex} ${ey}`;
}

/**
 * D-C4b (Step 9 polish): the frame inset — the plan renders inset
 * by this % on every side, so the outer seat dots clear the frame.
 *
 * MEASURED: at 390px the demo dashboard renders a 324px frame and
 * the worst dots (T-09/T-10, the long tables at x 6.5/93.5) sit
 * 2.4px inside the edge — inside, but a hair that reads as
 * touching. 2.5% is one dot radius (~7.5px at 324px) + margin, so
 * the worst dot clears by ~9px. The mapping is affine (plan-%
 * -> frame-%), so overlap relationships are preserved exactly and
 * the stored layout, the 3D view and the editor's coordinates are
 * untouched. Row halls skip it (frameInsetPct = 0 below): their
 * seats sit at map-% 8–92% inside a full-width box, so the box-%
 * = map-% identity the row math relies on must not move.
 */
export const MAP_FRAME_INSET_PCT = 2.5;

/**
 * D-C4b: the zoom transform with the frame inset accounted for.
 * The plan div sits inset inside the frame, so a table's rendered
 * centre (frame px) is inset + (x/100) × plan size — and the
 * transform's origin is the plan's top-left, so the inset enters
 * the translate UNSCALED (tx = W/2 − insetX − s×pcx). Passing the
 * rendered centre through zoomTransform2D would be wrong by
 * (s−1)×inset. With inset 0 this is exactly zoomTransform2D.
 */
export function zoomTransform2DInset(
  table: TableWithSeats | null,
  mapWidthPx: number,
  insetPct: number = MAP_FRAME_INSET_PCT,
  heightRatio: number = 1 / HALL_ASPECT,
): string {
  if (!table) return "none";
  const s = ZOOM_2D_SCALE;
  const mapHeightPx = mapWidthPx * heightRatio;
  const insetX = (insetPct / 100) * mapWidthPx;
  const insetY = (insetPct / 100) * mapHeightPx;
  const planW = mapWidthPx * (1 - (2 * insetPct) / 100);
  const planH = mapHeightPx * (1 - (2 * insetPct) / 100);
  const pcx = (table.x / 100) * planW;
  const pcy = (table.y / 100) * planH;
  const tx = mapWidthPx / 2 - insetX - s * pcx;
  const ty = mapHeightPx / 2 - insetY - s * pcy;
  return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s})`;
}

/**
 * TAGFIX — "Your seat" tag placement rule (Direction B, B-PATH).
 *
 * The tag rides ABOVE the destination dot by default (16px gap, the
 * tag is one text-sm line, ~20px tall, so it occupies
 * [ey - 36, ey - 16]). When the above-tag would intersect the STAGE
 * chip it is NOT rendered at all for that seat — the destination
 * stays unmistakably marked three other ways (the gold end-dot at
 * the seat, the once-pulse, and the golden path terminating there),
 * and the hold card below the map names the exact seat.
 *
 * WHY NOT FLIP BELOW (tried first, rejected with evidence): the
 * obvious rule — render the tag below the dot when it would hit the
 * stage — was implemented and probed in a real browser at 390px,
 * and the flipped tag lands ON the table label: for the demo's
 * T-01 top seat the tag occupies [ey+16, ey+36] while the centred
 * "T-01" label sits one orbit-radius (~31px) below the seat, so the
 * gold tag prints straight across the label (probe screenshot
 * verify-tagfix/tagfix-top-BELOW-rejected-390.png, pre-R2 run). The twin map is
 * too dense for a flipped tag: above is the stage chip, below is
 * the table label, the sides are the neighbouring seat dots, and
 * below the table is the next row's seats. Printing a label over
 * another label would trade one overlap for another, so the rule
 * omits instead of flipping.
 *
 * The collision test itself is measured: the seat centre and the
 * map size come from the same MEASURED pathGeom the path uses, and
 * the chip box is stageBox (the single source of truth for the chip;
 * null when a venue feature occupies the stage band, i.e. no chip is
 * rendered — then there is nothing to collide with and the tag
 * always renders). So the rule holds for ANY hall shape.
 *
 * The tag width is NOT measured (that would need a second render
 * pass); the half-width below is a conservative estimate — "✦ Your
 * seat" at text-sm bold is ~84px wide (measured in the probe),
 * the Arabic "✦ مقعدك" shorter — so a marginal seat hides a little
 * early rather than a little late, which is the safe side.
 * Pure, so the test proves it without a DOM.
 */
export const NIGHT_TAG_GAP_PX = 16;
export const NIGHT_TAG_HEIGHT_PX = 20;
export const NIGHT_TAG_HALF_WIDTH_PX = 60;

export function yourSeatTagHidden(
  ex: number,
  ey: number,
  mapW: number,
  mapH: number,
  stageBox: { x0: number; x1: number; y0: number; y1: number } | null,
): boolean {
  if (!stageBox) return false;
  const tagTop = ey - NIGHT_TAG_GAP_PX - NIGHT_TAG_HEIGHT_PX;
  const stageBottomPx = (stageBox.y1 / 100) * mapH;
  if (tagTop >= stageBottomPx) return false;
  const stageLeftPx = (stageBox.x0 / 100) * mapW;
  const stageRightPx = (stageBox.x1 / 100) * mapW;
  return (
    ex + NIGHT_TAG_HALF_WIDTH_PX > stageLeftPx &&
    ex - NIGHT_TAG_HALF_WIDTH_PX < stageRightPx
  );
}

/**
 * TAGFIX (D10, market readiness) — "Your seat" tag placement, move
 * first: the probe of the dense 120-seat Grand Hall (browser, 390px)
 * showed the above-only rule prints the tag OVER the table label
 * for side and bottom seats, not just the stage case it was built
 * for: a right-side seat's above-tag lands inside its own table
 * across the "T-03" label and the top dots, and a bottom seat's
 * above-tag strikes straight through the "T-05" label. The tag
 * must sit OUTSIDE its own table — on the side the seat faces.
 *
 * `nightTagPlacement` tries, in order: the outward side (from the
 * destination table's centre through the seat — above for a top
 * seat, below for a bottom seat, left/right for a side seat), then
 * above, below, left, right. A side is taken only when its 84×20
 * box (16px gap) stays inside the map and clears every hard
 * obstacle: the STAGE chip, the printed labels (table labels +
 * feature texts — dance floor, entrance, the "↑ ENTRANCE" overlay
 * line), and the map edges. Seat dots are a SOFT obstacle, counted
 * by centre: among the hard-clear sides the one covering the fewest
 * dot centres wins (outward first on a tie), and the tag is omitted
 * when even the best side covers two or more. One covered dot reads
 * as the tag sitting on the map — the tag's ✦ lands on a dot — while
 * two or more reads as the tag printed over the map: the re-probe
 * showed the top-centre seat's left placement covering three dot
 * centres and looking cluttered, while its right placement covers
 * one and reads clean. A dot merely grazed at its edge (centre
 * outside the tag's box, as in the T-03 top seat's 2px graze) does
 * not count. When no side is clear the tag is omitted ("hidden") —
 * the gold end-dot, the pulse and the path still mark the seat, and
 * the hold card names it.
 *
 * The old `yourSeatTagHidden` stays for its tests (above-only vs
 * the stage); this function is what the map actually uses. Pure, so
 * the test proves it without a DOM.
 */
export type NightTagSide = "above" | "below" | "left" | "right";
export type NightTagPlacement = NightTagSide | "hidden";

export interface NightTagRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function nightTagRectFor(
  side: NightTagSide,
  ex: number,
  ey: number,
): NightTagRect {
  // The tag is one text-sm line, ~84px wide (measured) and 20px
  // tall; above/below keep the conservative 60px half-width the
  // stage rule uses, left/right use the measured width.
  if (side === "above")
    return { x0: ex - NIGHT_TAG_HALF_WIDTH_PX, x1: ex + NIGHT_TAG_HALF_WIDTH_PX, y0: ey - NIGHT_TAG_GAP_PX - NIGHT_TAG_HEIGHT_PX, y1: ey - NIGHT_TAG_GAP_PX };
  if (side === "below")
    return { x0: ex - NIGHT_TAG_HALF_WIDTH_PX, x1: ex + NIGHT_TAG_HALF_WIDTH_PX, y0: ey + NIGHT_TAG_GAP_PX, y1: ey + NIGHT_TAG_GAP_PX + NIGHT_TAG_HEIGHT_PX };
  if (side === "left")
    return { x0: ex - NIGHT_TAG_GAP_PX - 84, x1: ex - NIGHT_TAG_GAP_PX, y0: ey - NIGHT_TAG_HEIGHT_PX / 2, y1: ey + NIGHT_TAG_HEIGHT_PX / 2 };
  return { x0: ex + NIGHT_TAG_GAP_PX, x1: ex + NIGHT_TAG_GAP_PX + 84, y0: ey - NIGHT_TAG_HEIGHT_PX / 2, y1: ey + NIGHT_TAG_HEIGHT_PX / 2 };
}

export function nightTagPlacement(
  ex: number,
  ey: number,
  mapW: number,
  mapH: number,
  stageBox: { x0: number; x1: number; y0: number; y1: number } | null,
  tableCenter: { x: number; y: number } | null,
  labelRects: NightTagRect[],
  dotCenters: Array<{ x: number; y: number }> = [],
): NightTagPlacement {
  const obstacles: NightTagRect[] = [...labelRects];
  if (stageBox) {
    obstacles.push({
      x0: (stageBox.x0 / 100) * mapW,
      x1: (stageBox.x1 / 100) * mapW,
      y0: (stageBox.y0 / 100) * mapH,
      y1: (stageBox.y1 / 100) * mapH,
    });
  }
  const overlaps = (r: NightTagRect) =>
    obstacles.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0);
  const inside = (r: NightTagRect) =>
    r.x0 >= 0 && r.y0 >= 0 && r.x1 <= mapW && r.y1 <= mapH;
  const clear = (side: NightTagSide) => {
    const r = nightTagRectFor(side, ex, ey);
    return inside(r) && !overlaps(r);
  };
  // Dots are soft: count the dot centres inside the side's box.
  const dotCount = (side: NightTagSide) => {
    const r = nightTagRectFor(side, ex, ey);
    return dotCenters.filter((d) => d.x > r.x0 && d.x < r.x1 && d.y > r.y0 && d.y < r.y1).length;
  };
  // Outward first: the direction from the table centre through the
  // seat is the side with open floor, never the table interior.
  // No table centre (should not happen — the seat always belongs to
  // a table) falls back to above-first, the old behaviour.
  const outward: NightTagSide = !tableCenter
    ? "above"
    : Math.abs(ex - tableCenter.x) > Math.abs(ey - tableCenter.y)
      ? ex >= tableCenter.x
        ? "right"
        : "left"
      : ey >= tableCenter.y
        ? "below"
        : "above";
  const order: NightTagSide[] = (
    [outward, "above", "below", "left", "right"] as NightTagSide[]
  ).filter((side, i, arr) => arr.indexOf(side) === i);
  // Fewest covered dots wins; outward first on a tie. Two or more
  // covered dots on every clear side means there is no clear space.
  const clearSides = order.filter(clear);
  if (clearSides.length === 0) return "hidden";
  let best = clearSides[0];
  for (const side of clearSides) {
    if (dotCount(side) < dotCount(best)) best = side;
  }
  return dotCount(best) >= 2 ? "hidden" : best;
}

