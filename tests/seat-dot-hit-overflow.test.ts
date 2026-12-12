/**
 * D2 — the visible dot must not extend beyond its own hit box
 * (premium round, independent verifier, proved by a real tap).
 *
 * On the 300-seat compact render (0.7 scale, invite page at 390px,
 * map 356px) the round-table dot is 15px while the S-24-capped hit
 * button is 11px. The dot is a flex child of the button, so the
 * button's flex layout squeezes the dot's WIDTH to 11px but its
 * HEIGHT stays 15px — the dot renders as an 11x15 ellipse that
 * overflows its button by 2px top and bottom. The neighbour below
 * (rendered later, so it paints above) has its dot's top edge
 * 0.37px inside the seat above's button, and the hit test rounds
 * sub-pixel edges: a tap 4.5px below T-01,3's centre (8.1px from
 * T-01,4's centre) held seat 4. Measured live on the scratch
 * server before the fix:
 *
 *   map 356px, T-01,3 button 11x11 @ (77, 372.93), dot 11x15;
 *   T-01,4 centre 12.62px below T-01,3's centre (dx 0, dy 12.62);
 *   dot-4 top edge 383.55 vs tap point 382.93 — 0.62px ABOVE the
 *   dot's top edge, yet elementFromPoint returned seat 4's dot.
 *   Edge probe 1170/1200 (30 failures, all "seat 3, bottom -> 4").
 *
 * The fix is the clamp: the rendered dot is min(dot, hit), so what
 * a guest sees is what a guest taps, at every width / seat count /
 * scale / table kind. The hit boxes themselves are unchanged (the
 * S-24 caps still hold), and the dot is unchanged wherever it
 * already fits its button (scale 1, 10 seats: dot 15, hit 16).
 *
 * Model of the DOM hit test (same shape as the seatfix worker's
 * tapHits): two adjacent seats whose centres are `spacing` apart
 * (RENDERED spacing — the plan is inset 2.5% per side, SeatMap
 * MAP_FRAME_INSET_PCT, so the rendered chord is the layout.ts
 * spacing x 0.95; row halls skip the inset, so rows use x 1.0).
 * A tap 1px inside the edge of A's button toward B sits
 * (spacing - (hit/2 - 1)) px from B's centre; it is stolen by B's
 * dot iff that distance is under B's dot half-height. The +1px
 * rounding allowance is the measured sub-pixel flip above: the
 * hit test can claim a point up to ~1px outside the dot's
 * border box, so the dot must clear the edge point by >= 1px.
 */
import { describe, expect, it } from "vitest";
import {
  capSeatHitPx,
  longSeatDotPx,
  longSeatHitPx,
  longSeatSpacingPx,
  longTableHeightPct,
  ovalSeatSpacingPx,
  roundSeatSpacingPx,
  rowSeatDotPx,
  rowSeatHitPx,
  rowSeatSpacingPx,
  seatDotPx,
  seatDotRenderPx,
  seatHitPx,
  squareSeatSpacingPx,
} from "@/features/seating";

/** Rendered centre distance: layout.ts spacing x the plan inset. */
const PLAN_SCALE = 0.95; // 1 - 2 x 2.5% (SeatMap MAP_FRAME_INSET_PCT)
/** Sub-pixel hit-test rounding allowance, measured live (0.62px). */
const ROUNDING_PX = 1;

const WIDTHS = [256, 300, 326, 340, 356, 358, 376, 560];
const SCALES = [0.7, 0.8, 1];

/**
 * Does the neighbour's rendered dot steal the 1px-inside edge tap
 * on this seat's button? `spacing` is the RENDERED centre distance,
 * `hit` the button size, `dot` the RENDERED dot size.
 */
function edgeTapStolen(
  spacing: number,
  hit: number,
  dot: number,
): boolean {
  const tapFromNeighbourCentre = spacing - (hit / 2 - 1);
  return tapFromNeighbourCentre < dot / 2 + ROUNDING_PX;
}

describe("D2: the visible dot must not extend beyond its hit box", () => {
  it("the rendered dot never exceeds its hit box (round / square / oval / long / row)", () => {
    for (const w of WIDTHS) {
      for (const scale of SCALES) {
        for (const seats of [6, 8, 10, 12]) {
          // Round.
          expect(
            seatDotRenderPx(seatDotPx(w), seatHitPx(w, seats, scale)),
            `round dot>hit at ${w}px ${seats} seats scale ${scale}`,
          ).toBeLessThanOrEqual(seatHitPx(w, seats, scale));
          // Square / oval (same dot, their own spacing).
          expect(
            seatDotRenderPx(
              seatDotPx(w),
              capSeatHitPx(w, squareSeatSpacingPx(w, seats, scale)),
            ),
            `square dot>hit at ${w}px ${seats} seats scale ${scale}`,
          ).toBeLessThanOrEqual(
            capSeatHitPx(w, squareSeatSpacingPx(w, seats, scale)),
          );
          expect(
            seatDotRenderPx(
              seatDotPx(w),
              capSeatHitPx(w, ovalSeatSpacingPx(w, seats, scale)),
            ),
            `oval dot>hit at ${w}px ${seats} seats scale ${scale}`,
          ).toBeLessThanOrEqual(
            capSeatHitPx(w, ovalSeatSpacingPx(w, seats, scale)),
          );
        }
        // Long tables (their own dot + hit, seat-count height).
        for (const seats of [10, 20, 30]) {
          const hPct = longTableHeightPct(seats);
          expect(
            seatDotRenderPx(
              longSeatDotPx(w),
              longSeatHitPx(w, seats, hPct),
            ),
            `long dot>hit at ${w}px ${seats} seats`,
          ).toBeLessThanOrEqual(longSeatHitPx(w, seats, hPct));
        }
      }
      // Rows (no scale, no inset).
      expect(
        seatDotRenderPx(rowSeatDotPx(w), rowSeatHitPx(w)),
        `row dot>hit at ${w}px`,
      ).toBeLessThanOrEqual(rowSeatHitPx(w));
    }
  });

  it("the neighbour's dot cannot steal the 1px-inside edge tap", () => {
    for (const w of WIDTHS) {
      for (const scale of SCALES) {
        for (const seats of [6, 8, 10, 12]) {
          // Round: the D2 case — spacing from the table's own
          // geometry, rendered through the 2.5% plan inset.
          const roundSpacing =
            roundSeatSpacingPx(w, seats, scale) * PLAN_SCALE;
          expect(
            edgeTapStolen(
              roundSpacing,
              seatHitPx(w, seats, scale),
              seatDotRenderPx(seatDotPx(w), seatHitPx(w, seats, scale)),
            ),
            `round edge stolen at ${w}px ${seats} seats scale ${scale}`,
          ).toBe(false);
          // Square / oval.
          expect(
            edgeTapStolen(
              squareSeatSpacingPx(w, seats, scale) * PLAN_SCALE,
              capSeatHitPx(w, squareSeatSpacingPx(w, seats, scale)),
              seatDotRenderPx(
                seatDotPx(w),
                capSeatHitPx(w, squareSeatSpacingPx(w, seats, scale)),
              ),
            ),
            `square edge stolen at ${w}px ${seats} seats scale ${scale}`,
          ).toBe(false);
          expect(
            edgeTapStolen(
              ovalSeatSpacingPx(w, seats, scale) * PLAN_SCALE,
              capSeatHitPx(w, ovalSeatSpacingPx(w, seats, scale)),
              seatDotRenderPx(
                seatDotPx(w),
                capSeatHitPx(w, ovalSeatSpacingPx(w, seats, scale)),
              ),
            ),
            `oval edge stolen at ${w}px ${seats} seats scale ${scale}`,
          ).toBe(false);
        }
        for (const seats of [10, 20, 30]) {
          const hPct = longTableHeightPct(seats);
          expect(
            edgeTapStolen(
              longSeatSpacingPx(w, seats, hPct) * PLAN_SCALE,
              longSeatHitPx(w, seats, hPct),
              seatDotRenderPx(
                longSeatDotPx(w),
                longSeatHitPx(w, seats, hPct),
              ),
            ),
            `long edge stolen at ${w}px ${seats} seats`,
          ).toBe(false);
        }
      }
      expect(
        edgeTapStolen(
          rowSeatSpacingPx(w),
          rowSeatHitPx(w),
          seatDotRenderPx(rowSeatDotPx(w), rowSeatHitPx(w)),
        ),
        `row edge stolen at ${w}px`,
      ).toBe(false);
    }
  });

  it("the pinned D2 case: 356px map, 10 seats, 0.7 scale", () => {
    // Measured live before the fix: rendered centre distance 12.62
    // (layout.ts spacing 13.28 x 0.95 inset), hit 11, dot 15.
    const spacing = roundSeatSpacingPx(356, 10, 0.7);
    expect(spacing * PLAN_SCALE).toBeCloseTo(12.62, 1);
    expect(seatDotPx(356)).toBe(15);
    expect(seatHitPx(356, 10, 0.7)).toBe(11);
    // The fix: the rendered dot is the hit box, 11px — and the
    // edge tap now clears the neighbour's dot by 2.62px, over the
    // 1px rounding allowance.
    expect(seatDotRenderPx(15, 11)).toBe(11);
    expect(
      edgeTapStolen(spacing * PLAN_SCALE, 11, seatDotRenderPx(15, 11)),
    ).toBe(false);
    const clearance =
      spacing * PLAN_SCALE - (11 / 2 - 1) - seatDotRenderPx(15, 11) / 2;
    expect(clearance).toBeGreaterThanOrEqual(ROUNDING_PX);
    expect(clearance).toBeCloseTo(2.62, 1);
  });

  it("regression pins: the dot is unchanged where it already fits", () => {
    // 120-seat control (scale 1, 10 seats): dot 15, hit 16 — the
    // clamp is a no-op, so the control renders byte-identical.
    expect(seatHitPx(356, 10, 1)).toBe(16);
    expect(seatDotRenderPx(seatDotPx(356), seatHitPx(356, 10, 1))).toBe(15);
    // Demo long tables (seatfix proof): dot 14, hit 15 — no-op.
    expect(longSeatHitPx(326)).toBe(15);
    expect(
      seatDotRenderPx(longSeatDotPx(326), longSeatHitPx(326)),
    ).toBe(14);
    expect(longSeatHitPx(560)).toBe(28);
    expect(
      seatDotRenderPx(longSeatDotPx(560), longSeatHitPx(560)),
    ).toBe(14);
  });
});
