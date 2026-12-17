/**
 * Layout generation — validation: validateHallSpec (spec before drawing)
 * and validateCustomLayout (finished table list vs the checkLayout gate).
 * Split verbatim from layout-generation.ts; public API on the barrel.
 * Every message string is verbatim (allowlisted upstream).
 */
import type { HallSpec } from "./venue-parsing";
import type { HallFeature, TableSpec } from "@/lib/types";
import { hallSpecSeatTotal } from "./venue-parsing";
import { ROW_SEAT_LIMITS, TABLE_SEAT_LIMITS } from "@/lib/shared/hall-geometry";
import { checkLayout } from "@/lib/shared/layout-check";
import { layoutFeatures } from "./layout-generation-features";
import { COMPACT_TIERS, CUSTOM_LAYOUT_WIDTHS, MAX_CUSTOM_SEATS, MAX_LONG_TABLES, MAX_OVAL_TABLES, MAX_ROUND_TABLES, MAX_SQUARE_TABLES, columnsFor, gridTableScale, longGridFits, longStackFits, longTablePlacement, roundHalfHeightPct, rowYs, tableOverlapsDanceFloor } from "./layout-generation-geometry";

/**
 * Validate a spec before drawing it. Returns human-readable reasons
 * (empty = the spec is drawable). The form shows these; the server
 * refuses the spec with the same reasons (400).
 */
/** Round-table counts: count, seats per table, mixed groups, head-table cap. */
function validateRoundCounts(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.roundTables) || !Number.isInteger(spec.roundTables) || spec.roundTables < 0 || spec.roundTables > MAX_ROUND_TABLES) {
    problems.push(`Round tables must be between 0 and ${MAX_ROUND_TABLES}.`);
  }
  // v2.6 (live fix): a head table takes the front of the room — stage
  // + head table + round rows + entrance only fit 20 round tables.
  // Refused here with a reason, not by a bare "does not fit" at the
  // gate: the host described a hall, they deserve to know the limit.
  if (spec.headTable && n(spec.roundTables) && spec.roundTables > 20) {
    problems.push(
      "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
    );
  }
  if (!n(spec.seatsPerRound) || !Number.isInteger(spec.seatsPerRound) || spec.seatsPerRound < 6 || spec.seatsPerRound > 12) {
    problems.push("Round tables hold 6 to 12 seats.");
  }
  // v2.6 (P1-1): mixed table groups — each group is a count of
  // tables at one size. The group totals must agree with the scalar
  // summary, and every group size must be drawable (6–12 seats).
  if (spec.tableGroups) {
    if (!Array.isArray(spec.tableGroups) || spec.tableGroups.length === 0) {
      problems.push("Table groups must list at least one group.");
    } else {
      for (const g of spec.tableGroups) {
        if (!Number.isInteger(g.count) || g.count < 1 || g.count > MAX_ROUND_TABLES) {
          problems.push("Each table group must hold 1 to 30 tables.");
        }
        if (!Number.isInteger(g.seats) || g.seats < 6 || g.seats > 12) {
          problems.push("Round tables hold 6 to 12 seats.");
        }
      }
      const total = spec.tableGroups.reduce((n, g) => n + g.count, 0);
      if (total > MAX_ROUND_TABLES) {
        problems.push(`Round tables must be between 0 and ${MAX_ROUND_TABLES}.`);
      }
    }
  }
  // v2.6 (P1-1): a head table is a long table at the front — 8 to
  // 20 seats, even (seats run down both sides). v2.28: the floor is
  // 8, not 6 — the editor never lets a long table below 8, and a
  // generated layout must pass the same validation as the editor.
  // (Why 8 and not 10: see TABLE_SEAT_LIMITS in layout.ts — four
  // rows of 10-seat long tables do not fit the plan at any width.)
  if (spec.headTable) {
    const hs = spec.headTableSeats ?? 12;
    if (!Number.isInteger(hs) || hs < 8 || hs > 20) {
      problems.push("A head table holds 8 to 20 seats.");
    }
  }
}

/** Long tables: count and seats per table. */
function validateLongCounts(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.longTables) || !Number.isInteger(spec.longTables) || spec.longTables < 0 || spec.longTables > MAX_LONG_TABLES) {
    problems.push(`Long tables must be 0 to ${MAX_LONG_TABLES}.`);
  }
  // v2.28: long tables hold 8 to 20 seats — the editor's minimum,
  // which used to be 6 here. A spec that asks for 6-seat long tables
  // is refused with this reason instead of drawing a hall the editor
  // would not let the host keep.
  if (!n(spec.seatsPerLong) || !Number.isInteger(spec.seatsPerLong) || spec.seatsPerLong < 8 || spec.seatsPerLong > 20) {
    problems.push("Long tables hold 8 to 20 seats.");
  }
}

/** Square and oval tables (v2.28): counts, seats, and the oval grid cap. */
function validateSquareOvalCounts(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  // v2.28: square and oval tables, the two new shapes. Squares hold
  // 4 to 8 seats (three on a side would put 12px dots 12.8px apart
  // on a phone map); ovals hold 6 to 12. An oval hall caps at 3
  // columns (15 grid tables), so the total is refused above that.
  const squareTables = spec.squareTables ?? 0;
  const seatsPerSquare = spec.seatsPerSquare ?? 8;
  const ovalTables = spec.ovalTables ?? 0;
  const seatsPerOval = spec.seatsPerOval ?? 10;
  if (!n(squareTables) || !Number.isInteger(squareTables) || squareTables < 0 || squareTables > MAX_SQUARE_TABLES) {
    problems.push(`Square tables must be between 0 and ${MAX_SQUARE_TABLES}.`);
  }
  if (!n(seatsPerSquare) || !Number.isInteger(seatsPerSquare) || seatsPerSquare < 4 || seatsPerSquare > 8) {
    problems.push("Square tables hold 4 to 8 seats.");
  }
  if (!n(ovalTables) || !Number.isInteger(ovalTables) || ovalTables < 0 || ovalTables > MAX_OVAL_TABLES) {
    problems.push(`Oval tables must be between 0 and ${MAX_OVAL_TABLES}.`);
  }
  if (!n(seatsPerOval) || !Number.isInteger(seatsPerOval) || seatsPerOval < 6 || seatsPerOval > 10) {
    problems.push("Oval tables hold 6 to 10 seats.");
  }
  const gridTables = spec.roundTables + squareTables + ovalTables;
  if (ovalTables > 0 && gridTables > 15) {
    problems.push("Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.");
  }
}

/** VIP tables, the dance-floor clearing, and the dance-floor flag. */
function validateVipAndFloor(spec: HallSpec, problems: string[]): void {
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!n(spec.vipTables) || !Number.isInteger(spec.vipTables) || spec.vipTables < 0 || spec.vipTables > 4) {
    problems.push("VIP tables must be between 0 and 4.");
  }
  // v2.7: a centre clearing only makes sense in a 3-column hall
  // (9–12 round tables) that asked for a dance floor — elsewhere
  // there is no middle column to clear, or no floor to clear for.
  if (spec.danceFloorClearing) {
    const gridTables = spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
    if (!spec.danceFloor) {
      problems.push("A dance-floor clearing needs a dance floor — turn the dance floor on first.");
    }
    if (n(gridTables) && (gridTables < 9 || gridTables > 12)) {
      problems.push("The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.");
    }
  }
  if (typeof spec.danceFloor !== "boolean") {
    problems.push("Dance floor must be on or off.");
  }
}

/** Cross-field totals: at least one table, VIP within the rounds, seat cap. */
function validateHallTotals(spec: HallSpec, problems: string[], gridTables: number): void {
  if (gridTables === 0 && spec.longTables === 0) {
    problems.push("A hall needs at least one table.");
  }
  if (spec.vipTables > spec.roundTables) {
    problems.push("There are more VIP tables than round tables.");
  }
  if (hallSpecSeatTotal(spec) > MAX_CUSTOM_SEATS) {
    problems.push(
      `This version draws up to ${MAX_CUSTOM_SEATS} seats — this hall would have ${hallSpecSeatTotal(spec)}. Use fewer tables or fewer seats per table.`,
    );
  }
}

/** Long-table placement fit: the geometric reason, naming the geometry. */
function validateLongPlacement(spec: HallSpec, problems: string[], gridTables: number): void {
  // Long tables: the reason is geometric, and the message says which
  // geometry. A vertical long table needs the far sides free (2
  // columns); beside 9–16 round tables only ONE long table fits, lying
  // along the bottom; beside 17+ round tables none fits at all.
  // v2.28 (grid): five to eight long tables with no round tables
  // draw as two columns with a centre aisle — but only when the rows
  // clear each other (four 10-seat rows do not fit; the reason says
  // the seat count that does).
  if (spec.longTables > 0) {
    const placement = longTablePlacement(gridTables, spec.longTables);
    if (placement === "grid" && !longGridFits(spec.longTables, spec.seatsPerLong)) {
      problems.push(
        "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.",
      );
    } else if (placement === "none" && gridTables > 16) {
      problems.push(
        "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.",
      );
    } else if (placement === "none") {
      problems.push(
        "Only one long table fits beside 9 to 16 round tables — it lies along the bottom of the hall. Use 8 round tables or fewer for more long tables, or keep just one.",
      );
    } else if (placement === "vertical") {
      // Stacked heights must fit one side: two 20-seat long tables on
      // one side are taller than the room.
      const left = Array.from(
        { length: Math.ceil(spec.longTables / 2) },
        () => spec.seatsPerLong,
      );
      const right = Array.from(
        { length: Math.floor(spec.longTables / 2) },
        () => spec.seatsPerLong,
      );
      if (!longStackFits(left) || !longStackFits(right)) {
        // The old message stays VERBATIM for two-per-side stacks: it
        // is allowlisted in src/lib/api.ts (KNOWN_PLAIN_ERRORS), and
        // rewording it without updating that list would turn a 400
        // into a 500. Three-or-more stacks get their own fixed
        // message, allowlisted the same way (see the v2.28 note in
        // the coordinator's report — api.ts needs both entries).
        const k = Math.max(left.length, right.length);
        problems.push(
          k <= 2
            ? "Those long tables are too tall to stack two on one side — use fewer seats per long table (18 or fewer fits two per side), or fewer long tables."
            : "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.",
        );
      }
    }
  }
}

/** Grid fit: the round rows must end clear of the entrance. */
function validateGridFit(spec: HallSpec, problems: string[], gridTables: number): void {
  if (gridTables > 0) {
    const ovalTables = spec.ovalTables ?? 0;
    const cols = columnsFor(gridTables, ovalTables > 0);
    const rows = Math.ceil(gridTables / cols);
    // v2.6 (live fix): with a head table the round tables shrink to
    // compact scale — stage + head table + full-size rows + entrance
    // do not fit in one hall, and the host's hall must not silently
    // lose its last row to the entrance.
    const scale = spec.headTable
      ? Math.min(gridTableScale(gridTables, ovalTables > 0), COMPACT_TIERS[0].scale)
      : gridTableScale(gridTables, ovalTables > 0);
    // v2.28: a hall with a horizontal long table along the bottom
    // draws its rows at the old 1% gap (see roundRowGapPct) — the
    // fit check must use the same geometry the generator draws, or
    // it would pass a hall the generator then refuses.
    const bottomLong =
      longTablePlacement(gridTables, spec.longTables) === "horizontal";
    const ys = rowYs(rows, scale, bottomLong);
    // v2.6: a head table at the front pushes the round rows down by
    // the head table's height plus a gap — the fit check must count it.
    const headOffset = spec.headTable ? 10 : 0;
    if (ys[ys.length - 1] + headOffset + roundHalfHeightPct(scale) > 94) {
      problems.push("This hall does not fit — too many round tables for the room.");
    }
  }
}

/**
 * Validate a spec before drawing it. Returns human-readable reasons
 * (empty = the spec is drawable). The form shows these; the server
 * refuses the spec with the same reasons (400).
 *
 * Shape (row 3 (f) split): one validator per concern, composed here
 * in the original order — the count checks first (any problem stops
 * the rest), then the cross-field totals, the long-table placement
 * and the grid fit. Every message string is verbatim: several are
 * allowlisted in src/lib/api.ts (KNOWN_PLAIN_ERRORS) and in the
 * i18n refusal tables, so rewording one without syncing those lists
 * would turn a 400 into a 500.
 */
export function validateHallSpec(spec: HallSpec): string[] {
  const problems: string[] = [];
  validateRoundCounts(spec, problems);
  validateLongCounts(spec, problems);
  validateSquareOvalCounts(spec, problems);
  validateVipAndFloor(spec, problems);
  if (problems.length > 0) return problems;
  const gridTables = spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
  validateHallTotals(spec, problems, gridTables);
  validateLongPlacement(spec, problems, gridTables);
  validateGridFit(spec, problems, gridTables);
  return problems;
}

/**
 * Validate a finished table list the way the server does before it
 * touches the database: shape rules + checkLayout at every rendered
 * width, with the dance-floor feature only when the layout shows one.
 * Returns human-readable reasons (empty = the map is clean).
 * v2.6: kind "row" is allowed (row tables from a retired shape or
 * a generated row hall), and a layout may carry
 * its own feature list (stage/screen/auction/paths) to check against
 * instead of the round-hall defaults.
 */
export function validateCustomLayout(
  tables: TableSpec[],
  features?: HallFeature[],
): string[] {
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
    if (
      t.kind !== "round" &&
      t.kind !== "long" &&
      t.kind !== "row" &&
      t.kind !== "square" &&
      t.kind !== "oval"
    ) {
      problems.push(`Table ${t.label} has an unknown shape.`);
      continue;
    }
    if (!Number.isFinite(t.x) || t.x < 0 || t.x > 100 || !Number.isFinite(t.y) || t.y < 0 || t.y > 100) {
      problems.push(`Table ${t.label} sits outside the hall.`);
    }
    // v2.28: the SAME seat limits the editor enforces — a generated
    // or vision layout that breaks them is refused here, never stored.
    // (The old rule was 1–20 for every kind, which is how a vision
    // suggestion of one long table with 4 chairs sailed through the
    // gate.) The message keeps the "Table X must hold A to B seats."
    // shape so the api.ts allowlist pattern still matches it — the
    // companion change there widens the pattern from "1 to 20" to
    // any range (see the coordinator's report).
    const limits =
      t.kind === "row"
        ? ROW_SEAT_LIMITS
        : TABLE_SEAT_LIMITS[t.kind as Exclude<typeof t.kind, "row">];
    if (!Number.isInteger(t.seats) || t.seats < limits.min || t.seats > limits.max) {
      problems.push(
        `Table ${t.label} must hold ${limits.min} to ${limits.max} seats.`,
      );
    }
    if (
      t.scale !== undefined &&
      (!Number.isFinite(t.scale) || t.scale < 0.5 || t.scale > 1)
    ) {
      problems.push(`Table ${t.label} sits outside the hall.`);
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
  const featureList =
    features ?? layoutFeatures(danceFloor);
  for (const w of CUSTOM_LAYOUT_WIDTHS) {
    const failures = checkLayout(tables, w, featureList);
    for (const f of failures) problems.push(`${f} (at ${w}px)`);
  }
  return problems;
}
