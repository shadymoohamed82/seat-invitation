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
import { demoLayoutTables } from "@/lib/events";
import {
  LEGACY_DEMO_LAYOUT,
  checkLayout,
  longSeatDotPx,
  longSeatHitPx,
  longSeatSpacingPx,
  minTableGap,
  roundSeatSpacingPx,
  seatDotPx,
  seatHitPx,
} from "@/lib/layout";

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
