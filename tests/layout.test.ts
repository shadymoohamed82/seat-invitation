/**
 * Hall-layout geometry tests — the regression guard for the v1.1 map fix.
 *
 * v1's hall map LOOKED fine in code review and passed 64/64 click checks,
 * yet on a real screen the tables overlapped: the long tables hung 12%
 * off the canvas and sat on top of the round columns, and adjacent round
 * rows touched. Clicks cannot see that — only geometry can. These tests
 * compute every table's visual footprint (table box + seat dots, which
 * are fixed px and so relatively bigger on a phone) and assert no overlap
 * and nothing off-canvas, at desktop (560px) and phone (358px) map widths.
 *
 * If you change a coordinate in layout.ts or a size in SeatMap.tsx,
 * these tests must still pass — that is the contract. See
 * src/lib/layout.ts for the full story.
 */
import { describe, expect, it } from "vitest";
import { demoLayoutTables } from "@/lib/shared/venue-layout";
import { LEGACY_DEMO_LAYOUT } from "@/features/seating";
import {
  capSeatHitPx,
  checkLayout,
  longSeatDotPx,
  longSeatHitPx,
  longSeatSpacingPx,
  minTableGap,
  ovalSeatSpacingPx,
  roundSeatSpacingPx,
  seatDotPx,
  seatHitPx,
  squareSeatSpacingPx,
} from "@/features/seating";

describe("hall layout geometry", () => {
  const tables = demoLayoutTables();

  it("is the approved hall: 8 round tables of 10 + 2 long tables of 20 = 120 seats", async () => {
    expect(tables).toHaveLength(10);
    expect(tables.filter((t) => t.kind === "round")).toHaveLength(8);
    expect(tables.filter((t) => t.kind === "long")).toHaveLength(2);
    expect(tables.reduce((n, t) => n + t.seats.length, 0)).toBe(120);
    expect(tables.filter((t) => t.vip).map((t) => t.label).sort()).toEqual([
      "T-01",
      "T-02",
    ]);
  });

  it("has no overlapping tables and nothing off-canvas at desktop width (560px)", async () => {
    expect(checkLayout(tables, 560)).toEqual([]);
  });

  it("has no overlapping tables and nothing off-canvas at phone width (358px)", async () => {
    expect(checkLayout(tables, 358)).toEqual([]);
  });

  it("has no overlapping tables and nothing off-canvas on narrow phones (326px and 256px maps)", async () => {
    // A 390px phone renders the map at ~326px (page + card padding); a
    // 320px phone at ~256px. The geometry must hold there too.
    expect(checkLayout(tables, 326)).toEqual([]);
    expect(checkLayout(tables, 256)).toEqual([]);
  });

  it("never lets a tap pick the wrong seat: dots do not touch and tap targets never cover a neighbouring seat's centre", async () => {
    // v1 used a fixed 36px tap target; on a phone map the seat spacing
    // is ~17px, so the target covered the neighbour's centre and a tap
    // selected the wrong seat. Dots and targets size to the map width.
    for (const width of [560, 358, 326, 256]) {
      const roundGap = roundSeatSpacingPx(width) - seatDotPx(width);
      expect(roundGap, `round dot gap at ${width}px`).toBeGreaterThan(1);
      expect(seatHitPx(width) / 2, `round hit half-width at ${width}px`).toBeLessThan(
        roundSeatSpacingPx(width),
      );
      const longGap = longSeatSpacingPx(width) - longSeatDotPx(width);
      expect(longGap, `long dot gap at ${width}px`).toBeGreaterThan(1);
      expect(longSeatHitPx(width) / 2, `long hit half-width at ${width}px`).toBeLessThan(
        longSeatSpacingPx(width),
      );
    }
  });

  it("keeps a real clear gap between neighbouring tables at both widths", async () => {
    for (const width of [560, 358]) {
      const { gapPct, pair } = minTableGap(tables, width);
      expect(gapPct, `min gap at ${width}px (${pair})`).toBeGreaterThan(0);
    }
  });

  it("would have caught the v1 layout — the old coordinates fail the same check", async () => {
    expect(checkLayout(LEGACY_DEMO_LAYOUT, 560).length).toBeGreaterThan(0);
    expect(checkLayout(LEGACY_DEMO_LAYOUT, 358).length).toBeGreaterThan(0);
  });
});

describe("compact-scale seat targeting (S-24 fix round)", () => {
  /**
   * The v1 rule ("tap targets never cover a neighbouring seat's
   * centre") was proved only at scale 1 — but a 30-table hall
   * renders its round tables at scale 0.7, so adjacent seat centres
   * sit ~12px apart on a 326px phone map while the old fixed hit
   * area was 25px wide: a real tap on T-01,1's centre held T-01,2
   * (verifier: worst button-box overlap 292.2 px², same pair).
   * The hit area must now be capped by the ACTUAL spacing — seat
   * count and table scale included — so a tap can never pick the
   * neighbour at any scale the generator produces (0.7/0.8/1).
   */
  it("round hit areas stay smaller than the true seat spacing at every scale", async () => {
    for (const width of [560, 358, 326, 256]) {
      for (const scale of [1, 0.8, 0.7]) {
        for (const seats of [6, 8, 10, 12]) {
          const spacing = roundSeatSpacingPx(width, seats, scale);
          const hit = seatHitPx(width, seats, scale);
          expect(
            hit / 2,
            `round hit half-width at ${width}px scale ${scale} ${seats} seats`,
          ).toBeLessThan(spacing);
          expect(
            hit,
            `round hit at ${width}px scale ${scale} ${seats} seats`,
          ).toBeLessThanOrEqual(seatDotPx(width) + 10);
        }
      }
    }
  });

  it("the old uncapped hit area fails the same check at 0.7 scale", async () => {
    // The regression pin: at 326px / 0.7 scale / 10 seats the
    // spacing is ~12.2px (0.7× the scale-1 spacing the old formula
    // assumed) while the old dot+10 hit area (25px) reaches 12.5px
    // from the centre — it covers the neighbour's centre. The new
    // capped value (10px) does not.
    const oldHit = seatDotPx(326) + 10; // the pre-fix formula
    expect(oldHit / 2).toBeGreaterThan(roundSeatSpacingPx(326) * 0.7);
    expect(seatHitPx(326, 10, 0.7) / 2).toBeLessThan(
      roundSeatSpacingPx(326, 10, 0.7),
    );
  });

  it("square and oval hit areas are capped by their own spacing at compact scale", async () => {
    for (const width of [358, 326, 256]) {
      for (const scale of [1, 0.8, 0.7]) {
        const squareSpacing = squareSeatSpacingPx(width, 8, scale);
        expect(
          capSeatHitPx(width, squareSpacing) / 2,
          `square hit half-width at ${width}px scale ${scale}`,
        ).toBeLessThan(squareSpacing);
        const ovalSpacing = ovalSeatSpacingPx(width, 12, scale);
        expect(
          capSeatHitPx(width, ovalSpacing) / 2,
          `oval hit half-width at ${width}px scale ${scale}`,
        ).toBeLessThan(ovalSpacing);
      }
    }
  });
});
