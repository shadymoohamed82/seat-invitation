/**
 * Cinema-layout geometry tests (v1.2 — the second hall shape).
 *
 * The venue changes the SHAPE, not just the theme: a cinema venue
 * builds curved rows A–H facing a stage and main screen, with a centre
 * aisle and VIP rows at the front. The same contract as the round
 * tables (tests/layout.test.ts) applies here — no overlaps, nothing
 * off-canvas, no tap picking the wrong seat — at desktop and phone
 * widths. Cinema rows are checked against the CINEMA features (stage +
 * entrance only): a cinema hall has no dance floor, so checking the
 * rows against one would be a false failure.
 */
import { describe, expect, it } from "vitest";
import { demoLayoutTables } from "@/lib/events";
import {
  CINEMA_AISLE_X0_PCT,
  CINEMA_AISLE_X1_PCT,
  CINEMA_HALL_FEATURES,
  CINEMA_LAYOUT,
  CINEMA_ROW_LABELS,
  checkLayout,
  cinemaSeatMapPos,
  minTableGap,
  rowSeatDotPx,
  rowSeatHitPx,
  rowSeatSpacingPx,
} from "@/lib/layout";

describe("cinema layout geometry", () => {
  const tables = demoLayoutTables("cinema");

  it("is the approved conference shape: 8 rows A–H of 16 = 128 seats, VIP rows A–B", async () => {
    expect(tables).toHaveLength(8);
    expect(tables.every((t) => t.kind === "row")).toBe(true);
    expect(tables.map((t) => t.label)).toEqual(CINEMA_ROW_LABELS);
    expect(tables.reduce((n, t) => n + t.seats.length, 0)).toBe(128);
    expect(tables.filter((t) => t.vip).map((t) => t.label)).toEqual(["A", "B"]);
    expect(CINEMA_LAYOUT).toHaveLength(8);
  });

  it("has no overlapping rows and nothing off-canvas at desktop width (560px)", async () => {
    expect(checkLayout(tables, 560, CINEMA_HALL_FEATURES)).toEqual([]);
  });

  it("has no overlapping rows and nothing off-canvas at phone widths (358px, 326px, 256px)", async () => {
    for (const width of [358, 326, 256]) {
      expect(checkLayout(tables, width, CINEMA_HALL_FEATURES)).toEqual([]);
    }
  });

  it("keeps the centre aisle empty — no seat sits between x 46 and x 54", async () => {
    for (const row of CINEMA_LAYOUT) {
      for (let i = 0; i < row.seats; i++) {
        const pos = cinemaSeatMapPos(row.y, i, row.seats);
        // Every seat is on one side of the aisle or the other — never
        // inside it, never outside the row.
        expect(
          pos.x <= CINEMA_AISLE_X0_PCT || pos.x >= CINEMA_AISLE_X1_PCT,
          `row ${row.label} seat ${i} at x ${pos.x}`,
        ).toBe(true);
        expect(pos.x).toBeGreaterThanOrEqual(8);
        expect(pos.x).toBeLessThanOrEqual(92);
      }
    }
  });

  it("curves toward the stage: centre seats sit closer to the stage than edge seats", async () => {
    const row = CINEMA_LAYOUT[0];
    const edge = cinemaSeatMapPos(row.y, 0, row.seats);
    const centre = cinemaSeatMapPos(row.y, 7, row.seats);
    expect(centre.y).toBeLessThan(edge.y);
  });

  it("never lets a tap pick the wrong seat in a row", async () => {
    for (const width of [560, 358, 326, 256]) {
      const gap = rowSeatSpacingPx(width) - rowSeatDotPx(width);
      expect(gap, `row dot gap at ${width}px`).toBeGreaterThan(1);
      expect(rowSeatHitPx(width) / 2, `row hit half-width at ${width}px`).toBeLessThan(
        rowSeatSpacingPx(width),
      );
    }
  });

  it("keeps a real clear gap between neighbouring rows at both widths", async () => {
    for (const width of [560, 358]) {
      const { gapPct, pair } = minTableGap(tables, width);
      expect(gapPct, `min gap at ${width}px (${pair})`).toBeGreaterThan(0);
    }
  });

  it("is genuinely different from the round-tables layout", async () => {
    const round = demoLayoutTables("round");
    expect(round).toHaveLength(10);
    expect(round.reduce((n, t) => n + t.seats.length, 0)).toBe(120);
    expect(round.map((t) => t.label)).not.toEqual(tables.map((t) => t.label));
  });
});
