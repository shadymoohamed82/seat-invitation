/**
 * Layout generation — the generateLayout build pipeline: head table,
 * dance-floor clearing, grid tables, long tables, in call order.
 * Split verbatim from layout-generation.ts; public API on the barrel.
 */
import type { HallSpec } from "./venue-parsing";
import type { TableSpec } from "@/lib/types";
import { longTableHeightPct } from "@/lib/shared/layout-check";
import { specFeatures } from "./layout-generation-features";
import { COLUMN_X, COMPACT_TIERS, LONG_GRID_X, columnsFor, gridTableScale, longGridRowYs, longTablePlacement, rowYs, tableOverlapsDanceFloor } from "./layout-generation-geometry";
import type { GeneratedLayout } from "./layout-generation-geometry";
import { validateCustomLayout, validateHallSpec } from "./layout-generation-validation";

/**
 * The working state of one generateLayout run: the spec, the tables
 * built so far, and the grid geometry the steps share. Steps take
 * this object and nothing else, so generateLayout below is just the
 * call order — which is behaviour (the head table shifts the rows
 * before the clearing probes them; the clearing removes cells before
 * the grid is drawn).
 */
interface LayoutBuild {
  spec: HallSpec;
  tables: TableSpec[];
  notes: string[];
  /** Next table number (labels T-01… in reading order). */
  n: number;
  /** Long-table seats, rounded down to even. */
  seatsPerLong: number;
  gridTables: number;
  scale: number;
  cols: number;
  xs: number[];
  ys: number[];
  placement: "vertical" | "horizontal" | "grid" | "none";
  gridKinds: Array<"round" | "square" | "oval">;
  sizeQueues: Record<"round" | "square" | "oval", number[]>;
  cells: Array<{ r: number; c: number; i: number }>;
}

// The grid geometry: counts, scale, columns, row positions, long
// placement — decided BEFORE the rows are drawn, because a
// horizontal long table along the bottom needs the old 1% row gap
// (see roundRowGapPct), so the rows must know about it.
function startLayoutBuild(spec: HallSpec): LayoutBuild {
  // An odd long-table seat count is rounded DOWN to the even value
  // (seats run down both sides); the form shows the even value.
  const seatsPerLong = spec.seatsPerLong % 2 === 0 ? spec.seatsPerLong : spec.seatsPerLong - 1;
  // v2.28: the grid holds round + square + oval tables (a square has
  // the round box, an oval the same height), so the scale, columns
  // and rows all count GRID tables, not round tables alone.
  const gridTables =
    spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
  const scale = spec.headTable
    ? Math.min(gridTableScale(gridTables, (spec.ovalTables ?? 0) > 0), COMPACT_TIERS[0].scale)
    : gridTableScale(gridTables, (spec.ovalTables ?? 0) > 0);
  const cols = columnsFor(gridTables, (spec.ovalTables ?? 0) > 0);
  const xs = gridTables === 1 ? [50] : COLUMN_X[cols];
  const rows = gridTables === 0 ? 0 : Math.ceil(gridTables / cols);
  // v2.28: the placement is decided BEFORE the rows are drawn — a
  // horizontal long table along the bottom needs the old 1% row gap
  // (see roundRowGapPct), so the rows must know about it.
  const placement = longTablePlacement(gridTables, spec.longTables);
  const ys = rowYs(rows, scale, placement === "horizontal");
  // v2.6 (P1-1): mixed table groups — the round tables are drawn
  // group by group, each group at its own size, in reading order.
  const roundSizes: number[] = spec.tableGroups
    ? spec.tableGroups.flatMap((g) => Array.from({ length: g.count }, () => g.seats))
    : Array.from({ length: spec.roundTables }, () => spec.seatsPerRound);
  // v2.28: the grid's kinds, in reading order — rounds first, then
  // squares, then ovals — and one size queue per kind. A cell takes
  // its size from its own kind's queue, so a dance-floor clearing
  // that removes a middle cell cannot shift a square's size onto a
  // round table (or a 10-seat size onto an 8-seat one).
  const gridKinds: Array<"round" | "square" | "oval"> = [
    ...Array.from({ length: spec.roundTables }, () => "round" as const),
    ...Array.from({ length: spec.squareTables ?? 0 }, () => "square" as const),
    ...Array.from({ length: spec.ovalTables ?? 0 }, () => "oval" as const),
  ];
  const sizeQueues: Record<"round" | "square" | "oval", number[]> = {
    round: [...roundSizes],
    square: Array.from({ length: spec.squareTables ?? 0 }, () => spec.seatsPerSquare ?? 8),
    oval: Array.from({ length: spec.ovalTables ?? 0 }, () => spec.seatsPerOval ?? 10),
  };
  const cells: Array<{ r: number; c: number; i: number }> = [];
  for (let i = 0; i < gridTables; i++) {
    cells.push({ r: Math.floor(i / cols), c: i % cols, i });
  }
  return {
    spec, tables: [], notes: [], n: 0, seatsPerLong,
    gridTables, scale, cols, xs, ys, placement,
    gridKinds, sizeQueues, cells,
  };
}

// v2.6 (P1-1): a head table is drawn FIRST, at the front — a long
// table lying along the top of the hall — and the round rows start
// 15% lower so nothing sits on it. Its seat count is rounded down
// to even, like every long table. y 17 (not 12): the map draws the
// stage bar at y 2–9, and the head table's footprint must start
// below it — at y 12 the head table sat ON the stage, and the
// creation-path gate (which checks the stage) refused the hall
// live while the generator's own gate (which skipped the stage)
// passed it. One geometry, one gate.
function placeHeadTable(build: LayoutBuild): void {
  const { spec } = build;
  if (!spec.headTable) return;
  // v2.6 (live fix): with a head table the round tables shrink to
  // compact scale — stage + head table + full-size rows + entrance
  // do not fit in one hall, and the host's hall must not silently
  // lose its last row to the entrance.
  const headSeats = (spec.headTableSeats ?? 12) % 2 === 0 ? (spec.headTableSeats ?? 12) : (spec.headTableSeats ?? 12) - 1;
  build.n++;
  build.tables.push({
    label: `T-${String(build.n).padStart(2, "0")}`,
    kind: "long",
    x: 50,
    y: 17,
    vip: true,
    seats: headSeats,
    hPct: longTableHeightPct(headSeats),
    orient: "h",
    displayName: "Head Table",
  });
  for (let i = 0; i < build.ys.length; i++) build.ys[i] += 15;
  build.notes.push("The head table sits at the front of the hall, facing the room.");
}

// Which middle-column cells a clearing would remove, nearest the
// floor centre first, until no middle table overlaps the floor.
// Used both to apply the clearing and to offer it as the fix for
// a hall generated without it (so the offered count is the real
// one, not a guessed constant).
function middleCellsToClear(
  build: LayoutBuild,
  list: Array<{ r: number; c: number; i: number }>,
): Array<{ r: number; c: number; i: number }> {
  const { xs, ys, scale, gridKinds } = build;
  const middle = list
    .filter((cell) => cell.c === 1)
    .sort((a, b) => Math.abs(ys[a.r] - 50) - Math.abs(ys[b.r] - 50));
  const removed: Array<{ r: number; c: number; i: number }> = [];
  const remaining = [...list];
  for (const cell of middle) {
    // The probe uses the cell's own kind: an oval's footprint is
    // wider than a round table's, so a round probe would call a
    // middle oval clear when it still covers the floor.
    const stillOverlapping = remaining.some(
      (c) =>
        c.c === 1 &&
        tableOverlapsDanceFloor({
          label: "T",
          kind: gridKinds[c.i],
          x: xs[1],
          y: ys[c.r],
          ...(scale !== 1 ? { scale } : {}),
        }),
    );
    if (!stillOverlapping) break;
    removed.push(cell);
    remaining.splice(remaining.indexOf(cell), 1);
  }
  return removed;
}

// v2.7 (P2-3): a centre clearing for the dance floor. In a 3-column
// hall the middle column (x 50) covers the dance floor (x 37–63,
// y 35–65). Clearing removes middle-column cells nearest the
// floor's centre (y 50) — cost: 2 tables in a 10-table hall, 3 in
// an 11–12-table hall, where the bottom middle table's top edge
// still grazes the floor — and the floor is free. The grid shape
// does not change; cells simply stay empty. The removal is greedy
// (remove until no middle table overlaps the floor) and the note
// states the ACTUAL count, because a fixed "2" was wrong for 12
// tables (the bottom middle table at y 72 still overlapped).
function applyDanceFloorClearing(build: LayoutBuild): void {
  const { spec } = build;
  if (!spec.danceFloorClearing || build.cols !== 3) return;
  const toRemove = middleCellsToClear(build, build.cells);
  for (const cell of toRemove) {
    const idx = build.cells.indexOf(cell);
    if (idx >= 0) build.cells.splice(idx, 1);
  }
  const clearedTables = toRemove.length;
  if (clearedTables > 0) {
    // The note counts tables, not round tables — a mixed grid can
    // lose a square or an oval to the clearing too.
    const noun =
      (spec.squareTables ?? 0) + (spec.ovalTables ?? 0) > 0
        ? "tables"
        : "round tables";
    build.notes.push(
      clearedTables === 1
        ? `One table was left out to clear the dance floor — this hall seats ${build.gridTables - 1} ${noun} instead of ${build.gridTables}.`
        : `${clearedTables} tables were left out to clear the dance floor — this hall seats ${build.gridTables - clearedTables} ${noun} instead of ${build.gridTables}.`,
    );
  }
}

/** Draw the grid tables into the remaining cells, in reading order. */
function placeGridTables(build: LayoutBuild): void {
  const { spec, xs, ys, scale, gridKinds, sizeQueues } = build;
  for (let i = 0; i < build.cells.length; i++) {
    const { r, c, i: g } = build.cells[i];
    const kind = gridKinds[g];
    build.n++;
    build.tables.push({
      label: `T-${String(build.n).padStart(2, "0")}`,
      kind,
      x: xs[c],
      y: ys[r],
      // VIP is a round-table thing in the generator: the first
      // vipTables ROUND tables in reading order.
      vip: kind === "round" && i < spec.vipTables,
      seats: sizeQueues[kind].shift() ?? spec.seatsPerRound,
      ...(scale !== 1 ? { scale } : {}),
    });
  }
}

/** Long tables in two columns with a centre aisle (the banquet hall
 * in Shady's photo). Rows fill front to back; the grid-fit check
 * already proved they clear each other. */
function placeLongTablesGrid(build: LayoutBuild): void {
  const gridYs = longGridRowYs(build.spec.longTables, build.seatsPerLong);
  for (let i = 0; i < build.spec.longTables; i++) {
    build.n++;
    const r = Math.floor(i / 2);
    const c = i % 2;
    build.tables.push({
      label: `T-${String(build.n).padStart(2, "0")}`,
      kind: "long",
      x: LONG_GRID_X[c],
      y: gridYs[r],
      vip: false,
      seats: build.seatsPerLong,
      hPct: longTableHeightPct(build.seatsPerLong),
    });
  }
  build.notes.push("Long tables stand in two columns with a centre aisle.");
}

/** Long tables stacked vertically on the far sides. Stack two per
 * side, centred on y 61 (the demo position): the stack's total
 * height decides the centres, so short tables sit closer together
 * and tall ones never run off the canvas. */
function placeLongTablesVertical(build: LayoutBuild): void {
  const { seatsPerLong } = build;
  const heights = Array.from({ length: build.spec.longTables }, () =>
    longTableHeightPct(seatsPerLong),
  );
  const perSide: number[][] = [[], []];
  heights.forEach((h, i) => perSide[i % 2].push(h));
  // The i-th long table goes to side i%2, position floor(i/2) in its stack.
  const sideStacks: Array<Array<{ h: number; y: number }>> = [[], []];
  for (const side of [0, 1]) {
    const hs = perSide[side];
    const total = hs.reduce((a, b) => a + b, 0) + (hs.length - 1) * 4;
    let y = 61 - total / 2;
    for (const h of hs) {
      sideStacks[side].push({ h, y: y + h / 2 });
      y += h + 4;
    }
  }
  for (let i = 0; i < build.spec.longTables; i++) {
    build.n++;
    const side = i % 2;
    const slot = sideStacks[side][Math.floor(i / 2)];
    build.tables.push({
      label: `T-${String(build.n).padStart(2, "0")}`,
      kind: "long",
      x: side === 0 ? 6.5 : 93.5,
      y: slot.y,
      vip: false,
      seats: seatsPerLong,
      hPct: slot.h,
    });
  }
}

/** One horizontal long table along the bottom of the hall. */
function placeLongTablesHorizontal(build: LayoutBuild): void {
  build.n++;
  build.tables.push({
    label: `T-${String(build.n).padStart(2, "0")}`,
    kind: "long",
    x: 50,
    y: 89,
    vip: false,
    seats: build.seatsPerLong,
    hPct: longTableHeightPct(build.seatsPerLong),
    orient: "h",
  });
  build.notes.push("The long table lies along the bottom of the hall — the sides are full of round tables.");
}

/** Place the long tables with the placement decided before the rows
 * were drawn — `placement` was decided before the rows were drawn
 * (above) — the long tables are placed with the same decision. */
function placeLongTables(build: LayoutBuild): void {
  if (build.placement === "grid") placeLongTablesGrid(build);
  else if (build.placement === "vertical") placeLongTablesVertical(build);
  else if (build.placement === "horizontal") placeLongTablesHorizontal(build);
}

// The dance floor survives only when the spec asked for it AND no
// table sits on it (2-column halls). With 3–5 columns the middle
// column covers it — say so once, on the review screen.
function resolveDanceFloor(build: LayoutBuild): {
  danceFloor: boolean;
  danceFloorFix: GeneratedLayout["danceFloorFix"];
} {
  const { spec } = build;
  const danceFloor =
    spec.danceFloor && !build.tables.some((t) => tableOverlapsDanceFloor(t));
  let danceFloorFix: GeneratedLayout["danceFloorFix"] = null;
  if (spec.danceFloor && !danceFloor) {
    build.notes.push("No dance floor fits with this many tables.");
    // v2.7 (P2-3): a 3-column hall (9–12 round tables) can clear the
    // centre instead of shrinking to 8 — cost 2 tables in a 10-table
    // hall, 3 in an 11–12-table hall — offered as the fix. The cost
    // is computed from the same greedy rule that applies the
    // clearing, so the offered count is the real one. Above 12 the
    // room is too full to clear; the old reduce-to-8 fix is still
    // the answer there. v2.28: the count is GRID tables (round +
    // square + oval) — the field keeps its name (nothing consumes
    // it yet) but carries the grid count.
    if (build.gridTables >= 9 && build.gridTables <= 12 && !spec.danceFloorClearing) {
      const cost = middleCellsToClear(build, build.cells).length;
      danceFloorFix = { action: "reserve-centre-clearing", roundTables: build.gridTables - cost };
    } else if (build.gridTables > 8) {
      danceFloorFix = { action: "reduce-round-to-8", roundTables: 8 };
    }
  }
  return { danceFloor, danceFloorFix };
}

export function generateLayout(spec: HallSpec): GeneratedLayout {
  const problems = validateHallSpec(spec);
  if (problems.length > 0) throw new Error(problems[0]);
  const build = startLayoutBuild(spec);
  placeHeadTable(build);
  applyDanceFloorClearing(build);
  placeGridTables(build);
  placeLongTables(build);
  const { danceFloor, danceFloorFix } = resolveDanceFloor(build);
  // The generator proves its own map: a failing layout is a generator
  // bug, caught here — never a map the host sees. The gate runs
  // against the GENERATED feature list (stage / entrance positions,
  // screen, auction area included): exactly the list createCustomVenue
  // validates when the venue is created with it, so a hall that
  // passes here cannot fail at creation (v2.6 live bug: the banquet
  // hall passed its tests and failed live on a different gate).
  const features = specFeatures(spec, danceFloor);
  const failures = validateCustomLayout(build.tables, features);
  if (failures.length > 0) {
    throw new Error(
      `This hall does not fit — ${failures[0]}`,
    );
  }
  return { tables: build.tables, danceFloor, features, notes: build.notes, danceFloorFix };
}
