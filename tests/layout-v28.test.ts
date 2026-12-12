/**
 * v2.28 — square + oval geometry: seat spacing (the dot-gap rule),
 * footprints, and the mixed-grid gate. A square shares the round
 * box with seats around four sides; an oval is the same height but
 * wider, with seats on an ellipse. Both must clear the same
 * checkLayout gate as round tables at every width.
 */
import { describe, expect, it } from "vitest";
import {
  checkLayout,
  ENTRANCE_FEATURE,
  ovalSeatSpacingPx,
  seatDotPx,
  squareSeatPos,
  squareSeatSpacingPx,
  STAGE_FEATURE,
  tableFootprint,
  TABLE_SEAT_LIMITS,
} from "@/features/seating";
import type { TableSpec } from "@/lib/types";

const WIDTHS = [560, 358, 326, 256];

describe("square tables", () => {
  it("seats split evenly across the four sides, top first", () => {
    // 8 seats: 2 per side, top side first.
    expect(squareSeatPos(0, 8)).toEqual({ px: 25, py: -10 });
    expect(squareSeatPos(1, 8)).toEqual({ px: 75, py: -10 });
    expect(squareSeatPos(2, 8)).toEqual({ px: 110, py: 25 });
    expect(squareSeatPos(4, 8)).toEqual({ px: 25, py: 110 });
    expect(squareSeatPos(6, 8)).toEqual({ px: -10, py: 25 });
    // 5 seats: 2/1/1/1 — the extra seat goes to the top side.
    expect(squareSeatPos(0, 5)).toEqual({ px: 25, py: -10 });
    expect(squareSeatPos(2, 5)).toEqual({ px: 110, py: 50 });
    // 4 seats: one per side.
    expect(squareSeatPos(0, 4)).toEqual({ px: 50, py: -10 });
    expect(squareSeatPos(1, 4)).toEqual({ px: 110, py: 50 });
  });

  it("seat spacing clears the dot-gap rule at every width", () => {
    // The tightest square (8 seats, 2 per side) at phone width.
    for (const w of WIDTHS) {
      const gap = squareSeatSpacingPx(w, 8) - seatDotPx(w);
      expect(gap, `square 8-seat gap at ${w}px`).toBeGreaterThan(1);
    }
  });

  it("a square's footprint is the box plus the seat overhang", () => {
    // The square's seats sit 10% outside the box on every side, so
    // its footprint is 120% of the box plus the dot radii — a touch
    // wider and taller than a round table's (115% orbit). The grid
    // pitch still clears it (see the mixed-grid test below).
    const square = tableFootprint(
      { label: "T-01", kind: "square", x: 50, y: 50 },
      256,
    );
    expect(square.x1 - square.x0).toBeCloseTo(22.69, 1);
    expect(square.y1 - square.y0).toBeCloseTo(17.73, 1);
  });
});

describe("oval tables", () => {
  it("seat spacing clears the dot-gap rule at every width", () => {
    // The tightest legal oval (10 seats — the cap, see below) at
    // phone width.
    for (const w of WIDTHS) {
      const gap = ovalSeatSpacingPx(w, 10) - seatDotPx(w);
      expect(gap, `oval 10-seat gap at ${w}px`).toBeGreaterThan(1);
    }
  });

  it("11+ seats would break the dot-gap rule — that is why the cap is 10", () => {
    // The ellipse squeezes seats together near its ends: 11 seats
    // leave 0.54px at 256px, 12 leave -0.28px (the dots touch).
    expect(ovalSeatSpacingPx(256, 11) - seatDotPx(256)).toBeLessThan(1);
    expect(ovalSeatSpacingPx(256, 12) - seatDotPx(256)).toBeLessThan(0);
  });

  it("an oval's footprint is wider than a round table's", () => {
    const oval = tableFootprint(
      { label: "T-01", kind: "oval", x: 50, y: 50 },
      256,
    );
    const round = tableFootprint(
      { label: "T-01", kind: "round", x: 50, y: 50 },
      256,
    );
    expect(oval.x1 - oval.x0).toBeGreaterThan(round.x1 - round.x0);
    expect(oval.y1 - oval.y0).toBeCloseTo(round.y1 - round.y0, 1);
  });
});

describe("per-kind seat limits (v2.28)", () => {
  it("long tables start at 8 — the photo hall's real count", () => {
    expect(TABLE_SEAT_LIMITS.long).toEqual({ min: 8, max: 20, step: 2 });
    expect(TABLE_SEAT_LIMITS.square).toEqual({ min: 4, max: 8, step: 1 });
    expect(TABLE_SEAT_LIMITS.oval).toEqual({ min: 6, max: 10, step: 1 });
    expect(TABLE_SEAT_LIMITS.round).toEqual({ min: 6, max: 12, step: 1 });
  });
});

describe("mixed grids pass the gate", () => {
  it("round + square + oval in one grid, no overlap at any width", () => {
    const tables: TableSpec[] = [
      { label: "T-01", kind: "round", x: 20, y: 20, vip: false, seats: 10 },
      { label: "T-02", kind: "square", x: 50, y: 20, vip: false, seats: 8 },
      { label: "T-03", kind: "oval", x: 80, y: 20, vip: false, seats: 10 },
      { label: "T-04", kind: "round", x: 20, y: 55, vip: false, seats: 10 },
      { label: "T-05", kind: "square", x: 50, y: 55, vip: false, seats: 6 },
      { label: "T-06", kind: "oval", x: 80, y: 55, vip: false, seats: 10 },
    ];
    // Checked against stage + entrance only (no dance floor): the
    // middle column of a 3-column grid sits on the floor by design,
    // and this test is about table-table clearance, not the floor.
    for (const w of WIDTHS) expect(checkLayout(tables, w, [STAGE_FEATURE, ENTRANCE_FEATURE])).toEqual([]);
  });

  it("two ovals side by side in a 3-column grid would overlap — the gate catches it", () => {
    // An oval's footprint is 26.7% wide at phone width; a 4-column
    // grid (25% spacing) cannot hold one, which is why oval halls
    // cap at 3 columns in the generator.
    const tables: TableSpec[] = [
      { label: "T-01", kind: "oval", x: 12.5, y: 30, vip: false, seats: 10 },
      { label: "T-02", kind: "oval", x: 37.5, y: 30, vip: false, seats: 10 },
    ];
    expect(checkLayout(tables, 256).length).toBeGreaterThan(0);
  });
});
