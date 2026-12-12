/**
 * v2.28 — generator: the long-table grid (Shady's photo hall),
 * square/oval grids, the wider row pitch (and its bottom-long
 * exception), and per-kind validation.
 */
import { describe, expect, it } from "vitest";
import {
  generateLayout,
  longGridFits,
  roundRowGapPct,
  rowYs,
  validateCustomLayout,
  validateHallSpec,
} from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";

const WIDTHS = [560, 358, 326, 256];
const spec = (o: Partial<typeof DEFAULT_HALL_SPEC>) => ({
  ...DEFAULT_HALL_SPEC,
  ...o,
});

describe("the photo hall: eight long tables", () => {
  it("8 long tables × 8 seats draw as two columns with a centre aisle, gate clean", () => {
    const g = generateLayout(
      spec({ roundTables: 0, longTables: 8, seatsPerLong: 8, vipTables: 0, danceFloor: false }),
    );
    expect(g.tables).toHaveLength(8);
    expect(g.tables.every((t) => t.kind === "long")).toBe(true);
    expect([...new Set(g.tables.map((t) => t.x))].sort()).toEqual([30, 70]);
    expect(g.tables.filter((t) => t.x === 30)).toHaveLength(4);
    expect(g.tables.filter((t) => t.x === 70)).toHaveLength(4);
    expect(validateCustomLayout(g.tables)).toEqual([]);
    for (const w of WIDTHS) {
      expect(validateCustomLayout(g.tables)).toEqual([]);
    }
    expect(g.notes.join(" ")).toMatch(/centre aisle/);
  });

  it("8 long tables × 10 seats are refused with the reason — four 10-seat rows do not fit", () => {
    expect(
      validateHallSpec(spec({ roundTables: 0, longTables: 8, seatsPerLong: 10, vipTables: 0 })),
    ).toEqual([
      expect.stringMatching(/too tall to stand four rows deep/),
    ]);
    expect(() =>
      generateLayout(spec({ roundTables: 0, longTables: 8, seatsPerLong: 10, vipTables: 0 })),
    ).toThrow(/too tall to stand four rows deep/);
    expect(longGridFits(8, 10)).toBe(false);
    expect(longGridFits(8, 8)).toBe(true);
    expect(longGridFits(6, 10)).toBe(true);
  });

  it("5–7 long tables also draw as a grid; 4 or fewer stay vertical at the sides", () => {
    for (const n of [5, 6, 7]) {
      const g = generateLayout(
        spec({ roundTables: 0, longTables: n, seatsPerLong: 8, vipTables: 0, danceFloor: false }),
      );
      expect(g.tables.map((t) => t.x).sort()).toEqual(
        expect.arrayContaining([30, 70]),
      );
    }
    const four = generateLayout(
      spec({ roundTables: 0, longTables: 4, seatsPerLong: 8, vipTables: 0, danceFloor: false }),
    );
    expect([...new Set(four.tables.map((t) => t.x))].sort()).toEqual([6.5, 93.5]);
  });
});

describe("square and oval tables in the grid", () => {
  it("a mixed hall (rounds + squares + ovals) generates and passes the gate", () => {
    const g = generateLayout(
      spec({
        roundTables: 6,
        seatsPerRound: 10,
        squareTables: 2,
        seatsPerSquare: 8,
        ovalTables: 2,
        seatsPerOval: 10,
        longTables: 0,
        vipTables: 2,
        danceFloor: true,
      }),
    );
    expect(g.tables).toHaveLength(10);
    expect(g.tables.filter((t) => t.kind === "square")).toHaveLength(2);
    expect(g.tables.filter((t) => t.kind === "oval")).toHaveLength(2);
    expect(validateCustomLayout(g.tables)).toEqual([]);
    // VIP is a round-table thing in the generator: only rounds are crowned.
    expect(g.tables.filter((t) => t.vip).every((t) => t.kind === "round")).toBe(true);
    expect(g.tables.filter((t) => t.vip)).toHaveLength(2);
  });

  it("an oval hall caps at 3 columns (15 tables at most)", () => {
    expect(
      validateHallSpec(spec({ roundTables: 0, ovalTables: 16, seatsPerOval: 10 })),
    ).toEqual(expect.arrayContaining([expect.stringMatching(/15 tables fit at most/)]));
    const g = generateLayout(
      spec({ roundTables: 0, longTables: 0, ovalTables: 15, seatsPerOval: 10, vipTables: 0, danceFloor: false }),
    );
    expect(g.tables).toHaveLength(15);
    expect(validateCustomLayout(g.tables)).toEqual([]);
  });

  it("per-kind seat limits are enforced on the spec", () => {
    expect(validateHallSpec(spec({ seatsPerLong: 6 }))).toEqual([
      "Long tables hold 8 to 20 seats.",
    ]);
    expect(validateHallSpec(spec({ seatsPerSquare: 9 }))).toEqual([
      "Square tables hold 4 to 8 seats.",
    ]);
    expect(validateHallSpec(spec({ seatsPerOval: 11 }))).toEqual([
      "Oval tables hold 6 to 10 seats.",
    ]);
    expect(validateHallSpec(spec({ squareTables: 31 }))).toEqual([
      expect.stringMatching(/between 0 and 30/),
    ]);
    expect(validateHallSpec(spec({ ovalTables: 16, roundTables: 0 }))).toEqual(
      expect.arrayContaining([expect.stringMatching(/15 tables fit at most/)]),
    );
  });
});

describe("row pitch: wider spacing, with the bottom-long exception", () => {
  it("full-size rows sit 2.5% apart — the 3D 'stuck together' fix", () => {
    expect(roundRowGapPct(1)).toBe(2.5);
    expect(roundRowGapPct(0.8)).toBe(2.5);
    // The 0.7 tier (26–30 tables, six rows) keeps the old 1% gap:
    // six rows at 2.5% do not fit between stage and entrance.
    expect(roundRowGapPct(0.7)).toBe(1);
  });

  it("a hall with a horizontal long table along the bottom keeps the 1% gap", () => {
    // Four rows at 2.5% end at y 85.6 and graze the long table (top
    // edge y 84.6 at phone width); at 1% they end at y 81.1.
    const wide = rowYs(4, 1, false);
    const narrow = rowYs(4, 1, true);
    expect(wide[3]).toBeGreaterThan(narrow[3]);
    expect(roundRowGapPct(1, true)).toBe(1);
    // And the generator agrees: 10–16 rounds + 1 long draws clean.
    for (const rounds of [10, 12, 16]) {
      const g = generateLayout(
        spec({ roundTables: rounds, longTables: 1, seatsPerLong: 20, vipTables: 0, danceFloor: false }),
      );
      expect(g.tables.filter((t) => t.kind === "long")).toHaveLength(1);
      expect(validateCustomLayout(g.tables)).toEqual([]);
    }
  });

  it("the wider gap does not push a 30-table hall off the canvas", () => {
    const g = generateLayout(
      spec({ roundTables: 30, seatsPerRound: 10, longTables: 0, vipTables: 0, danceFloor: false }),
    );
    expect(g.tables).toHaveLength(30);
    expect(validateCustomLayout(g.tables)).toEqual([]);
  });
});
