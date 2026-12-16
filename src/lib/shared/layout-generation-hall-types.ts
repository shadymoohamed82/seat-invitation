/**
 * Layout generation — the four hall types (gala/cabaret/garden/banquet)
 * and their generators, through the same checkLayout gate.
 * Split verbatim from layout-generation.ts; public API on the barrel.
 */
import type { HallFeature, TableSpec } from "@/lib/types";
import { ENTRANCE_FEATURE } from "@/lib/shared/hall-geometry";
import { longTableHeightPct } from "@/lib/shared/layout-check";
import { validateCustomLayout } from "./layout-generation-validation";

/* ==================================================================
 * v2.6 (P0-5) — the four hall types (v2.23: theatre retired).
 *
 * Each type is a shape + a feature set + a segment story, drawn by a
 * generator through the SAME checkLayout gate as every other map — a
 * failing layout never ships. Feature geometry (stage, screen,
 * auction area, head table, paths, trees) is first-class data on the
 * venue row, not a label: the 3D view and the map render from it.
 * Every generator is proved by tests/hall-types.test.ts at all four
 * rendered widths (560/358/326/256px).
 * ================================================================== */

export type HallType = "gala" | "cabaret" | "garden" | "banquet";

/** The hall types a host can pick (v2.23). Any other stored
 * hall_type (a retired type on an old venue row) is never offered. */
export const OFFERED_HALL_TYPES: HallType[] = ["gala", "garden", "banquet"];

export interface HallTypeLayout {
  tables: TableSpec[];
  features: HallFeature[];
  danceFloor: boolean;
  notes: string[];
}

/**
 * Straight rows (P1-1 rows generator). Rows are labelled A, B, C…
 * from the stage; the first `vipRows` are VIP (speakers / front
 * rows) and the LAST row is the accessible row near the entrance.
 * Straight rows have no arc sag, so 15 rows × 20 seats = 300 fits
 * between the stage (y 9) and the entrance (y 94.5) at a 5.6% pitch
 * — proved by checkLayout, not assumed.
 *
 * v2.7 — curved rows (`{ curved: true }`): a row arc (sag 2.5%,
 * the same arc the retired Summit Hall's rows used) reads as a
 * theatre, not a classroom — but the arc costs vertical room. The
 * probe (2026-12-03) proved it: curved rows at the straight 5.6%
 * pitch PASS at 560px and FAIL at phone widths (adjacent rows
 * overlap 0.2–0.6% at 256–358px, where the fixed-px seat dots loom
 * largest). So curved rows run at a 6.6% pitch and cap at 12 rows
 * (240 seats): 13–15 curved rows are refused with a clear reason
 * ("curved rows fit 12 rows — use straight rows for 300 seats").
 * The gate below proves whichever shape is asked for at all four
 * widths; a curved layout that fails the gate is never returned.
 *
 * v2.23: the Theatre hall type that wrapped this generator was
 * retired from the options. The generator stays as the generic row
 * engine — existing row halls render from their stored tables, and
 * no new theatre event is offered.
 */
export function generateRowsLayout(
  rows = 15,
  seatsPerRow = 20,
  vipRows = 2,
  opts?: { curved?: boolean },
): TableSpec[] {
  const curved = opts?.curved ?? false;
  const maxRows = curved ? 12 : 15;
  // NOTE (v2.23): these two messages still say "theatre" — they are
  // allowlisted VERBATIM in src/lib/api.ts (KNOWN_PLAIN_ERRORS), so
  // rewording them here without updating that list would turn a 400
  // into a 500. The reword + allowlist sync belong in one change by
  // the api.ts owner; the strings are user-facing but generic.
  if (!Number.isInteger(rows) || rows < 1 || rows > maxRows) {
    throw new Error(
      curved
        ? `Curved rows fit up to ${maxRows} rows (240 seats) — use straight rows for 300 seats.`
        : "A theatre holds 1 to 15 rows.",
    );
  }
  if (!Number.isInteger(seatsPerRow) || seatsPerRow < 4 || seatsPerRow > 20) {
    throw new Error("A theatre row holds 4 to 20 seats.");
  }
  if (!Number.isInteger(vipRows) || vipRows < 0 || vipRows > rows) {
    throw new Error("VIP rows must be between 0 and the number of rows.");
  }
  const labels = "ABCDEFGHIJKLMNO".split("");
  const y0 = 13;
  const pitch = curved ? 6.6 : 5.6;
  const tables: TableSpec[] = labels.slice(0, rows).map((label, i) => ({
    label,
    kind: "row" as const,
    x: 50,
    y: y0 + i * pitch,
    vip: i < vipRows,
    seats: seatsPerRow,
    straight: !curved,
    ...(i === rows - 1 ? { accessible: true } : {}),
  }));
  const features: HallFeature[] = [
    { label: "STAGE", x0: 20, x1: 80, y0: 2, y1: 7 },
    { label: "SCREEN", x0: 35, x1: 65, y0: 2, y1: 5 },
    ENTRANCE_FEATURE,
  ];
  const failures = validateCustomLayout(tables, features);
  if (failures.length > 0) {
    throw new Error(`This hall does not fit — ${failures[0]}`);
  }
  return tables;
}

function roundTable(label: string, x: number, y: number, seats: number, opts?: { vip?: boolean; accessible?: boolean; displayName?: string }): TableSpec {
  return {
    label,
    kind: "round",
    x,
    y,
    vip: opts?.vip ?? false,
    seats,
    ...(opts?.accessible ? { accessible: true } : {}),
    ...(opts?.displayName ? { displayName: opts.displayName } : {}),
  };
}

/**
 * One hall-type spec per preset (row 3 (f)): the four near-identical
 * generate*Layout builders are now ONE table-driven generator
 * (generateHallTypeLayout below) over these data rows. A preset is
 * a shape + a feature set + a segment story — the data says where
 * the tables go, the builder draws them through the SAME
 * checkLayout gate as every other map.
 */
interface HallTypeSpec {
  /** How the tables are laid out. */
  build: "grid" | "positions" | "banquet";
  /** Grid: column x positions and row y positions. */
  gridXs?: number[];
  gridYs?: number[];
  /** Positions: explicit [x, y] per table. */
  positions?: Array<[number, number]>;
  /** Default seats per table (grid/positions). */
  seats: number;
  /** First N tables are VIP. */
  vipFirst: number;
  /** Gala: sponsor names for the first tables, in order. */
  sponsorNames?: string[];
  /** Grid: the row index whose tables are accessible. */
  accessibleRow?: number;
  /** Positions: the y whose tables are accessible. */
  accessibleY?: number;
  /** The feature list the twin draws. */
  features: HallFeature[];
  notes: string[];
  /** "features" = gate against the preset's own feature list;
   * "default" = gate against the default features (the banquet has
   * no stage of its own, but the creation path re-validates the
   * stored layout against the default features — the generator must
   * prove what creation proves, or the hall passes its tests and
   * fails live). */
  gate: "features" | "default";
  /** Banquet only: head-table seats and the long-table row ys. */
  banquetHeadSeats?: number;
  banquetLongYs?: number[];
}

const HALL_TYPE_SPECS: Record<HallType, HallTypeSpec> = {
  gala: {
    build: "grid",
    gridXs: [20, 50, 80],
    gridYs: [24, 42, 60, 78],
    seats: 10,
    vipFirst: 2,
    sponsorNames: ["Sponsor Table 1", "Sponsor Table 2"],
    accessibleRow: 3,
    features: [
      { label: "STAGE", x0: 15, x1: 85, y0: 2, y1: 9 },
      { label: "AUCTION", x0: 86, x1: 98, y0: 2, y1: 10 },
      ENTRANCE_FEATURE,
    ],
    notes: ["Sponsor tables sit at the front, nearest the stage.", "The auction area is marked at the front right."],
    gate: "features",
  },
  cabaret: {
    build: "positions",
    positions: [
      [25, 28], [50, 28], [75, 28],
      [15, 48], [38, 48], [62, 48], [85, 48],
      [25, 68], [50, 68], [75, 68],
    ],
    seats: 10,
    vipFirst: 2,
    accessibleY: 68,
    features: [
      { label: "STAGE", x0: 15, x1: 85, y0: 6, y1: 10 },
      { label: "SCREEN", x0: 30, x1: 70, y0: 2, y1: 6 },
      { label: "PERFORMANCE FLOOR", x0: 40, x1: 60, y0: 11, y1: 17 },
      ENTRANCE_FEATURE,
    ],
    notes: ["Every table faces the stage — no table has its back to the show.", "The floor in front of the stage is a performance space, not a dance floor."],
    gate: "features",
  },
  garden: {
    build: "positions",
    positions: [
      [24, 26], [50, 22], [76, 26],
      [18, 52], [50, 58], [82, 52],
      [32, 82], [68, 82],
    ],
    seats: 10,
    vipFirst: 0,
    accessibleY: 82,
    features: [
      { label: "COVERED AREA", x0: 35, x1: 65, y0: 2, y1: 9 },
      { label: "TREES", x0: 2, x1: 10, y0: 14, y1: 26 },
      { label: "TREES", x0: 90, x1: 98, y0: 14, y1: 26 },
      { label: "PATH", x0: 44, x1: 56, y0: 70, y1: 94 },
      ENTRANCE_FEATURE,
    ],
    notes: ["Tables sit in loose clusters with paths between them — no walls.", "Trees are soft markers, not walls."],
    gate: "features",
  },
  banquet: {
    build: "banquet",
    seats: 16,
    vipFirst: 0,
    banquetHeadSeats: 12,
    banquetLongYs: [32, 49, 66, 83],
    features: [ENTRANCE_FEATURE],
    notes: ["Long tables only — the head table sits at the front, facing the room."],
    gate: "default",
  },
};

/**
 * The one table-driven hall-type generator: the spec row says where
 * the tables go, this draws them and proves them through the gate.
 * The four generate*Layout functions below are thin named entry
 * points over it (their signatures are the public API the tests and
 * the picker use); the logic lives here, once.
 */
export function generateHallTypeLayout(
  type: HallType,
  opts?: { roundTables?: number; seatsPerRound?: number; longTables?: number; seatsPerLong?: number },
): HallTypeLayout {
  const spec = HALL_TYPE_SPECS[type];
  if (!spec) throw new Error(`Unknown hall type: ${type}`);
  let tables: TableSpec[];
  if (spec.build === "banquet") {
    tables = buildBanquetTables(spec, opts?.longTables ?? 4, opts?.seatsPerLong ?? 16);
  } else if (spec.build === "grid") {
    tables = buildGalaTables(spec, opts?.roundTables ?? 12, opts?.seatsPerRound ?? 10);
  } else {
    tables = buildPositionedTables(spec);
  }
  const failures = validateCustomLayout(tables, spec.gate === "default" ? undefined : spec.features);
  if (failures.length > 0) throw new Error(`This hall does not fit — ${failures[0]}`);
  // Fresh copies: the spec rows are shared data, and a caller that
  // mutates a returned layout must never mutate the preset itself.
  return {
    tables,
    features: spec.features.map((f) => ({ ...f })),
    danceFloor: false,
    notes: [...spec.notes],
  };
}

/** Gala — round tables + wide stage + auction area + named sponsor tables at the front. */
function buildGalaTables(spec: HallTypeSpec, roundTables: number, seatsPerRound: number): TableSpec[] {
  const xs = spec.gridXs!;
  const ys = spec.gridYs!;
  const tables: TableSpec[] = [];
  for (let i = 0; i < roundTables; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    tables.push(
      roundTable(`T-${String(i + 1).padStart(2, "0")}`, xs[c], ys[r], seatsPerRound, {
        vip: i < (spec.vipFirst ?? 0),
        displayName: spec.sponsorNames?.[i],
        accessible: spec.accessibleRow !== undefined && r === spec.accessibleRow,
      }),
    );
  }
  return tables;
}

/** Cabaret / garden — round tables at fixed positions, facing the stage. */
function buildPositionedTables(spec: HallTypeSpec): TableSpec[] {
  return (spec.positions ?? []).map(([x, y], i) =>
    roundTable(`T-${String(i + 1).padStart(2, "0")}`, x, y, spec.seats, {
      vip: i < (spec.vipFirst ?? 0),
      accessible: spec.accessibleY !== undefined && y === spec.accessibleY,
    }),
  );
}

/** Banquet / Long-table — long tables only + one long head table at the front. */
function buildBanquetTables(spec: HallTypeSpec, longTables: number, seatsPerLong: number): TableSpec[] {
  if (!Number.isInteger(longTables) || longTables < 1 || longTables > 4) {
    throw new Error("A banquet holds 1 to 4 long tables.");
  }
  if (!Number.isInteger(seatsPerLong) || seatsPerLong < 8 || seatsPerLong > 20 || seatsPerLong % 2 !== 0) {
    throw new Error("Long tables hold 8 to 20 seats, an even number.");
  }
  const headSeats = spec.banquetHeadSeats ?? 12;
  const tables: TableSpec[] = [
    {
      label: "T-01",
      kind: "long",
      x: 50,
      y: 17,
      vip: true,
      seats: headSeats,
      hPct: longTableHeightPct(headSeats),
      orient: "h",
      displayName: "Head Table",
    },
  ];
  const ys = spec.banquetLongYs ?? [];
  for (let i = 0; i < longTables; i++) {
    tables.push({
      label: `T-${String(i + 2).padStart(2, "0")}`,
      kind: "long",
      x: 50,
      y: ys[i],
      vip: false,
      seats: seatsPerLong,
      hPct: longTableHeightPct(seatsPerLong),
      orient: "h",
      ...(i === longTables - 1 ? { accessible: true } : {}),
    });
  }
  return tables;
}

export function generateGalaLayout(roundTables = 12, seatsPerRound = 10): HallTypeLayout {
  return generateHallTypeLayout("gala", { roundTables, seatsPerRound });
}

export function generateCabaretLayout(): HallTypeLayout {
  return generateHallTypeLayout("cabaret");
}

export function generateGardenLayout(): HallTypeLayout {
  return generateHallTypeLayout("garden");
}

export function generateBanquetLayout(longTables = 4, seatsPerLong = 16): HallTypeLayout {
  return generateHallTypeLayout("banquet", { longTables, seatsPerLong });
}

export const HALL_TYPE_GENERATORS: Record<HallType, () => HallTypeLayout> = {
  gala: () => generateGalaLayout(),
  cabaret: () => generateCabaretLayout(),
  garden: () => generateGardenLayout(),
  banquet: () => generateBanquetLayout(),
};

/**
 * Segment-correct defaults a hall type pre-fills at creation (P0-5).
 * Gala → private links, VIP-heavy (the picker already makes its front
 * tables VIP). Banquet → private links and host-assigned seating by
 * default (the wedding rule: self-pick is a risk at a banquet, a
 * relief at a company dinner).
 */
export const HALL_TYPE_DEFAULTS: Record<
  HallType,
  { linkMode: "private" | "general"; generalOpen: boolean; hostAssigned: boolean }
> = {
  gala: { linkMode: "private", generalOpen: false, hostAssigned: false },
  cabaret: { linkMode: "private", generalOpen: false, hostAssigned: false },
  garden: { linkMode: "private", generalOpen: false, hostAssigned: false },
  banquet: { linkMode: "private", generalOpen: false, hostAssigned: true },
};

export function hallTypeLayout(type: HallType): HallTypeLayout {
  const gen = HALL_TYPE_GENERATORS[type];
  if (!gen) throw new Error(`Unknown hall type: ${type}`);
  return gen();
}
