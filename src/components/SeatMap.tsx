"use client";

/**
 * The hall twin — the seat map drawn from the venue's LAYOUT data
 * (tables, stage, dance floor, entrance). No photo is involved: the map
 * IS the venue. Tables are positioned by their x/y on a 100×128 hall
 * plan (stage at the top, dance floor in the centre, entrance at the
 * bottom). Round tables show their seats as dots around the circle;
 * LONG tables stand VERTICALLY on the far sides, seats running down
 * both long sides — exactly like the approved hall-twin image. A row
 * hall instead shows curved ROWS A–H facing the stage and main screen,
 * with a centre aisle and VIP rows at the front (v1.2, retired from
 * the options in v2.23 — existing row halls still render).
 *
 * GEOMETRY (v1.1 — the map-overlap fix): sizes and positions come from
 * src/lib/layout.ts, the single source of truth, and are checked by
 * tests/layout.test.ts at desktop and phone widths. The rules that keep
 * the map clean: a round table's box is 15% wide with a 1.15 seat orbit
 * (v1 used 17% / 1.28, so adjacent rows touched), and long tables are
 * narrow vertical boxes (6.5% × 42%) — v1 drew them 34% wide and
 * horizontal, hanging 12% off the canvas and on top of the round
 * columns. Never change a size here without re-running the layout test.
 * v2.28: square tables share the round box (seats around four sides),
 * oval tables are wider (20%) with seats on an ellipse, and the editor
 * passes `draggable` so a table can be dragged (snap 1%, overlap
 * refused by the editor) as well as nudged.
 *
 * Seat colours (locked, approved): glowing gold = available,
 * deep burgundy = booked, gold crown = VIP reserved. A seat held by the
 * current guest gets a gold ring; a seat held by someone else pulses.
 *
 * PERFORMANCE: the map is memoised and each seat dot is a memoised
 * component — a live update that changes one seat must not re-render
 * the other 119. Available seats use a flat gold dot with a hairline
 * ring (no blur shadow: a 10px blur on 120 dots is the single most
 * expensive paint on the page); the glow appears only on hover, on the
 * guest's own seats, and in the legend — one or two elements at a time.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLang } from "./LanguageProvider";
import Hall3DView from "./hall3d/Hall3DView";
import { hasWebGL } from "@/lib/webgl";
import { findMyTableLabel, ZOOM_2D_SCALE } from "./hall3d/geometry";
import {
  ROW_AISLE_X0_PCT,
  ROW_AISLE_X1_PCT,
  ROW_BOX_H_PCT,
  DANCE_FLOOR,
  ENTRANCE,
  HALL_ASPECT,
  LONG_TABLE_H_PCT,
  LONG_TABLE_OVERHANG,
  LONG_TABLE_W_PCT,
  OVAL_TABLE_W_PCT,
  ROUND_TABLE_H_PCT,
  ROUND_TABLE_W_PCT,
  SEAT_ORBIT,
  SQUARE_TABLE_H_PCT,
  SQUARE_TABLE_W_PCT,
  STAGE,
  capSeatHitPx,
  ovalSeatSpacingPx,
  rowSeatMapPos,
  longSeatDotPx,
  longSeatHitPx,
  longTableRenderSize,
  featureLabelFits,
  rowSeatDotPx,
  rowSeatHitPx,
  seatDotPx,
  seatDotRenderPx,
  seatHitPx,
  squareSeatPos,
  squareSeatSpacingPx,
  type HallFeature,
} from "@/lib/layout";
import { contrastRatio, mixHex } from "@/lib/types";
import { featureLabel } from "@/lib/i18n-client";
import { tableOverlapsDanceFloor } from "@/lib/custom-venue";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

export interface SeatMapProps {
  tables: TableWithSeats[];
  theme: VenueTheme;
  /** Seat ids the current guest holds (gold ring). */
  mySeatIds?: Set<string>;
  /** Seat ids currently selected in a host flow (e.g. VIP assign). */
  selectedSeatIds?: Set<string>;
  /** Called when an available seat is tapped (guest/host flows). */
  onSeatClick?: (seat: SeatView) => void;
  /**
   * L-05 (full-team round, Phase 2): the seat whose hold request is
   * in flight right now — it glows gold immediately (optimistic,
   * local only; the confirm bar stays pending until the server
   * answers). Null = no hold in flight.
   */
  pendingSeatId?: string | null;
  /**
   * L-05: the seat whose hold just lost the race (another guest
   * took it) — it shakes once and the notice names the next step.
   * The parent clears it after the shake plays.
   */
  shakenSeatId?: string | null;
  /** Called when a TABLE is tapped (custom-venue editor). When set,
   * seat taps still work but do not select the table. */
  onTableClick?: (table: TableWithSeats) => void;
  /** The table the editor has selected — drawn with the gold ring,
   * the same "selected" meaning as VIP assign (v1.3). */
  selectedTableLabel?: string | null;
  /**
   * v2.6 (P0-7): allow the 3D hall view on this map. The toggle only
   * ever appears on an interactive GUEST map (HallStep passes
   * mySeatIds + onSeatClick) — the dashboard VIP flow stays 2D by
   * design (§2.4: assigning a seat is a precise act), the editor and
   * the picker thumbnails never get it. Pass false to suppress it
   * even on a guest map.
   */
  allow3D?: boolean;
  compact?: boolean;
  showLegend?: boolean;
  /**
   * v2.8 (§e.1): open the map zoomed to this table (guest maps —
   * the EntryCard "Find my table" target). Updates when it changes.
   */
  initialZoomTableLabel?: string | null;
  /**
   * v2.8: enable the 3D toggle on a NON-guest map (dashboard,
   * viewing only). A host assigning seats stays in 2D; in this mode
   * Hall3DView gets NO onSeatClick.
   */
  viewOnly3D?: boolean;
  /**
   * D-C4 (Step 9 polish): the ink for the map's CHROME — toolbar
   * pills, zoomed-table readout, retry link, legend — i.e. the ink
   * of the surface the map sits on, NOT the venue theme's ink. On
   * the dashboard the map lives in .card-live (dark, #faf6ef text)
   * while a light venue theme carries dark ink, so theme.ink goes
   * dark-on-dark there. Defaults to theme.ink: every light-surface
   * caller is unchanged. The map itself (tables, seats, labels)
   * always keeps the venue theme — only the chrome follows the
   * surface. The dashboard caller passes the card's ink
   * (HallMapSection — recorded for the coordinator, not this file).
   */
  chromeInk?: string;
  /**
   * 3D Option 1 (full-team round, Phase 2): the hero control lives
   * in HallStep, above this map — it opens 3D by bumping this
   * counter. open3DFocusLabel is the table 3D opens focused on
   * (the held table, from the hold card); null falls back to the
   * table the guest had zoomed in 2D, then the whole hall. No
   * signal, no open: 3D never opens by itself.
   */
  open3DSignal?: number;
  open3DFocusLabel?: string | null;
  /**
   * 3D Option 1: reports the 3D offer's state to the parent
   * (HallStep's hero button) — available means WebGL is present
   * and 3D has not failed; failed means the last load failed and
   * the parent must hide the hero button until a retry clears it;
   * mode tells the parent whether 3D is open right now, so the
   * hero (and the hold card's 3D button) hide while the guest is
   * already in 3D — an entry control must never offer the view
   * the guest is standing in.
   */
  onThreeDStatus?: (status: {
    available: boolean;
    failed: boolean;
    mode: "2d" | "3d";
  }) => void;
  /**
   * B-PATH (direction B): the seat the golden path walks to — the
   * guest's latest held seat, or their booked seat on "Find my
   * table". The path is an overlay layer only; the map is unchanged.
   * Null = no path. The path draws only while the map is unzoomed
   * (zoomed, the guest is already looking at their table) and never
   * under prefers-reduced-motion.
   */
  pathSeatId?: string | null;
  /**
   * Step 8 (F P2): seats that became booked on the last poll — the
   * host map pulses exactly these (the same night-dest-pulse the
   * guest map uses for the destination seat), WITHOUT the golden
   * path: the path is the guest's walk to their seat, it has no
   * meaning on the host map. The pulse is a once-animation, so a
   * seat that keeps the class after its 900 ms simply looks booked.
   */
  pulseSeatIds?: ReadonlySet<string>;
  /**
   * v2.23 Scope 3: the venue's own feature geometry (hall types,
   * custom halls — stored as features_json). When present (and the
   * hall is not a row hall), the venue's STAGE / ENTRANCE replace
   * the constants, extra features (AUCTION, SCREEN, PERFORMANCE
   * FLOOR, TREES, PATH, COVERED AREA) render as dashed zones, and
   * the dance floor shows only when the venue lists one. Without
   * it the constants + the old dance-floor rule stand (demo +
   * built-in round venues).
   */
  features?: HallFeature[] | null;
  /**
   * v2.28: drag tables with a pointer (custom-venue editor only).
   * A drag moves the table live (ghost) and snaps to 1% on release;
   * the editor validates the new spot (overlap is refused with a
   * reason) and the nudge buttons stay for precise moves and for
   * keyboards. A press under 6px is a tap, not a drag — tap targets
   * and table selection are untouched.
   */
  draggable?: boolean;
  /** Called on drag release with the snapped map-% position. */
  onTableDragEnd?: (table: TableWithSeats, x: number, y: number) => void;
}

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
): string {
  if (!table) return "none";
  const s = ZOOM_2D_SCALE;
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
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

function CrownIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-1.5 9h-15L3 8zm1.8 10h14.4v1.8H4.8V18z" />
    </svg>
  );
}

/**
 * v2.17.2 (P2, Wave 6) — a deeper gold for SMALL gold graphics on a
 * light hall: raw theme gold is 2.25:1 on the Grand Hall's cream, so
 * a gold dot or crown reads only by hue, not by contrast. Mixing
 * 30% toward the theme ink keeps it gold (70% gold) while clearing
 * WCAG 3:1 for non-text graphics on every venue, light and dark
 * (worst case 3.18:1, Garden Terrace — see
 * tests/seatmap-accessibility.test.ts). On dark halls the ink is
 * light, so the mix lightens instead — still gold, still ≥3:1.
 */
export function deepGold(theme: VenueTheme): string {
  return mixHex(theme.gold, theme.ink, 0.3);
}

export interface SeatDotColors {
  fill: string;
  border: string;
  /** Resting opacity — 1 for every state. A HELD-by-other seat still
   * pulses (the .seat-dot-held animation), but its RESTING state
   * must read: the old 0.55 opacity put it at ~1.76:1. */
  opacity: number;
}

/**
 * v2.17.2 (P2, Wave 6) — the fill + border of one seat dot, chosen
 * so the state reads on the hall behind it (WCAG 1.4.11, ≥3:1 for
 * the boundary or the fill, light AND dark palettes, every venue):
 * - FREE keeps the locked gold fill; the BORDER carries the
 *   contrast (deep gold — the old #fff8 border was 1.04:1 on cream).
 * - BOOKED keeps the locked burgundy fill; on dark-bg venues the
 *   raw burgundy is 2.2:1, so the border is burgundy lightened
 *   toward the ink instead of the old #00000033.
 * - HELD by someone else was #A08A5A at 0.55 opacity (~1.76:1):
 *   it is now a deeper hold tone at full opacity (≥3.66:1).
 * - HELD by me keeps the gold fill; the border is deep gold, the
 *   gold ring (seat-dot-mine) is the extra cue, not the only one.
 */
export function seatDotColors(
  seat: SeatView,
  mine: boolean,
  theme: VenueTheme,
): SeatDotColors {
  if (seat.status === "BOOKED") {
    return {
      fill: theme.burgundy,
      border:
        contrastRatio(theme.burgundy, theme.bg) >= 3
          ? "#00000033"
          : mixHex(theme.burgundy, theme.ink, 0.5),
      opacity: 1,
    };
  }
  if (seat.status === "HELD") {
    if (mine) return { fill: theme.gold, border: deepGold(theme), opacity: 1 };
    const held = mixHex("#A08A5A", theme.ink, 0.2);
    return { fill: held, border: held, opacity: 1 };
  }
  return { fill: theme.gold, border: deepGold(theme), opacity: 1 };
}

/**
 * v2.17.2 (P2, Wave 6) — the table keyboard rule, pure so the test
 * can prove it without a DOM: Enter/Space activate a table, every
 * other key does nothing, and a key pressed on a nested SEAT button
 * belongs to the seat — the seat is a real <button> and handles its
 * own keys, so the table must ignore it (target !== currentTarget).
 */
export function tableKeyActivates(
  key: string,
  target: EventTarget | null,
  currentTarget: EventTarget | null,
): boolean {
  if (target !== currentTarget) return false;
  return key === "Enter" || key === " ";
}

/** One seat dot — memoised so a map update only re-renders changed seats. */
const SeatDot = memo(function SeatDot({
  seat,
  mine,
  selected,
  pending,
  shake,
  theme,
  size,
  tableLabel,
  destPulse,
}: {
  seat: SeatView;
  mine: boolean;
  /** Host-selected (VIP assign, swap) — the same gold ring as "mine",
   * so "selected" always means the same thing (v1.3). */
  selected: boolean;
  /** L-05: the hold for this seat is in flight — optimistic gold glow. */
  pending?: boolean;
  /** L-05: this seat just lost the hold race — shake once. */
  shake?: boolean;
  theme: VenueTheme;
  size: number;
  tableLabel: string;
  /** B-PATH: the destination seat pulses once when the path lands. */
  destPulse?: boolean;
}) {
  // The dot's colours come from seatDotColors (contrast-proven per
  // state — see the comment there), never from ad-hoc hex here.
  const colors = seatDotColors(seat, mine, theme);
  return (
    <span
      className={[
        "seat-dot block rounded-full border",
        seat.status === "FREE" ? "seat-dot-available" : "",
        mine ? "seat-dot-mine" : "",
        selected && !mine ? "seat-dot-selected" : "",
        seat.status === "HELD" && !mine ? "seat-dot-held" : "",
        destPulse ? "night-dest-pulse" : "",
        pending ? "seat-dot-pending" : "",
        shake ? "seat-dot-shake" : "",
      ].join(" ")}
      style={{
        width: size,
        height: size,
        backgroundColor: colors.fill,
        borderColor: colors.border,
        opacity: colors.opacity,
      }}
      title={`${tableLabel} · ${seat.label}`}
    />
  );
});

export const SeatMap = memo(function SeatMap({
  tables,
  theme,
  // v2.6 (P0-7/P1-7): mySeatIds is UNDEFINED outside the guest flow —
  // the dashboard, editor and picker never pass it. Its presence is
  // the signal that this is a guest map: only a guest map gets the
  // 3D toggle and tap-to-zoom (a host assigning seats stays in 2D).
  mySeatIds,
  selectedSeatIds = new Set(),
  onSeatClick,
  pendingSeatId = null,
  shakenSeatId = null,
  onTableClick,
  selectedTableLabel = null,
  allow3D,
  compact = false,
  showLegend = true,
  initialZoomTableLabel = null,
  viewOnly3D = false,
  chromeInk: chromeInkProp,
  open3DSignal = 0,
  open3DFocusLabel = null,
  onThreeDStatus,
  pathSeatId = null,
  pulseSeatIds,
  features,
  draggable = false,
  onTableDragEnd,
}: SeatMapProps) {
  const { dict } = useLang();

  // D-C4: the chrome ink — the surface's ink, defaulting to the
  // venue theme's ink (every light-surface caller is unchanged).
  const chromeInk = chromeInkProp ?? theme.ink;

  // D-C4b: the frame inset for this map. Row halls skip it (their
  // seats are map-% inside a full-width box — the box-% = map-%
  // identity must not move); every other hall insets the plan so
  // the outer dots clear the frame. planScale converts a pointer
  // delta (frame-%) into plan-% for the drag handlers below.
  const frameInsetPct = tables.some((t) => t.kind === "row")
    ? 0
    : MAP_FRAME_INSET_PCT;
  const planScale = 1 - (2 * frameInsetPct) / 100;

  const guestMode = mySeatIds !== undefined;
  // Tap a table to zoom it (P1-7) — guest maps only, never the editor
  // (where a table tap selects the table for editing).
  const zoomEnabled = guestMode && !compact && !onTableClick;
  // The 3D toggle (P0-7) — guest maps only, never compact thumbnails.
  // v2.8: viewOnly3D also enables it on a non-guest map (dashboard,
  // viewing only — no seat clicks in 3D there).
  const threeDEnabled =
    (guestMode && !compact && !!onSeatClick && allow3D !== false) ||
    (viewOnly3D && !compact);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [zoomedTable, setZoomedTable] = useState<TableWithSeats | null>(() =>
    initialZoomTableLabel
      ? (tables.find((t) => t.label === initialZoomTableLabel) ?? null)
      : null,
  );
  // v2.8 (§e.1): "Find my table" — the map opens (or re-opens)
  // zoomed to the target table when the prop changes.
  useEffect(() => {
    setZoomedTable(
      initialZoomTableLabel
        ? (tables.find((t) => t.label === initialZoomTableLabel) ?? null)
        : null,
    );
  }, [initialZoomTableLabel, tables]);
  // No-WebGL devices never see the toggle: the map stays 2D and one
  // line says why (detected eagerly, so the guest never taps into a
  // dead end). A failed 3D load hides it the same way — until the
  // guest taps Retry, which clears the flag and re-offers 3D (the
  // next open re-fetches the chunk; see Hall3DView). The probe is
  // shared with ConfirmStep (src/lib/webgl.ts, DF-77) so both steps
  // agree on whether this device can do 3D.
  const [noWebGL, setNoWebGL] = useState(false);
  const [threeDFailed, setThreeDFailed] = useState(false);
  useEffect(() => {
    if (!threeDEnabled) return;
    if (!hasWebGL()) setNoWebGL(true);
  }, [threeDEnabled]);
  // 3D Option 1: the hero button lives in the parent (HallStep) —
  // report the offer's state so it can show the button, or the
  // reason line, or nothing. The parent's setter is guarded by
  // equality (see HallStep), so this never loops.
  const threeDAvailable = threeDEnabled && !noWebGL && !threeDFailed;
  useEffect(() => {
    if (!threeDEnabled) return;
    onThreeDStatus?.({
      available: threeDAvailable,
      failed: threeDFailed,
      mode,
    });
  }, [threeDEnabled, threeDAvailable, threeDFailed, mode, onThreeDStatus]);
  // 3D Option 1: the parent's open request (hero button, or the
  // hold card's "my table in 3D"). The focus is the requested
  // table, else the table zoomed in 2D, else the whole hall — the
  // same initialFocusLabel mechanism as before, just driven from
  // outside this component. The signal is a counter so two taps
  // on the same table still open (a boolean would not re-fire).
  const [threeDFocus, setThreeDFocus] = useState<string | null>(null);
  const lastOpenSignalRef = useRef(0);
  useEffect(() => {
    if (!threeDEnabled || open3DSignal <= lastOpenSignalRef.current) return;
    lastOpenSignalRef.current = open3DSignal;
    setThreeDFocus(open3DFocusLabel ?? zoomedTable?.label ?? null);
    setMode("3d");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open3DSignal, threeDEnabled]);

  // B-PATH: the golden path is MEASURED, never assumed — the
  // destination seat's real rendered centre, in the real hall
  // geometry, so the path lands on the real seat in ANY hall shape
  // (the twin criterion). Measuring also makes RTL correct for
  // free: the path follows the rendered seat wherever it is.
  // Under prefers-reduced-motion there is no path at all.
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const pathSeatElRef = useRef<HTMLButtonElement | null>(null);
  const [pathGeom, setPathGeom] = useState<{
    sx: number;
    sy: number;
    ex: number;
    ey: number;
    w: number;
    h: number;
  } | null>(null);

  // The map is responsive (full width, max 560px), so the seat dots must
  // size themselves to the rendered width: 18px dots on a 326px phone map
  // would touch, and a fixed 36px tap target would cover the neighbouring
  // seat's centre — a guest's tap would pick the wrong seat. Measure the
  // real width (before paint, so there is no flash) and use the same
  // sizing functions the layout test checks (src/lib/layout.ts).
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapWidth, setMapWidth] = useState(560);
  useLayoutEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const measure = () => setMapWidth(el.clientWidth || 560);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // v2.28 drag (editor only, `draggable`): the live ghost position
  // while a table is being dragged, and the in-progress drag in a
  // ref (pointer id, press point, the table's start spot, whether
  // it moved past the 6px tap/drag threshold). A drag ends by
  // snapping to 1% and calling onTableDragEnd; the click that
  // follows a real drag is swallowed so the table is not also
  // (re-)selected by the tap handler.
  const [dragGhost, setDragGhost] = useState<{
    label: string;
    x: number;
    y: number;
  } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
    table: TableWithSeats;
  } | null>(null);
  const suppressClickRef = useRef(false);
  // NIT-6 (§2c): the seat id whose hold was already started by
  // pointerdown, so the click that follows the same tap does not
  // fire a second hold. Cleared by that click, or on pointerup /
  // pointercancel (deferred a tick, so the click of the same tap
  // still sees it). A tap that never becomes a click (the poll
  // disabled the button mid-gesture) leaves the flag to expire on
  // the next pointerup — it never blocks a later, separate tap,
  // because pointerdown always overwrites it with the new seat.
  const seatPointerHeldRef = useRef<string | null>(null);
  const clearSeatPointerHeld = (seatId: string) => {
    setTimeout(() => {
      if (seatPointerHeldRef.current === seatId)
        seatPointerHeldRef.current = null;
    }, 0);
  };
  const beginDrag = (e: React.PointerEvent, table: TableWithSeats) => {
    if (!draggable || e.button !== undefined && e.button !== 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: table.x,
      origY: table.y,
      moved: false,
      table,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const el = mapRef.current;
    if (!d || !el || e.pointerId !== d.pointerId) return;
    const rect = el.getBoundingClientRect();
    // D-C4b: the pointer delta is frame-%; the ghost lives in
    // plan-%, so divide by planScale — otherwise the table tracks
    // 5% slower than the finger and lands inset-away from the drop.
    const dxPct = ((e.clientX - d.startClientX) / rect.width) * 100 / planScale;
    const dyPct =
      ((e.clientY - d.startClientY) / (rect.width / HALL_ASPECT)) * 100 / planScale;
    const movedPx = Math.hypot(
      e.clientX - d.startClientX,
      e.clientY - d.startClientY,
    );
    if (!d.moved && movedPx < 6) return;
    d.moved = true;
    setDragGhost({
      label: d.table.label,
      x: Math.min(100, Math.max(0, d.origX + dxPct)),
      y: Math.min(100, Math.max(0, d.origY + dyPct)),
    });
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    setDragGhost(null);
    if (!d.moved) return;
    // A real drag: swallow the click that follows it, and report the
    // snapped position — the editor validates it (overlap is refused
    // with a reason) and selects the table.
    suppressClickRef.current = true;
    const el = mapRef.current;
    const rect = el?.getBoundingClientRect();
    // D-C4b: plan-% delta, as in moveDrag above.
    const dxPct = rect
      ? ((e.clientX - d.startClientX) / rect.width) * 100 / planScale
      : 0;
    const dyPct = rect
      ? ((e.clientY - d.startClientY) / (rect.width / HALL_ASPECT)) * 100 / planScale
      : 0;
    const x = Math.min(100, Math.max(0, Math.round(d.origX + dxPct)));
    const y = Math.min(100, Math.max(0, Math.round(d.origY + dyPct)));
    onTableDragEnd?.(d.table, x, y);
  };
  // A cancelled drag (system interruption) moves nothing — the
  // pointer position on cancel is unreliable, so report nothing.
  const cancelDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    setDragGhost(null);
  };

  const hallStyle = {
    "--theme-bg": theme.bg,
    "--theme-ink": theme.ink,
    "--theme-gold": theme.gold,
  } as React.CSSProperties;

  // A hall is a row hall when it has rows — the map then shows the
  // main screen on the stage, a centre aisle, and no dance floor.
  const isRowHall = tables.some((t) => t.kind === "row");
  // v2.23 Scope 3: a venue's own features replace the constants
  // (row halls keep them — their stage carries the main screen and
  // their aisle is bespoke). The Gala's stage is wider than the
  // default, the Cabaret adds a screen + performance floor, the
  // Garden adds trees + a path. The dance floor shows only when the
  // venue lists one; without features the old rule (no table on it)
  // stands.
  const venueFeatures = !isRowHall && features ? features : null;
  // The venue's own STAGE/ENTRANCE replace the constants — and the
  // constants apply ONLY where the venue put nothing of its own. A
  // feature zone that overlaps the stage band IS the top of the
  // hall, not a stage: the Garden's COVERED AREA sits in the stage
  // band (y 2–9), so a fallback stage chip would print on top of
  // it. The Banquet keeps its stage: it lists no top feature, so
  // the fallback stands (its head table sits below the stage bar
  // by construction — see generateBanquetLayout).
  const boxesOverlap = (
    a: { x0: number; x1: number; y0: number; y1: number },
    b: { x0: number; x1: number; y0: number; y1: number },
  ) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const stageBox =
    venueFeatures?.find((f) => f.label === "STAGE") ??
    (venueFeatures?.some((f) => boxesOverlap(f, STAGE)) ? null : STAGE);
  const entranceBox =
    venueFeatures?.find((f) => f.label === "ENTRANCE") ??
    (venueFeatures?.some((f) => boxesOverlap(f, ENTRANCE)) ? null : ENTRANCE);
  const showDanceFloor = venueFeatures
    ? venueFeatures.some((f) => f.label === "DANCE FLOOR")
    : !isRowHall && !tables.some((t) => tableOverlapsDanceFloor(t));
  const extraFeatures = (venueFeatures ?? []).filter(
    (f) => f.label !== "STAGE" && f.label !== "ENTRANCE" && f.label !== "DANCE FLOOR",
  );

  // B-PATH: measure the path once the destination seat is in the
  // DOM (and again when the map resizes, the hall changes, or the
  // guest zooms — the path only draws while unzoomed, so a zoom
  // clears it). Start = the entrance band's centre; end = the seat
  // button's centre, both in frame pixels. (Placed here, after
  // entranceBox is declared — the staged position above the map
  // measure read it before its declaration and failed tsc.)
  // The same pass measures every seat dot's centre (frame pixels,
  // destination excluded) — the night tag's soft obstacle: a side
  // covering two or more dot centres is not clear space (D10).
  const [nightDotCenters, setNightDotCenters] = useState<Array<{ x: number; y: number }>>([]);
  useLayoutEffect(() => {
    if (!pathSeatId || reducedMotion || zoomedTable) {
      setPathGeom(null);
      setNightDotCenters([]);
      return;
    }
    const frame = mapRef.current;
    const seatEl = pathSeatElRef.current;
    if (!frame || !seatEl) {
      setPathGeom(null);
      setNightDotCenters([]);
      return;
    }
    const frameRect = frame.getBoundingClientRect();
    const seatRect = seatEl.getBoundingClientRect();
    if (frameRect.width === 0 || frameRect.height === 0) {
      setPathGeom(null);
      setNightDotCenters([]);
      return;
    }
    const box = entranceBox ?? ENTRANCE;
    const ex = seatRect.left - frameRect.left + seatRect.width / 2;
    const ey = seatRect.top - frameRect.top + seatRect.height / 2;
    setPathGeom({
      sx: ((box.x0 + box.x1) / 2 / 100) * frameRect.width,
      sy: ((box.y0 + box.y1) / 2 / 100) * frameRect.height,
      ex,
      ey,
      w: frameRect.width,
      h: frameRect.height,
    });
    setNightDotCenters(
      [...frame.querySelectorAll("span.seat-dot")]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - frameRect.left + r.width / 2, y: r.top - frameRect.top + r.height / 2 };
        })
        .filter((p) => Math.abs(p.x - ex) > 3 || Math.abs(p.y - ey) > 3),
    );
  }, [pathSeatId, reducedMotion, zoomedTable, mapWidth, tables, entranceBox]);
  const rowTables = tables.filter((t) => t.kind === "row");
  const rowTop = rowTables.length
    ? Math.min(...rowTables.map((t) => t.y)) - 4
    : 0;
  const rowBottom = rowTables.length
    ? Math.max(...rowTables.map((t) => t.y)) + 4
    : 0;

  const myTableLabel =
    mySeatIds && mySeatIds.size > 0
      ? findMyTableLabel(tables, mySeatIds)
      : null;

  // TAGFIX (D10, market readiness) — move first: the tag sits on
  // the outward side of the destination seat (see
  // nightTagPlacement), falling back through above/below/left/right
  // and omitted only when no side is clear. Same measured pathGeom
  // as the path, so it holds for any hall shape; "hidden" while the
  // overlay is unmeasured. The hard obstacles are the printed
  // labels: every table's label (centred on its table — the tag
  // must never print across "T-03" again), the dance-floor and
  // entrance texts, and the overlay's own "↑ ENTRANCE" line. The
  // stage chip is a separate obstacle inside nightTagPlacement.
  const destinationTable = pathSeatId
    ? tables.find((t) => t.seats.some((s) => s.id === pathSeatId)) ?? null
    : null;
  // The dance floor's printed text sits centred in its zone
  // (a custom venue may move the zone — same box the label uses).
  const danceFloorBox =
    venueFeatures?.find((f) => f.label === "DANCE FLOOR") ?? DANCE_FLOOR;
  const danceFloorTextRect: NightTagRect | null =
    pathGeom && showDanceFloor
      ? {
          x0: (((danceFloorBox.x0 + danceFloorBox.x1) / 2 / 100) * pathGeom.w) - 32,
          x1: (((danceFloorBox.x0 + danceFloorBox.x1) / 2 / 100) * pathGeom.w) + 32,
          y0: (((danceFloorBox.y0 + danceFloorBox.y1) / 2 / 100) * pathGeom.h) - 14,
          y1: (((danceFloorBox.y0 + danceFloorBox.y1) / 2 / 100) * pathGeom.h) + 14,
        }
      : null;
  const tagLabelRects: NightTagRect[] = pathGeom
    ? [
        ...tables.map((t) => {
          const cx = (t.x / 100) * pathGeom.w;
          const cy = (t.y / 100) * pathGeom.h;
          // Long vertical tables run their label down the slab;
          // row labels sit at the row's left edge; the rest centre
          // a horizontal "T-03" on the table.
          if (t.kind === "long" && t.orient !== "h")
            return { x0: cx - 8, x1: cx + 8, y0: cy - 24, y1: cy + 24 };
          if (t.kind === "row")
            return { x0: 0.01 * pathGeom.w, x1: 0.01 * pathGeom.w + 36, y0: cy - 8, y1: cy + 8 };
          return { x0: cx - 18, x1: cx + 18, y0: cy - 9, y1: cy + 9 };
        }),
        ...(danceFloorTextRect ? [danceFloorTextRect] : []),
        ...(entranceBox
          ? [
              {
                x0: (((entranceBox.x0 + entranceBox.x1) / 2 / 100) * pathGeom.w) - 42,
                x1: (((entranceBox.x0 + entranceBox.x1) / 2 / 100) * pathGeom.w) + 42,
                y0: (((entranceBox.y0 + entranceBox.y1) / 2 / 100) * pathGeom.h) - 8,
                y1: (((entranceBox.y0 + entranceBox.y1) / 2 / 100) * pathGeom.h) + 8,
              },
            ]
          : []),
        // The overlay's own "↑ ENTRANCE" line above the start dot.
        {
          x0: pathGeom.sx - 40,
          x1: pathGeom.sx + 40,
          y0: pathGeom.sy - 34,
          y1: pathGeom.sy - 22,
        },
      ]
    : [];
  const tagPlacement: NightTagPlacement = pathGeom
    ? nightTagPlacement(
        pathGeom.ex,
        pathGeom.ey,
        pathGeom.w,
        pathGeom.h,
        stageBox,
        destinationTable
          ? {
              x: (destinationTable.x / 100) * pathGeom.w,
              y: (destinationTable.y / 100) * pathGeom.h,
            }
          : null,
        tagLabelRects,
        nightDotCenters,
      )
    : "hidden";

  return (
    <div style={hallStyle}>
      {/* Guest-map toolbar (P1-7/P0-7): find-my-table and the
          zoomed-table readout. The 2D map is the default — 3D
          loads only when the guest taps it, and the map is one tap
          back. Nothing here renders on the editor or the picker
          thumbnails (see guestMode above).
          3D Option 1: the small 3D pill is GONE from guest maps —
          the hall step's hero button is the one way in. It stays
          on view-only HOST maps (dashboard, new-event review),
          where there is no hero button: removing it there would
          leave the host preview with no entry at all. */}
      {threeDEnabled && mode === "2d" && (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
          {viewOnly3D && !noWebGL && !threeDFailed && (
            <button
              type="button"
              onClick={() => setMode("3d")}
              className="rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: `${theme.gold}88`, color: chromeInk }}
            >
              {dict.view3D}
            </button>
          )}
          {myTableLabel && (
            <button
              type="button"
              onClick={() => {
                const t = tables.find((tb) => tb.label === myTableLabel);
                if (t) setZoomedTable(t);
              }}
              className="rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: `${theme.gold}88`, color: chromeInk }}
            >
              {dict.findMyTable}
            </button>
          )}
          {zoomedTable && (
            <button
              type="button"
              onClick={() => setZoomedTable(null)}
              className="rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: `${theme.gold}88`, color: chromeInk }}
            >
              {dict.showWholeHall}
            </button>
          )}
        </div>
      )}
      {threeDEnabled && mode === "2d" && zoomedTable && (
        <p className="mb-3 text-center text-sm font-semibold" style={{ color: chromeInk }}>
          {zoomedTable.displayName
            ? `${zoomedTable.displayName} · ${zoomedTable.label}`
            : zoomedTable.label}
          {" · "}
          {dict.capacitySeats.replace(
            "{seats}",
            String(zoomedTable.seats.filter((s) => s.status === "FREE").length),
          )}
          {" · "}
          {dict.free}
        </p>
      )}
      {(noWebGL || threeDFailed) && threeDEnabled && mode === "2d" && (
        <p className="mb-3 text-center text-sm opacity-70">
          {noWebGL ? dict.threeDUnavailable : dict.threeDLoadFailed}
          {/* 3D Option 1: a failed load hides 3D for the session no
              longer — Retry clears the flag and re-offers it. The
              next open re-fetches the chunk (see Hall3DView), so a
              retry is a real retry, not a replay of the failure. */}
          {threeDFailed && (
            <>
              {" "}
              {/* D-C4: the retry link wears the chrome ink like
                  the pills — an explicit theme.ink went
                  dark-on-dark on the dashboard's dark live card. */}
              <button
                type="button"
                onClick={() => setThreeDFailed(false)}
                className="font-bold underline"
                style={{ color: chromeInk }}
              >
                {dict.tryAgain}
              </button>
            </>
          )}
        </p>
      )}

      {mode === "3d" && threeDEnabled ? (
        <Hall3DView
          tables={tables}
          theme={theme}
          mySeatIds={mySeatIds}
          selectedSeatIds={selectedSeatIds}
          // v2.8: view-only 3D never takes a seat click — a host
          // assigning seats stays in 2D.
          onSeatClick={viewOnly3D ? undefined : onSeatClick}
          // 3D Option 1: the focus is the table the parent asked
          // for (hero: the 2D-zoomed table or the whole hall;
          // hold card: the held table), else the 2D zoom.
          initialFocusLabel={threeDFocus ?? zoomedTable?.label ?? null}
          onBackToMap={() => setMode("2d")}
          onLoadFailed={() => {
            setThreeDFailed(true);
            setMode("2d");
          }}
        />
      ) : (
      <div
        ref={mapRef}
        className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-2xl border"
        style={{
          aspectRatio: "100 / 128",
          borderColor: `${theme.gold}55`,
          // Step 9 (item 6): the bottom stop is the same 18% wash
          // as an OPAQUE mix, not a translucent ink — the old
          // `${theme.ink}18` let a dark parent (the dashboard's
          // live card) bleed through and darken the map bottom,
          // dimming ENTRANCE and the bottom tables. The vignette
          // reads the same on every surface now.
          background: `linear-gradient(180deg, ${theme.bg} 0%, ${theme.bg} 70%, ${mixHex(theme.bg, theme.ink, 0.18)} 100%)`,
        }}
      >
        {/* The plan itself — translated + scaled when the guest zooms
            to a table (P1-7). The frame above clips it, so a zoomed
            table fills the view; the stage/door labels scale with it
            and stay readable. transform-origin is the frame's top
            left; the translate is computed by zoomTransform2DInset.
            D-C4b: the plan is inset by frameInsetPct on every side,
            so the outer seat dots clear the frame (the % coordinates
            inside are plan-%, the inset mapping is the plan's own
            box — nothing inside changes). */}
        <div
          className="seat-map-plan absolute"
          style={{
            inset: `${frameInsetPct}%`,
            transform: zoomedTable
              ? zoomTransform2DInset(zoomedTable, mapWidth, frameInsetPct)
              : "none",
            transformOrigin: "0 0",
            transition: "transform 0.25s ease",
          }}
        >
        {/* Stage — top (position from layout.ts, the single source of truth).
            In a row hall the stage carries the main screen too. A
            venue whose own feature occupies the stage band has no
            stage chip at all (see stageBox above). */}
        {stageBox && (
        <div
          className={`absolute rounded-md border text-center font-semibold caps-wide uppercase flex items-center justify-center ${isRowHall ? "text-[9px]" : "text-[10px]"}`}
          style={{
            left: `${(stageBox.x0 + stageBox.x1) / 2}%`,
            top: `${(stageBox.y0 + stageBox.y1) / 2}%`,
            width: `${stageBox.x1 - stageBox.x0}%`,
            height: `${stageBox.y1 - stageBox.y0}%`,
            transform: "translate(-50%, -50%)",
            borderColor: `${theme.gold}88`,
            color: theme.gold,
            background: `${theme.ink}14`,
          }}
        >
          {isRowHall ? `${dict.stage} · ${dict.mainScreen}` : dict.stage}
        </div>
        )}

        {/* Dance floor — the wooden floor in the middle of the hall.
            A row hall has no dance floor; it has a centre aisle.
            A custom hall whose tables cover the floor has none either
            (see showDanceFloor above). */}
        {showDanceFloor && (
          <div
            className="absolute rounded-lg border border-dashed flex items-center justify-center text-center text-[10px] caps uppercase opacity-70"
            style={{
              left: `${(DANCE_FLOOR.x0 + DANCE_FLOOR.x1) / 2}%`,
              top: `${(DANCE_FLOOR.y0 + DANCE_FLOOR.y1) / 2}%`,
              width: `${DANCE_FLOOR.x1 - DANCE_FLOOR.x0}%`,
              height: `${DANCE_FLOOR.y1 - DANCE_FLOOR.y0}%`,
              transform: "translate(-50%, -50%)",
              borderColor: `${theme.gold}66`,
              color: theme.ink,
              background: `linear-gradient(135deg, ${theme.ink}14, ${theme.ink}08)`,
            }}
          >
            {dict.danceFloor}
          </div>
        )}

        {/* Centre aisle — row halls only, between the stage and the entrance. */}
        {isRowHall && (
          <div
            className="absolute border-x border-dashed"
            style={{
              left: `${ROW_AISLE_X0_PCT}%`,
              top: `${rowTop}%`,
              width: `${ROW_AISLE_X1_PCT - ROW_AISLE_X0_PCT}%`,
              height: `${rowBottom - rowTop}%`,
              borderColor: `${theme.gold}55`,
            }}
            aria-hidden
          />
        )}

        {/* Entrance — bottom centre. A venue whose own feature
            occupies the entrance band has no entrance chip (see
            entranceBox above). */}
        {entranceBox && (
        <div
          className="absolute rounded-t-md border-b-0 text-center text-[10px] caps-wide uppercase flex items-end justify-center pb-0.5 opacity-80"
          style={{
            left: `${(entranceBox.x0 + entranceBox.x1) / 2}%`,
            top: `${(entranceBox.y0 + entranceBox.y1) / 2}%`,
            width: `${entranceBox.x1 - entranceBox.x0}%`,
            height: `${entranceBox.y1 - entranceBox.y0}%`,
            transform: "translate(-50%, -50%)",
            borderColor: `${theme.gold}88`,
            color: theme.ink,
          }}
        >
          {dict.entrance}
        </div>
        )}

        {/* v2.23 Scope 3: the venue's extra features as dashed zones
            (AUCTION, SCREEN, PERFORMANCE FLOOR, TREES, PATH, COVERED
            AREA) — this is what makes a hall read as its own place.
            The visible label renders through featureLabel() in the
            current language (v2.24, F-A follow-up: the EN-only gate
            left the AUCTION zone an empty dashed box in AR).
            NIT-1 (§2c): the label renders only when it FITS its zone
            at the rendered width (featureLabelFits, src/lib/layout.ts
            — measured mapWidth, not the viewport). The old gate
            (zone >= 10% wide) let AUCTION through: its zone is 12%
            wide, but at 390px the zone is ~43px and the label ~58px,
            so it overflowed left onto the STAGE chip. A label that
            cannot fit is hidden — the dashed zone itself stays, and
            title/aria-label keep the meaning for hover + screen
            readers in both languages. Narrow zones (TREES, 8% wide)
            carry no text at any width — the zone itself is the
            marker. */}
        {extraFeatures.map((f) => (
          <div
            key={`${f.label}-${f.x0}-${f.y0}`}
            data-feature={f.label}
            className="absolute rounded-lg border border-dashed flex items-center justify-center text-center text-[9px] leading-tight caps uppercase opacity-70"
            style={{
              left: `${(f.x0 + f.x1) / 2}%`,
              top: `${(f.y0 + f.y1) / 2}%`,
              width: `${f.x1 - f.x0}%`,
              height: `${f.y1 - f.y0}%`,
              transform: "translate(-50%, -50%)",
              borderColor: `${theme.gold}66`,
              color: theme.ink,
              background: `linear-gradient(135deg, ${theme.ink}14, ${theme.ink}08)`,
            }}
            title={featureLabel(f.label, dict)}
            aria-label={featureLabel(f.label, dict)}
          >
            {featureLabelFits(featureLabel(f.label, dict), f.x1 - f.x0, mapWidth)
              ? featureLabel(f.label, dict)
              : null}
          </div>
        ))}

        {/* Tables */}
        {tables.map((table) => {
          // v2.28 drag: while this table is being dragged its ghost
          // position replaces its stored one (live, unsnapped).
          const ghost =
            dragGhost && dragGhost.label === table.label ? dragGhost : null;
          const left = `${ghost ? ghost.x : table.x}%`;
          const top = `${ghost ? ghost.y : table.y}%`;
          const seats = table.seats;
          const isLong = table.kind === "long";
          const isRow = table.kind === "row";
          const isSquare = table.kind === "square";
          const isOval = table.kind === "oval";
          // Sizes from layout.ts — the geometry test (tests/layout.test.ts)
          // proves these do not overlap at desktop and phone widths.
          // A row spans the full width of the map; its box is only
          // 6.5% tall (rows are 9.5% apart, so they never touch).
          // v2.5 (A1): the map honours the table's own geometry — a
          // compact round table renders smaller (scale), a long table
          // renders at its seat-count height (hPct), and a horizontal
          // long table swaps width and height (orient "h").
          // v2.28: a square has the round box; an oval is the same
          // height but wider (20%), so its seats sit on an ellipse.
          const scale = table.scale && table.scale > 0 && table.scale <= 1 ? table.scale : 1;
          const longSize = isLong ? longTableRenderSize(table) : null;
          const widthPct = isRow
            ? 100
            : isLong
              ? longSize!.wPct
              : isSquare
                ? SQUARE_TABLE_W_PCT * scale
                : isOval
                  ? OVAL_TABLE_W_PCT * scale
                  : ROUND_TABLE_W_PCT * scale;
          const heightPct = isRow
            ? ROW_BOX_H_PCT
            : isLong
              ? longSize!.hPct
              : isSquare
                ? SQUARE_TABLE_H_PCT * scale
                : ROUND_TABLE_H_PCT * scale;
          // v2.17.2 (P2, Wave 6): a table is keyboard-operable when it
          // is clickable — Tab reaches it, Enter/Space do what a tap
          // does, and the screen reader hears its state (zoomed open
          // or selected). Before this the div had role="button" and
          // an onClick but no tabIndex and no key handler at all.
          const interactive = !!(onTableClick || zoomEnabled);
          const isZoomed = zoomedTable?.label === table.label;
          const activateTable = () => {
            if (onTableClick) onTableClick(table);
            else if (zoomEnabled)
              setZoomedTable((cur) =>
                cur?.label === table.label ? null : table,
              );
          };
          return (
            <div
              key={table.id}
              className="absolute"
              data-table={table.label}
              onClick={
                interactive
                  ? () => {
                      // v2.28: the click that follows a real drag is
                      // swallowed — the drag already moved the table.
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false;
                        return;
                      }
                      activateTable();
                    }
                  : undefined
              }
              onPointerDown={draggable ? (e) => beginDrag(e, table) : undefined}
              onPointerMove={draggable ? moveDrag : undefined}
              onPointerUp={draggable ? endDrag : undefined}
              onPointerCancel={draggable ? cancelDrag : undefined}
              onKeyDown={
                interactive
                  ? (e) => {
                      if (tableKeyActivates(e.key, e.target, e.currentTarget)) {
                        e.preventDefault();
                        activateTable();
                      }
                    }
                  : undefined
              }
              role={interactive ? "button" : undefined}
              tabIndex={interactive ? 0 : undefined}
              aria-label={interactive ? table.label : undefined}
              aria-expanded={zoomEnabled ? isZoomed : undefined}
              aria-pressed={
                onTableClick ? selectedTableLabel === table.label : undefined
              }
              style={{
                left,
                top,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
                transform: "translate(-50%, -50%)",
                cursor: draggable
                  ? "grab"
                  : onTableClick || zoomEnabled
                    ? "pointer"
                    : undefined,
                // v2.28 drag: touch-action none ONLY in drag mode, so
                // a finger drag moves the table instead of scrolling
                // the page — and only on the table itself, never the
                // whole map.
                touchAction: draggable ? "none" : undefined,
                outline:
                  selectedTableLabel === table.label
                    ? `2px solid ${theme.gold}`
                    : undefined,
                outlineOffset: 2,
                borderRadius: isLong || isSquare ? "0.6rem" : "50%",
              }}
            >
              {/* Table surface — a circle for round tables, a vertical slab
                  for long tables, a faint horizontal band for a row.
                  v2.28: a square is a rounded slab, an oval an ellipse
                  (the box is wider than it is tall, so 50% reads as
                  an oval). */}
              {isRow ? (
                <div
                  className="absolute inset-x-0 top-[12%] bottom-[12%] rounded-full border"
                  style={{
                    borderColor: `${theme.gold}44`,
                    background: `${theme.ink}0a`,
                  }}
                  aria-hidden
                />
              ) : (
                <div
                  className="absolute inset-0 rounded-full border shadow-sm"
                  style={{
                    borderRadius: isLong || isSquare ? "0.6rem" : "50%",
                    borderColor: `${theme.gold}aa`,
                    background: table.vip
                      ? `linear-gradient(135deg, ${theme.gold}33, ${theme.gold}11)`
                      : `${theme.ink}0d`,
                  }}
                />
              )}
              {table.vip && isRow ? (
                <span
                  className="absolute left-[4.5%] top-1/2 -translate-y-1/2"
                  style={{ color: deepGold(theme) }}
                  title={dict.vipReserved}
                  aria-label={dict.vipReserved}
                >
                  <CrownIcon className="h-4 w-4" />
                </span>
              ) : table.vip ? (
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2"
                  style={{ color: deepGold(theme) }}
                  title={dict.vipReserved}
                  aria-label={dict.vipReserved}
                >
                  <CrownIcon className="h-4 w-4" />
                </span>
              ) : null}
              {/* Table label — centred for round tables; INSIDE the
                  slab for long tables (F31). A below-table label sat
                  at the map's bottom edge for the outer long tables
                  (T-09/T-10, y 61 + 21% half-height) and fell off the
                  frame entirely when one was zoomed (the zoom centres
                  the table, so anything below it clips); a horizontal
                  long table's below-label also crowded the ENTRANCE
                  strip. A vertical slab is too narrow for a horizontal
                  label, so it runs down the slab (writing-mode) — the
                  seats sit OUTSIDE the slab on every side, so the
                  label never collides with a dot, and it scales with
                  the table when zoomed. */}
              {isRow ? (
                <span
                  className="absolute left-[1%] top-1/2 -translate-y-1/2 text-[11px] font-bold tabular-nums tracking-wider"
                  style={{ color: theme.ink }}
                  dir="ltr"
                >
                  {table.label}
                </span>
              ) : isLong ? (
                <span
                  className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums tracking-wider"
                  style={{
                    color: theme.ink,
                    writingMode: table.orient === "h" ? undefined : "vertical-rl",
                  }}
                  dir="ltr"
                >
                  {table.label}
                </span>
              ) : (
                <span
                  className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums tracking-wider"
                  style={{ color: theme.ink }}
                  dir="ltr"
                >
                  {table.label}
                </span>
              )}
              {/* Seats */}
              {seats.map((seat, i) => {
                const mine = mySeatIds?.has(seat.id) ?? false;
                const selected = selectedSeatIds.has(seat.id);
                const clickable =
                  !!onSeatClick && (seat.status === "FREE" || mine || selected);
                let px: number, py: number;
                if (isRow) {
                  // Row: the arc position is in MAP-% (from
                  // layout.ts). The row's box spans the full map width,
                  // so x carries over; y is converted into box-%.
                  const pos = rowSeatMapPos(table.y, i, seats.length);
                  px = pos.x;
                  py =
                    ((pos.y - (table.y - ROW_BOX_H_PCT / 2)) /
                      ROW_BOX_H_PCT) *
                    100;
                } else if (isLong) {
                  // Vertical long table: seats run down both long sides.
                  // px sits just outside the box (overhang, % of box width).
                  // v2.5 (A1): a HORIZONTAL long table runs along the
                  // bottom instead — seats run along the top and bottom
                  // edges, 10% of the box height outside the slab.
                  if (table.orient === "h") {
                    const half = Math.ceil(seats.length / 2);
                    const side = i < half ? 0 : 1; // 0 = top edge, 1 = bottom edge
                    const idx = side === 0 ? i : i - half;
                    const count = side === 0 ? half : seats.length - half;
                    px = ((idx + 0.5) / count) * 100;
                    py = side === 0 ? -LONG_TABLE_OVERHANG * 100 : 100 + LONG_TABLE_OVERHANG * 100;
                  } else {
                    const half = Math.ceil(seats.length / 2);
                    const side = i < half ? 0 : 1; // 0 = left side, 1 = right side
                    const idx = side === 0 ? i : i - half;
                    const count = side === 0 ? half : seats.length - half;
                    px = side === 0 ? -LONG_TABLE_OVERHANG * 100 : 100 + LONG_TABLE_OVERHANG * 100;
                    py = ((idx + 0.5) / count) * 100;
                  }
                } else if (isSquare) {
                  // v2.28: square seats sit around the four sides
                  // (layout.ts squareSeatPos) — same box as a round
                  // table, so the dots land on the slab's edges.
                  const pos = squareSeatPos(i, seats.length);
                  px = pos.px;
                  py = pos.py;
                } else {
                  // Round — and oval (v2.28): the same angle formula
                  // in box-%, so on the oval's wider box the seats
                  // sit on an ellipse, not a circle.
                  const angle = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
                  px = 50 + 50 * Math.cos(angle) * SEAT_ORBIT;
                  py = 50 + 50 * Math.sin(angle) * SEAT_ORBIT;
                }
                // Dots and tap targets size to the rendered map width
                // (see the comment at the top of this component). The
                // compact picker thumbnails always use the smallest sizes.
                const size = isRow
                  ? compact
                    ? 10
                    : rowSeatDotPx(mapWidth)
                  : isLong
                    ? compact
                      ? 10
                      : longSeatDotPx(mapWidth)
                    : compact
                      ? 12
                      : seatDotPx(mapWidth);
                const key = seat.id;
                // Tap target: forgiving, but always smaller than the seat
                // spacing — it must never cover a neighbouring seat's
                // centre, or a tap picks the wrong seat (v1 used a fixed
                // 36px and did exactly that on phones). S-24 fix round:
                // the spacing is the table's OWN — seat count and
                // compact scale included (layout.ts seatHitPx /
                // capSeatHitPx). A 30-table hall renders at 0.7 scale,
                // where the old uncapped 25px box covered the
                // neighbour's centre and a real tap on T-01,1 held
                // T-01,2. The long tables had
                // the same hole until the premium round: longSeatHitPx
                // was uncapped dot+14 (28px) against ~17.5px of
                // spacing on a phone map, so a tap 5px off-centre
                // held the neighbour (T-09,2→T-09,3). It takes the
                // table's OWN seat count and height, so a stored
                // table whose hPct deviates from the generated
                // height still gets its true spacing.
                const hit = isRow
                  ? compact
                    ? 24
                    : rowSeatHitPx(mapWidth)
                  : isLong
                    ? compact
                      ? 24
                      : longSeatHitPx(mapWidth, seats.length, table.hPct)
                    : compact
                      ? 24
                      : isSquare
                        ? capSeatHitPx(
                            mapWidth,
                            squareSeatSpacingPx(mapWidth, seats.length, scale),
                          )
                        : isOval
                          ? capSeatHitPx(
                              mapWidth,
                              ovalSeatSpacingPx(mapWidth, seats.length, scale),
                            )
                          : seatHitPx(mapWidth, seats.length, scale);
                // D2 (premium round): the visible dot is clamped to
                // its own hit box (layout.ts seatDotRenderPx). The
                // hit box above shrinks where the geometry demands
                // it, but the dot did not — at 0.7 scale the dot was
                // 15px in an 11px button, and the button's flex
                // layout squeezed the dot's width to 11px while its
                // height stayed 15px, so the neighbour's dot painted
                // over the bottom edge of the seat above's button and
                // a real tap 4.5px below T-01,3's centre held seat 4.
                // The clamp is a no-op wherever the dot already fits
                // (scale 1, 10 seats: dot 15, hit 16; demo long
                // tables: dot 14, hit 15); it only bites where the
                // dot itself was the problem.
                const dotSize = seatDotRenderPx(size, hit);
                const dot = (
                  <SeatDot
                    seat={seat}
                    mine={mine}
                    selected={selected}
                    pending={pendingSeatId === seat.id}
                    shake={shakenSeatId === seat.id}
                    theme={theme}
                    size={dotSize}
                    tableLabel={table.label}
                    destPulse={
                      (seat.id === pathSeatId || pulseSeatIds?.has(seat.id)) &&
                      !reducedMotion
                    }
                  />
                );
                // v2.5 (B): EVERY seat is a button when the map is
                // interactive — a seat booked by someone else is a
                // DISABLED button, not a span, and its label says the
                // state ("T-03, Seat 4 — Booked"). A screen reader (and
                // a sighted guest tapping it) now knows it is taken
                // instead of wondering why nothing happens.
                const stateName =
                  seat.status === "BOOKED"
                    ? dict.booked
                    : seat.status === "HELD"
                      ? mine
                        ? dict.heldForYou
                        : dict.seatStateHeld
                      : dict.free;
                const ariaLabel = `${table.label}, ${seat.label} — ${stateName}`;
                if (clickable) {
                  return (
                    <button
                      key={key}
                      type="button"
                      ref={
                        seat.id === pathSeatId
                          ? (el) => {
                              pathSeatElRef.current = el;
                            }
                          : undefined
                      }
                      // NIT-6 (§2c): initiate the hold on pointerdown,
                      // not on click. On a churning hall the 3 s poll
                      // can flip this seat FREE → HELD/BOOKED between
                      // pointerdown and click; the button becomes
                      // disabled in place and the browser suppresses
                      // the click, so a click-only tap vanished with
                      // no feedback. The hold started at pointerdown
                      // still lands — and when the seat really was
                      // taken in that window the server answers
                      // SEAT_UNAVAILABLE, which useInviteFlow shows
                      // as the taken notice instead of silence. One
                      // gesture, one request: the click that follows
                      // this pointerdown is swallowed (see the ref
                      // above). Keyboard / assistive-tech activation
                      // has no pointerdown, so it still fires on
                      // click, exactly once.
                      onPointerDown={(e) => {
                        if (e.button !== undefined && e.button !== 0)
                          return;
                        seatPointerHeldRef.current = seat.id;
                        onSeatClick(seat);
                      }}
                      onPointerUp={() => clearSeatPointerHeld(seat.id)}
                      onPointerCancel={() =>
                        clearSeatPointerHeld(seat.id)
                      }
                      onClick={(e) => {
                        // In table-select mode a seat tap must not
                        // also select the table underneath it — and
                        // on a guest map it must not zoom it either.
                        if (onTableClick || zoomEnabled) e.stopPropagation();
                        if (seatPointerHeldRef.current === seat.id) {
                          seatPointerHeldRef.current = null;
                          return;
                        }
                        onSeatClick(seat);
                      }}
                      className="absolute flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2"
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        width: hit,
                        height: hit,
                        transform: "translate(-50%, -50%)",
                      }}
                      aria-label={ariaLabel}
                    >
                      {dot}
                    </button>
                  );
                }
                if (onSeatClick) {
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled
                      className="absolute flex items-center justify-center rounded-full"
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        width: hit,
                        height: hit,
                        transform: "translate(-50%, -50%)",
                      }}
                      aria-label={ariaLabel}
                    >
                      {dot}
                    </button>
                  );
                }
                return (
                  <span
                    key={key}
                    className="absolute flex items-center justify-center"
                    style={{
                      left: `${px}%`,
                      top: `${py}%`,
                      width: hit,
                      height: hit,
                      transform: "translate(-50%, -50%)",
                    }}
                    aria-label={ariaLabel}
                  >
                    {dot}
                  </span>
                );
              })}
            </div>
          );
        })}
        </div>
        {/* Orientation chips — only while zoomed, and only for the
            end that is OFF-frame at this zoom: the in-map label
            already says it for the end in view, so showing both
            would double the label (caught by the first screenshots).
            Up is the stage (far end); down is the entrance. */}
        {zoomedTable && zoomedTable.y > 40 && (
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full px-3 py-1 text-[10px] font-bold caps uppercase"
            style={{ color: theme.gold, background: `${theme.ink}22` }}
          >
            {dict.stage}
          </div>
        )}
        {zoomedTable && zoomedTable.y < 60 && (
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-[10px] font-bold caps uppercase"
            style={{ color: theme.ink, background: `${theme.gold}33` }}
          >
            {dict.entrance}
          </div>
        )}
        {/* B-PATH: the golden path overlay — an SVG layer on top of
            the unchanged map. A dashed gold path draws itself from
            the entrance to the chosen seat (~900 ms, once, keyed by
            the seat so a new pick redraws it), the destination seat
            pulses once, and the labels sit CLEAR of the dots: the
            ENTRANCE label rides above the start dot with a gap (the
            mockup's label sat on the dot), the "Your seat" tag rides
            on the OUTWARD side of the end dot — above a top seat,
            below a bottom seat, left/right of a side seat — moving
            around the stage chip and the printed labels first and
            omitted only when no side is clear (TAGFIX D10, see
            nightTagPlacement; the data-night-tag attribute on the
            overlay records the side, or "hidden"). The destination
            stays marked by the gold end-dot, the pulse and the path,
            and the hold card names the seat. Decorative — the seat
            button already
            carries the accessible name — so the whole layer is
            aria-hidden and pointer-events-none, and it never renders
            while zoomed or under reduced motion. */}
        {pathGeom && pathSeatId && !zoomedTable && !reducedMotion && (
          <div
            key={pathSeatId}
            className="pointer-events-none absolute inset-0"
            data-night-tag={tagPlacement}
            aria-hidden
          >
            <svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${pathGeom.w} ${pathGeom.h}`}
              preserveAspectRatio="none"
            >
              <path
                d={goldenPathD(pathGeom.sx, pathGeom.sy, pathGeom.ex, pathGeom.ey)}
                fill="none"
                stroke={theme.gold}
                strokeWidth={2.5}
                strokeDasharray={1}
                strokeDashoffset={1}
                pathLength={1}
                className="night-path-draw"
              />
              <circle
                cx={pathGeom.sx}
                cy={pathGeom.sy}
                r={6}
                fill="#F5EEDD"
                stroke={theme.gold}
                strokeWidth={2}
              />
              <circle
                cx={pathGeom.ex}
                cy={pathGeom.ey}
                r={8}
                fill={theme.gold}
              />
            </svg>
            <div
              className="caps absolute text-[10px] font-bold uppercase"
              style={{
                left: pathGeom.sx,
                top: pathGeom.sy - 22,
                transform: "translate(-50%, -100%)",
                color: theme.gold,
                whiteSpace: "nowrap",
              }}
            >
              ↑ {dict.entrance}
            </div>
            {tagPlacement !== "hidden" && (
              <div
                className="absolute text-sm font-bold"
                style={{
                  // D10: the tag's anchor follows its side — above /
                  // below centre on the seat, left / right centre on
                  // it vertically, always 16px clear of the dot.
                  ...(tagPlacement === "above"
                    ? { left: pathGeom.ex, top: pathGeom.ey - 16, transform: "translate(-50%, -100%)" }
                    : tagPlacement === "below"
                      ? { left: pathGeom.ex, top: pathGeom.ey + 16, transform: "translate(-50%, 0)" }
                      : tagPlacement === "left"
                        ? { left: pathGeom.ex - 16, top: pathGeom.ey, transform: "translate(-100%, -50%)" }
                        : { left: pathGeom.ex + 16, top: pathGeom.ey, transform: "translate(0, -50%)" }),
                  color: theme.gold,
                  whiteSpace: "nowrap",
                }}
              >
                ✦ {dict.nightYourSeat}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {showLegend && (
        <div
          className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs"
          // D-C4: the legend wears the chrome ink — the surface's
          // ink, not the venue theme's. On the dashboard's dark
          // live card theme.ink went dark-on-dark.
          style={{ color: chromeInk }}
        >
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full border" style={{ backgroundColor: theme.gold, borderColor: deepGold(theme), boxShadow: `0 0 8px ${theme.gold}` }} />
            {dict.free}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: theme.burgundy }} />
            {dict.booked}
          </span>
          <span className="flex items-center gap-1.5">
            <CrownIcon className="h-3.5 w-3.5" />
            {dict.vipReserved}
          </span>
        </div>
      )}
    </div>
  );
});
