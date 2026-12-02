/**
 * Custom venue — from a HallSpec to a twin map (v2.3).
 *
 * The generator is deterministic (the same spec always draws the same
 * hall) and lives with the geometry: it reuses the constants and the
 * `checkLayout` gate from ./layout.ts, and it REFUSES to return a
 * failing layout instead of drawing a broken map. A failure surfaces
 * as a clear error the form shows — never a broken map in the DB.
 *
 * Placement (round halls only — the only shape v2.3 generates):
 * - Columns by count: ≤8 → 2 (x 24/76), 9–12 → 3 (x 20/50/80),
 *   13–16 → 4 (x 12.5/37.5/62.5/87.5). One round table is centred.
 * - Rows fill front to back (nearest the stage first). The row pitch
 *   is COMPUTED from the round-table footprint at the narrowest
 *   rendered width (256px) + a 2% gap, so rows never touch on any
 *   phone. Rows start at y≈20 (clear of the stage, which ends at y 9)
 *   and must end by y≈90 (clear of the entrance at y 94.5): at most
 *   4 rows fit, so a hall holds at most 4 rows × columns tables.
 * - Long tables (0/1/2) stand vertically at the far sides, exactly
 *   the DEMO_LAYOUT positions (x 6.5/93.5, y 61). They need the sides
 *   free: with 3 columns the side column's footprint already overlaps
 *   the long table (proved by checkLayout, not assumed), so long
 *   tables only coexist with ≤8 round tables (2 columns). Asking for
 *   both is refused with a plain reason, not silently redrawn.
 * - VIP: the first vipTables round tables in reading order (front
 *   row, left to right). Labels T-01… in reading order, then long
 *   tables continue the numbering — the same scheme as DEMO_LAYOUT.
 * - Dance floor: shown only when no table sits on it (2-column
 *   halls). With 3–4 columns the middle column covers the dance
 *   floor, so there is none — the review screen says so in one line
 *   instead of drawing one under a table. SeatMap hides it on the
 *   same rule, so the drawn map and the gate can never disagree.
 */
import {
  checkLayout,
  DANCE_FLOOR_FEATURE,
  ENTRANCE_FEATURE,
  ROUND_TABLE_H_PCT,
  SEAT_ORBIT,
  STAGE_FEATURE,
  seatDotPx,
  HALL_ASPECT,
  type HallFeature,
  type TableSpec,
} from "./layout";
import { hallSpecSeatTotal, type HallSpec } from "./parse-venue";

export const MAX_ROUND_TABLES = 16;
export const MAX_CUSTOM_SEATS = 300;
export const CUSTOM_LAYOUT_WIDTHS = [560, 358, 326, 256];

export interface GeneratedLayout {
  tables: TableSpec[];
  /** False when the middle column covers the dance floor. */
  danceFloor: boolean;
  /** Plain-language notes for the review screen (e.g. why there is
   * no dance floor). Empty when nothing needs saying. */
  notes: string[];
}

const COLUMN_X: Record<number, number[]> = {
  2: [24, 76],
  3: [20, 50, 80],
  4: [12.5, 37.5, 62.5, 87.5],
};

/** Row pitch in % of map height: the round-table footprint height at
 * the narrowest rendered width (256px, where fixed-px seat dots loom
 * largest) + a 2% gap. Rows at this pitch never touch at any width. */
export function roundRowPitchPct(): number {
  const mapWidthPx = 256;
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  const dotRy = (seatDotPx(mapWidthPx) / 2 / mapHeightPx) * 100;
  const halfH = (SEAT_ORBIT / 2) * ROUND_TABLE_H_PCT + dotRy;
  return 2 * halfH + 2;
}

export const FIRST_ROW_Y = 20;

/** Row centre y-values for `count` rows, front to back. */
export function rowYs(count: number): number[] {
  const pitch = roundRowPitchPct();
  return Array.from({ length: count }, (_, i) => FIRST_ROW_Y + i * pitch);
}

function columnsFor(roundTables: number): number {
  if (roundTables <= 1) return 1;
  if (roundTables <= 8) return 2;
  if (roundTables <= 12) return 3;
  return 4;
}

function layoutFeatures(danceFloor: boolean): HallFeature[] {
  const features = [STAGE_FEATURE, ENTRANCE_FEATURE];
  if (danceFloor) features.push(DANCE_FLOOR_FEATURE);
  return features;
}

/**
 * Validate a spec before drawing it. Returns human-readable reasons
 * (empty = the spec is drawable). The form shows these; the server
 * refuses the spec with the same reasons (400).
 */
export function validateHallSpec(spec: HallSpec): string[] {
  const problems: string[] = [];
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.roundTables) || !Number.isInteger(spec.roundTables) || spec.roundTables < 0 || spec.roundTables > MAX_ROUND_TABLES) {
    problems.push(`Round tables must be between 0 and ${MAX_ROUND_TABLES}.`);
  }
  if (!n(spec.seatsPerRound) || !Number.isInteger(spec.seatsPerRound) || spec.seatsPerRound < 6 || spec.seatsPerRound > 12) {
    problems.push("Round tables hold 6 to 12 seats.");
  }
  if (!n(spec.longTables) || !Number.isInteger(spec.longTables) || spec.longTables < 0 || spec.longTables > 2) {
    problems.push("Long tables must be 0, 1 or 2.");
  }
  if (!n(spec.seatsPerLong) || !Number.isInteger(spec.seatsPerLong) || spec.seatsPerLong < 10 || spec.seatsPerLong > 20) {
    problems.push("Long tables hold 10 to 20 seats.");
  }
  if (!n(spec.vipTables) || !Number.isInteger(spec.vipTables) || spec.vipTables < 0 || spec.vipTables > 4) {
    problems.push("VIP tables must be between 0 and 4.");
  }
  if (typeof spec.danceFloor !== "boolean") {
    problems.push("Dance floor must be on or off.");
  }
  if (problems.length > 0) return problems;
  if (spec.roundTables === 0 && spec.longTables === 0) {
    problems.push("A hall needs at least one table.");
  }
  if (spec.vipTables > spec.roundTables) {
    problems.push("There are more VIP tables than round tables.");
  }
  if (hallSpecSeatTotal(spec) > MAX_CUSTOM_SEATS) {
    problems.push(
      `This version draws up to ${MAX_CUSTOM_SEATS} seats — this hall would have ${hallSpecSeatTotal(spec)}.`,
    );
  }
  if (spec.longTables > 0 && spec.roundTables > 8) {
    problems.push(
      "Long tables need the sides free — with more than 8 round tables there is no room for them. Use 8 round tables or fewer, or drop the long tables.",
    );
  }
  if (spec.roundTables > 0) {
    const cols = columnsFor(spec.roundTables);
    const rows = Math.ceil(spec.roundTables / cols);
    if (rows > 4) {
      problems.push("This hall does not fit — too many round tables for the room.");
    }
  }
  return problems;
}

/**
 * Validate a finished table list the way the server does before it
 * touches the database: shape rules + checkLayout at every rendered
 * width, with the dance-floor feature only when the layout shows one.
 * Returns human-readable reasons (empty = the map is clean).
 */
export function validateCustomLayout(tables: TableSpec[]): string[] {
  const problems: string[] = [];
  if (!Array.isArray(tables) || tables.length === 0) {
    return ["A hall needs at least one table."];
  }
  const labels = new Set<string>();
  let seats = 0;
  for (const t of tables) {
    if (typeof t.label !== "string" || !t.label.trim()) {
      problems.push("Every table needs a label.");
      continue;
    }
    if (labels.has(t.label)) problems.push(`Two tables are called ${t.label}.`);
    labels.add(t.label);
    if (t.kind !== "round" && t.kind !== "long") {
      problems.push(`Table ${t.label} has an unknown shape.`);
      continue;
    }
    if (!Number.isFinite(t.x) || t.x < 0 || t.x > 100 || !Number.isFinite(t.y) || t.y < 0 || t.y > 100) {
      problems.push(`Table ${t.label} sits outside the hall.`);
    }
    if (!Number.isInteger(t.seats) || t.seats < 1 || t.seats > 20) {
      problems.push(`Table ${t.label} must hold 1 to 20 seats.`);
    }
    if (t.kind === "long" && t.seats % 2 !== 0) {
      problems.push(`Long table ${t.label} needs an even seat count — seats run down both sides.`);
    }
    seats += t.seats;
  }
  if (seats > MAX_CUSTOM_SEATS) {
    problems.push(`This version draws up to ${MAX_CUSTOM_SEATS} seats — this hall would have ${seats}.`);
  }
  if (problems.length > 0) return problems;
  // Dance floor: shown only when no table sits on it. The generator
  // and SeatMap use the same rule, so the gate checks exactly what
  // the guest will see.
  const danceFloor = !tables.some((t) =>
    tableOverlapsDanceFloor(t),
  );
  for (const w of CUSTOM_LAYOUT_WIDTHS) {
    const failures = checkLayout(tables, w, layoutFeatures(danceFloor));
    for (const f of failures) problems.push(`${f} (at ${w}px)`);
  }
  return problems;
}

/** Does one table's footprint cover any part of the dance floor? */
export function tableOverlapsDanceFloor(t: { kind: string; x: number; y: number }): boolean {
  // Footprint half-extents at the narrowest width (worst case): the
  // same numbers checkLayout uses, via the table geometry.
  const mapWidthPx = 256;
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  const dotR = (seatDotPx(mapWidthPx) / 2 / mapWidthPx) * 100;
  const dotRy = (seatDotPx(mapWidthPx) / 2 / mapHeightPx) * 100;
  let x0: number, x1: number, y0: number, y1: number;
  if (t.kind === "long") {
    x0 = t.x - (6.5 / 2 + 0.1 * 6.5 + dotR);
    x1 = t.x + (6.5 / 2 + 0.1 * 6.5 + dotR);
    y0 = t.y - (42 / 2 + dotRy);
    y1 = t.y + (42 / 2 + dotRy);
  } else {
    const ex = (SEAT_ORBIT / 2) * 15 + dotR;
    const ey = (SEAT_ORBIT / 2) * ROUND_TABLE_H_PCT + dotRy;
    x0 = t.x - ex;
    x1 = t.x + ex;
    y0 = t.y - ey;
    y1 = t.y + ey;
  }
  const f = DANCE_FLOOR_FEATURE;
  return Math.min(x1, f.x1) - Math.max(x0, f.x0) > 0 && Math.min(y1, f.y1) - Math.max(y0, f.y0) > 0;
}

export function generateLayout(spec: HallSpec): GeneratedLayout {
  const problems = validateHallSpec(spec);
  if (problems.length > 0) throw new Error(problems[0]);
  // An odd long-table seat count is rounded DOWN to the even value
  // (seats run down both sides); the form shows the even value.
  const seatsPerLong = spec.seatsPerLong % 2 === 0 ? spec.seatsPerLong : spec.seatsPerLong - 1;
  const tables: TableSpec[] = [];
  const notes: string[] = [];
  let n = 0;
  const cols = columnsFor(spec.roundTables);
  const xs = spec.roundTables === 1 ? [50] : COLUMN_X[cols];
  const rows = spec.roundTables === 0 ? 0 : Math.ceil(spec.roundTables / cols);
  const ys = rowYs(rows);
  for (let i = 0; i < spec.roundTables; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    n++;
    tables.push({
      label: `T-${String(n).padStart(2, "0")}`,
      kind: "round",
      x: xs[c],
      y: ys[r],
      vip: i < spec.vipTables,
      seats: spec.seatsPerRound,
    });
  }
  for (let i = 0; i < spec.longTables; i++) {
    n++;
    tables.push({
      label: `T-${String(n).padStart(2, "0")}`,
      kind: "long",
      x: i === 0 ? 6.5 : 93.5,
      y: 61,
      vip: false,
      seats: seatsPerLong,
    });
  }
  // The dance floor survives only when the spec asked for it AND no
  // table sits on it (2-column halls). With 3–4 columns the middle
  // column covers it — say so once, on the review screen.
  const danceFloor =
    spec.danceFloor && !tables.some((t) => tableOverlapsDanceFloor(t));
  if (spec.danceFloor && !danceFloor) {
    notes.push("No dance floor fits with this many tables.");
  }
  // The generator proves its own map: a failing layout is a generator
  // bug, caught here — never a map the host sees.
  const failures = validateCustomLayout(tables);
  if (failures.length > 0) {
    throw new Error(
      `This hall does not fit — ${failures[0]}`,
    );
  }
  return { tables, danceFloor, notes };
}

/** A generated (or edited) layout as preview tables with all seats
 * FREE — what the picker and the review screen draw. */
export function layoutTablesToPreview(layout: TableSpec[]): import("./types").TableWithSeats[] {
  return layout.map((spec) => ({
    id: `preview-${spec.label}`,
    eventId: "",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `preview-${spec.label}-${i + 1}`,
      tableId: `preview-${spec.label}`,
      eventId: "",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })),
  }));
}

/** Derive a HallSpec back from a table list (the Settings editor's
 * "Reset" needs a spec to re-generate from). Round-table seats come
 * from the first round table; VIP is the count of VIP round tables. */
export function tablesToSpec(tables: TableSpec[]): import("./parse-venue").HallSpec {
  const rounds = tables.filter((t) => t.kind === "round");
  const longs = tables.filter((t) => t.kind === "long");
  return {
    roundTables: rounds.length,
    seatsPerRound: rounds[0]?.seats ?? 10,
    longTables: longs.length,
    seatsPerLong: longs[0]?.seats ?? 20,
    vipTables: rounds.filter((t) => t.vip).length,
    danceFloor: !tables.some((t) => tableOverlapsDanceFloor(t)),
  };
}

/**
 * Find the next free grid slot for "Add a table" (front row first,
 * then the next row). Returns null when no slot fits — the button
 * says so instead of adding a broken table.
 */
export function nextFreeSlot(tables: TableSpec[]): { x: number; y: number } | null {
  const rounds = tables.filter((t) => t.kind === "round").length;
  const longs = tables.filter((t) => t.kind === "long").length;
  const next = rounds + 1;
  if (next > MAX_ROUND_TABLES) return null;
  // Adding a round table to a hall with long tables keeps the 2-column
  // rule: beyond 8 round tables the sides are not free.
  if (longs > 0 && next > 8) return null;
  const cols = columnsFor(next);
  const xs = next === 1 ? [50] : COLUMN_X[cols];
  const rows = Math.ceil(next / cols);
  if (rows > 4) return null;
  const ys = rowYs(rows);
  const taken = new Set(tables.map((t) => `${t.x},${t.y}`));
  // Re-lay the whole round grid for the new count and take the slot
  // the new table would occupy — but only if the re-laid grid keeps
  // every existing table where it is. In practice the grid is stable
  // while the column count does not change; when it changes (8→9
  // tables: 2→3 columns) the existing tables move, so there is no
  // free slot to add into — return null and let the host use the
  // structured form instead.
  const prevCols = columnsFor(rounds);
  if (rounds > 0 && prevCols !== cols) return null;
  const r = Math.floor((next - 1) / cols);
  const c = (next - 1) % cols;
  const slot = { x: xs[c], y: ys[r] };
  if (taken.has(`${slot.x},${slot.y}`)) return null;
  return slot;
}
