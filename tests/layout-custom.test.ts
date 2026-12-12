/**
 * Custom-venue generator tests (v2.3, §2.4) — the full matrix plus a
 * property-style sweep at all four rendered widths (560/358/326/256).
 * The generator either returns a map that passes checkLayout
 * everywhere, or refuses with a clean reason — never a broken map.
 */
import { describe, expect, it } from "vitest";
import { checkLayout } from "@/features/seating";
import type { TableSpec } from "@/lib/types";
import {
  DEFAULT_HALL_SPEC,
  type HallSpec,
} from "@/features/seating";
import {
  generateLayout,
  gridTableScale,
  nextFreeSlot,
  rowYs,
  tablesToSpec,
  validateCustomLayout,
  validateHallSpec,
} from "@/features/seating";

const WIDTHS = [560, 358, 326, 256];

function spec(patch: Partial<HallSpec>): HallSpec {
  return { ...DEFAULT_HALL_SPEC, ...patch };
}

describe("the standard hall", () => {
  it("generates the approved shape: 8 round × 10 + 2 long × 20 = 120 seats", async () => {
    const { tables, danceFloor } = generateLayout(DEFAULT_HALL_SPEC);
    expect(tables).toHaveLength(10);
    expect(tables.filter((t) => t.kind === "round")).toHaveLength(8);
    expect(tables.filter((t) => t.kind === "long")).toHaveLength(2);
    expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(120);
    expect(danceFloor).toBe(true);
  });

  it("labels T-01…T-10 in reading order, VIP the front two, long tables last", async () => {
    const { tables } = generateLayout(DEFAULT_HALL_SPEC);
    expect(tables.map((t) => t.label)).toEqual([
      "T-01", "T-02", "T-03", "T-04", "T-05",
      "T-06", "T-07", "T-08", "T-09", "T-10",
    ]);
    expect(tables.filter((t) => t.vip).map((t) => t.label)).toEqual(["T-01", "T-02"]);
    expect(tables[8]).toMatchObject({ kind: "long", x: 6.5, y: 61, seats: 20 });
    expect(tables[9]).toMatchObject({ kind: "long", x: 93.5, y: 61, seats: 20 });
    // Front row is nearest the stage (smallest y), left to right.
    expect(tables[0].y).toBeLessThan(tables[2].y);
    expect(tables[0].x).toBeLessThan(tables[1].x);
  });

  it("is deterministic — the same spec draws the same hall", async () => {
    expect(generateLayout(spec({ roundTables: 12, longTables: 0 }))).toEqual(
      generateLayout(spec({ roundTables: 12, longTables: 0 })),
    );
  });

  it("passes checkLayout at every rendered width", async () => {
    const { tables } = generateLayout(DEFAULT_HALL_SPEC);
    for (const w of WIDTHS) expect(checkLayout(tables, w)).toEqual([]);
  });
});

describe("the full matrix", () => {
  it.each([1, 4, 6, 8, 9, 12, 16, 20, 30])(
    "roundTables=%i × seats 6/8/10/12 × long 0/1/2 × VIP 0/2/4: seat total, labels, front VIP, clean at all widths",
    (roundTables) => {
      for (const seats of [6, 8, 10, 12]) {
        for (const longTables of [0, 1, 2]) {
          for (const vipTables of [0, 2, 4]) {
            const s = spec({ roundTables, seatsPerRound: seats, longTables, vipTables });
            // v2.5 (A1): the geometric rule — 9–16 round tables fit
            // ONE horizontal long table along the bottom; 17+ fit none;
            // ≤8 fit vertical longs stacked 2 per side.
            const invalid =
              (longTables > 1 && roundTables >= 9) ||
              (longTables > 0 && roundTables >= 17) ||
              // The 300-seat cap: 30×12 = 360 never draws.
              roundTables * seats + longTables * 20 > 300 ||
              vipTables > roundTables;
            if (invalid) {
              expect(() => generateLayout(s)).toThrow();
              continue;
            }
            const { tables } = generateLayout(s);
            expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(
              roundTables * seats + longTables * 20,
            );
            expect(tables.map((t) => t.label)).toEqual(
              tables.map((_, i) => `T-${String(i + 1).padStart(2, "0")}`),
            );
            expect(tables.filter((t) => t.vip)).toHaveLength(vipTables);
            // VIP tables are the front ones (smallest y, then leftmost x).
            const sorted = [...tables]
              .filter((t) => t.kind === "round")
              .sort((a, b) => a.y - b.y || a.x - b.x);
            expect(sorted.slice(0, vipTables).every((t) => t.vip)).toBe(true);
            expect(
              validateCustomLayout(tables),
              `round=${roundTables} seats=${seats} long=${longTables} vip=${vipTables}`,
            ).toEqual([]);
          }
        }
      }
    },
  );
});

describe("property sweep", () => {
  it("every (round 1–16 × seats {6,8,10,12} × long {0,2}) either passes checkLayout or refuses cleanly — never a broken map", async () => {
    for (let round = 1; round <= 16; round++) {
      for (const seats of [6, 8, 10, 12]) {
        for (const long of [0, 2]) {
          const s = spec({ roundTables: round, seatsPerRound: seats, longTables: long, vipTables: 2 });
          let made: { tables: TableSpec[] } | null = null;
          let error: string | null = null;
          try {
            made = generateLayout(s);
          } catch (err) {
            error = err instanceof Error ? err.message : String(err);
          }
          if (made) {
            expect(
              validateCustomLayout(made.tables),
              `round=${round} seats=${seats} long=${long}`,
            ).toEqual([]);
          } else {
            // A clean refusal names the problem in plain language.
            expect(error).toMatch(/./);
            expect(error).not.toMatch(/undefined|NaN/);
          }
        }
      }
    }
  });
});

describe("columns, dance floor and long tables", () => {
  it("9–12 round tables use 3 columns and lose the dance floor (with a note)", async () => {
    const made = generateLayout(spec({ roundTables: 12, longTables: 0 }));
    expect(new Set(made.tables.filter((t) => t.kind === "round").map((t) => t.x)).size).toBe(3);
    expect(made.danceFloor).toBe(false);
    expect(made.notes).toContain("No dance floor fits with this many tables.");
    expect(validateCustomLayout(made.tables)).toEqual([]);
  });

  it("13–16 round tables use 4 columns", async () => {
    const made = generateLayout(spec({ roundTables: 16, longTables: 0 }));
    expect(new Set(made.tables.filter((t) => t.kind === "round").map((t) => t.x)).size).toBe(4);
    expect(made.tables).toHaveLength(16);
    expect(validateCustomLayout(made.tables)).toEqual([]);
  });

  it("one round table is centred, clear of the stage and the dance floor", async () => {
    const { tables } = generateLayout(spec({ roundTables: 1, longTables: 0, vipTables: 0 }));
    expect(tables).toHaveLength(1);
    expect(tables[0].x).toBe(50);
    expect(validateCustomLayout(tables)).toEqual([]);
  });

  it("two long tables beside 9–16 round tables are refused, with the reason — but one fits", async () => {
    // v2.5 (A1): 9–16 round tables fit ONE horizontal long table
    // along the bottom (the "drop to 3 columns" idea cannot work: at
    // 3 columns the side column's footprint already overlaps the long
    // table, proved by checkLayout, ~1.7% in x) — so the generator
    // draws one and refuses a second, with the reason.
    expect(() => generateLayout(spec({ roundTables: 9, longTables: 2 }))).toThrow(
      /Only one long table fits beside 9 to 16 round tables/,
    );
    expect(validateHallSpec(spec({ roundTables: 12, longTables: 2 }))).toEqual([
      expect.stringMatching(/Only one long table fits/),
    ]);
    const one = generateLayout(spec({ roundTables: 10, longTables: 1 }));
    expect(one.tables.filter((t) => t.kind === "long")).toHaveLength(1);
    expect(one.tables.find((t) => t.kind === "long")?.orient).toBe("h");
  });

  it("long tables beside 17 or more round tables are refused, with the reason", async () => {
    expect(() => generateLayout(spec({ roundTables: 17, longTables: 1 }))).toThrow(
      /do not fit beside 17 or more round tables/,
    );
  });

  it("an odd long-table seat count rounds down to even", async () => {
    const { tables } = generateLayout(spec({ roundTables: 4, longTables: 1, seatsPerLong: 19 }));
    expect(tables.find((t) => t.kind === "long")?.seats).toBe(18);
  });

  it("the capacity cap refuses over 300 seats (server gate, hand-made layout)", async () => {
    // A generated spec CAN reach 300 now (v2.5, A1): 30 round tables
    // of 10, at the compact 0.7 scale. The cap is proven on a
    // hand-made layout through the same gate the server uses.
    // v2.28: 26 legal 12-seat round tables (312 seats) — the old
    // 16 × 20-seat tables break the round 6–12 limit now, so the
    // seat errors would fire instead of the cap alone.
    const big: TableSpec[] = Array.from({ length: 26 }, (_, i) => ({
      label: `T-${String(i + 1).padStart(2, "0")}`,
      kind: "round" as const,
      x: 50,
      y: 50,
      vip: false,
      seats: 12,
    }));
    expect(validateCustomLayout(big)).toEqual([
      expect.stringMatching(/up to 300 seats/),
    ]);
    // …and the largest drawable spec sits exactly on it.
    expect(
      validateHallSpec(
        spec({ roundTables: 30, seatsPerRound: 10, longTables: 0 }),
      ),
    ).toEqual([]);
    expect(
      generateLayout(spec({ roundTables: 30, seatsPerRound: 10, longTables: 0 }))
        .tables.reduce((n, t) => n + t.seats, 0),
    ).toBe(300);
  });

  it("more than 30 round tables is refused", async () => {
    expect(validateHallSpec(spec({ roundTables: 31 }))).toEqual([
      expect.stringMatching(/between 0 and 30/),
    ]);
  });

  it("a hall with no tables at all is refused", async () => {
    expect(validateHallSpec(spec({ roundTables: 0, longTables: 0, vipTables: 0 }))).toEqual([
      expect.stringMatching(/at least one table/),
    ]);
  });

  it("editing the seat count never renumbers a table", async () => {
    const a = generateLayout(spec({ roundTables: 6, seatsPerRound: 8 }));
    const b = generateLayout(spec({ roundTables: 6, seatsPerRound: 12 }));
    expect(a.tables.map((t) => t.label)).toEqual(b.tables.map((t) => t.label));
    expect(a.tables.map((t) => `${t.x},${t.y}`)).toEqual(b.tables.map((t) => `${t.x},${t.y}`));
  });
});

describe("validateCustomLayout (the server gate)", () => {
  it("rejects overlapping tables", async () => {
    const bad: TableSpec[] = [
      { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
      { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
    ];
    expect(validateCustomLayout(bad).length).toBeGreaterThan(0);
  });

  it("rejects a table hanging off the canvas", async () => {
    const bad: TableSpec[] = [
      { label: "T-01", kind: "round", x: 2, y: 50, vip: false, seats: 10 },
    ];
    expect(validateCustomLayout(bad).length).toBeGreaterThan(0);
  });

  it("rejects duplicate labels and odd long-table seats", async () => {
    const dup: TableSpec[] = [
      { label: "T-01", kind: "round", x: 24, y: 20, vip: false, seats: 10 },
      { label: "T-01", kind: "round", x: 76, y: 20, vip: false, seats: 10 },
    ];
    expect(validateCustomLayout(dup)).toEqual([expect.stringMatching(/Two tables are called T-01/)]);
    const odd: TableSpec[] = [
      { label: "T-01", kind: "long", x: 6.5, y: 61, vip: false, seats: 19 },
    ];
    expect(validateCustomLayout(odd)).toEqual([expect.stringMatching(/even seat count/)]);
  });

  it("accepts the generated standard hall", async () => {
    expect(validateCustomLayout(generateLayout(DEFAULT_HALL_SPEC).tables)).toEqual([]);
  });
});

describe("editor helpers", () => {
  it("nextFreeSlot finds the next front-row slot, and none in a full hall", async () => {
    const small = generateLayout(spec({ roundTables: 4, longTables: 0, vipTables: 0 }));
    const slot = nextFreeSlot(small.tables);
    expect(slot).not.toBeNull();
    expect(slot!.x).toBe(24);
    // The standard hall (8 round + 2 long) has no free round slot:
    // a 9th round table would need a third column, which the long
    // tables block.
    expect(nextFreeSlot(generateLayout(DEFAULT_HALL_SPEC).tables)).toBeNull();
    // A full 16-table hall has no slot either.
    expect(nextFreeSlot(generateLayout(spec({ roundTables: 16, longTables: 0 })).tables)).toBeNull();
  });

  it("nextFreeSlot lands exactly on the generator grid with a bottom long table (S-4 / NIT-2)", () => {
    // 9–16 grid tables + 1 long: the generator lays the long along
    // the bottom (y 89) and the grid rows on the narrow 1% pitch.
    // The slot for the next table must sit on that same grid — before
    // the fix it came back 4.5% low (76.99 vs the 4th row at 72.49).
    // Ground truth is the generator's own n+1 layout: the slot must
    // be one of its grid cells.
    for (let n = 9; n <= 15; n++) {
      const layout = generateLayout(spec({ roundTables: n, longTables: 1, vipTables: 0 }));
      const grown = generateLayout(spec({ roundTables: n + 1, longTables: 1, vipTables: 0 }));
      const slot = nextFreeSlot(layout.tables);
      if (n === 12) {
        // 12→13 changes the column count (3→4): no free slot to add
        // into, by design — the host uses the structured form instead.
        expect(slot).toBeNull();
        continue;
      }
      const gridYs = [...new Set(grown.tables.filter((t) => t.kind === "round").map((t) => t.y))];
      const gridXs = [...new Set(grown.tables.filter((t) => t.kind === "round").map((t) => t.x))];
      expect(slot).not.toBeNull();
      expect(gridYs).toContain(slot!.y);
      expect(gridXs).toContain(slot!.x);
    }
  });

  it("nextFreeSlot stays on the generator grid without a long table (S-4 control)", () => {
    for (let n = 9; n <= 15; n++) {
      if (n === 12) continue; // column change → null, covered above
      const layout = generateLayout(spec({ roundTables: n, longTables: 0, vipTables: 0 }));
      const grown = generateLayout(spec({ roundTables: n + 1, longTables: 0, vipTables: 0 }));
      const slot = nextFreeSlot(layout.tables);
      const gridYs = [...new Set(grown.tables.filter((t) => t.kind === "round").map((t) => t.y))];
      expect(slot).not.toBeNull();
      expect(gridYs).toContain(slot!.y);
    }
  });

  it("nextFreeSlot returns null at the 8→9 column change and finds the first cell in an all-long hall (S-4)", () => {
    expect(
      nextFreeSlot(generateLayout(spec({ roundTables: 8, longTables: 0, vipTables: 0 })).tables),
    ).toBeNull();
    expect(
      nextFreeSlot(generateLayout(spec({ roundTables: 8, longTables: 1, vipTables: 0 })).tables),
    ).toBeNull();
    // All-long hall: no grid tables yet — the first grid cell is the
    // front-centre cell of the one-row grid.
    const allLong = generateLayout(
      spec({ roundTables: 0, longTables: 5, vipTables: 0, seatsPerLong: 8 }),
    );
    expect(nextFreeSlot(allLong.tables)).toEqual({
      x: 50,
      y: rowYs(1, gridTableScale(1))[0],
    });
  });

  it("a head table does not trigger the narrow pitch (S-4 regression guard)", () => {
    // A head table carries orient "h" but sits at the FRONT (y 17) —
    // the generator does NOT narrow the grid pitch for it, so the slot
    // must stay on the wide pitch. NOTE: the head table's own +15 row
    // shift (and its compact 0.8 scale) are NOT applied by
    // nextFreeSlot yet — a separate known gap, named in the S-4
    // report, not claimed fixed here. This test pins the pitch only.
    const head = generateLayout(
      spec({ roundTables: 6, longTables: 0, vipTables: 0, headTable: true }),
    );
    const slot = nextFreeSlot(head.tables);
    expect(slot).not.toBeNull();
    expect(slot!.y).toBe(rowYs(4, gridTableScale(7))[3]);
    expect(slot!.y).not.toBe(rowYs(4, gridTableScale(7), true)[3]);
  });

  it("tablesToSpec round-trips a generated layout", async () => {
    const made = generateLayout(spec({ roundTables: 6, seatsPerRound: 8, longTables: 1, seatsPerLong: 14, vipTables: 2 }));
    const back = tablesToSpec(made.tables);
    expect(back.roundTables).toBe(6);
    expect(back.seatsPerRound).toBe(8);
    expect(back.longTables).toBe(1);
    expect(back.seatsPerLong).toBe(14);
    expect(back.vipTables).toBe(2);
    expect(generateLayout(back).tables.map((t) => `${t.label}:${t.x},${t.y}:${t.seats}`)).toEqual(
      made.tables.map((t) => `${t.label}:${t.x},${t.y}:${t.seats}`),
    );
  });

  it("tablesToSpec keeps a dance-floor clearing: Reset re-draws the same map (Wave 3, Worker C)", async () => {
    // A 12-table hall with a centre clearing stores 9 tables and a
    // free dance floor. The Settings editor rebuilds its spec from
    // those stored tables (tablesToSpec) and Reset re-generates from
    // it — before this fix the rebuilt spec said 9 tables with no
    // clearing, so Reset re-drew 9 tables in 3 columns, the middle
    // column covered the floor, and the dance floor vanished.
    for (const roundTables of [10, 12]) {
      const made = generateLayout(
        spec({ roundTables, seatsPerRound: 10, longTables: 0, vipTables: 0, danceFloor: true, danceFloorClearing: true }),
      );
      expect(made.danceFloor).toBe(true);
      const back = tablesToSpec(made.tables);
      expect(back.danceFloorClearing).toBe(true);
      expect(back.roundTables).toBe(roundTables);
      const redrawn = generateLayout(back);
      expect(redrawn.danceFloor).toBe(true);
      expect(redrawn.tables).toHaveLength(made.tables.length);
      expect(redrawn.tables.map((t) => `${t.label}:${t.x},${t.y}:${t.seats}`)).toEqual(
        made.tables.map((t) => `${t.label}:${t.x},${t.y}:${t.seats}`),
      );
    }
  });

  it("tablesToSpec does NOT invent a clearing for a hall without one", async () => {
    // 8 tables, 2 columns, floor fits: no middle column, no gap.
    const eight = generateLayout(spec({ roundTables: 8, seatsPerRound: 10, longTables: 0, vipTables: 0, danceFloor: true }));
    expect(eight.danceFloor).toBe(true);
    expect(tablesToSpec(eight.tables).danceFloorClearing).toBeUndefined();
    // 10 tables, no clearing: the middle column covers the floor, so
    // there is no floor to preserve and no clearing to infer.
    const ten = generateLayout(spec({ roundTables: 10, seatsPerRound: 10, longTables: 0, vipTables: 0, danceFloor: true }));
    expect(ten.danceFloor).toBe(false);
    expect(tablesToSpec(ten.tables).danceFloorClearing).toBeUndefined();
    expect(tablesToSpec(ten.tables).roundTables).toBe(10);
  });
});
