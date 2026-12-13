/**
 * Describe-hall assumption chips (ATLAS W2-09) — pure, client-safe.
 *
 * The parser already marks every field understood vs assumed, but the
 * review screen only listed six scalar fields read-only: stage,
 * entrance, screen, auction area, head table and mixed table groups
 * were drawn (or defaulted) silently. This leaf derives the FULL
 * chip list from (parsed, spec): every field that actually draws
 * something in the twin gets a chip saying whether the host said it
 * or we assumed it, plus the edit/remove patches the chip controls
 * apply through the existing changeSpec → drawHall gate, so the
 * twin updates on every tap and nothing is silently assumed.
 *
 * Absent features (screen/auction/head table off and never named)
 * draw nothing, so they get no chip — a chip for every false would
 * bury the assumptions that matter. Seats-per-kind chips appear
 * only when that kind has tables. Stage and entrance always draw,
 * so they always chip (assumed = front / centre defaults).
 */
import type {
  EntrancePosition,
  HallSpec,
  HallSpecField,
  ParsedVenueDescription,
  StagePosition,
} from "./venue-parsing";

export type AssumptionControl = "count" | "seats" | "toggle" | "position" | "groups";

export interface AssumptionChip {
  field: HallSpecField;
  kind: "understood" | "assumed";
  control: AssumptionControl;
  /** Current value: count/seats number, toggle boolean, position string,
   *  or "6×8 + 4×10" for mixed groups. */
  value: number | boolean | string;
  /** Options for seats/position controls. */
  options?: readonly (number | string)[];
  min?: number;
  max?: number;
  /** True when the feature can be taken out entirely (zero / off). */
  removable: boolean;
}

const SEAT_OPTIONS: Partial<Record<HallSpecField, readonly number[]>> = {
  seatsPerRound: [6, 8, 10, 12],
  seatsPerLong: [8, 10, 12, 14, 16, 18, 20],
  seatsPerSquare: [4, 6, 8],
  seatsPerOval: [6, 8, 10],
};
const COUNT_MAX: Partial<Record<HallSpecField, number>> = {
  roundTables: 30, longTables: 8, squareTables: 30, ovalTables: 15, vipTables: 4,
};
const STAGE_POSITIONS: readonly StagePosition[] = ["front", "left", "right", "back"];
const ENTRANCE_POSITIONS: readonly EntrancePosition[] = ["centre", "left", "right", "back"];

export function hallAssumptionChips(
  parsed: ParsedVenueDescription,
  spec: HallSpec,
): AssumptionChip[] {
  const kind = (f: HallSpecField) =>
    parsed.understood[f] ? ("understood" as const) : ("assumed" as const);
  const chips: AssumptionChip[] = [];
  const count = (field: HallSpecField, value: number) =>
    chips.push({ field, kind: kind(field), control: "count", value, min: 0, max: COUNT_MAX[field], removable: value > 0 });
  const seats = (field: HallSpecField, value: number) =>
    chips.push({ field, kind: kind(field), control: "seats", value, options: SEAT_OPTIONS[field], removable: false });
  const toggle = (field: HallSpecField, value: boolean) =>
    chips.push({ field, kind: kind(field), control: "toggle", value, removable: value });

  if (spec.tableGroups && spec.tableGroups.length > 0) {
    chips.push({
      field: "tableGroups", kind: kind("tableGroups"), control: "groups",
      value: spec.tableGroups.map((g) => `${g.count}×${g.seats}`).join(" + "),
      removable: false,
    });
  } else {
    count("roundTables", spec.roundTables);
    if (spec.roundTables > 0) seats("seatsPerRound", spec.seatsPerRound);
  }
  count("longTables", spec.longTables);
  if (spec.longTables > 0) seats("seatsPerLong", spec.seatsPerLong);
  if ((spec.squareTables ?? 0) > 0 || parsed.understood.squareTables) {
    count("squareTables", spec.squareTables ?? 0);
    if ((spec.squareTables ?? 0) > 0) seats("seatsPerSquare", spec.seatsPerSquare ?? 8);
  }
  if ((spec.ovalTables ?? 0) > 0 || parsed.understood.ovalTables) {
    count("ovalTables", spec.ovalTables ?? 0);
    if ((spec.ovalTables ?? 0) > 0) seats("seatsPerOval", spec.seatsPerOval ?? 10);
  }
  count("vipTables", spec.vipTables);
  toggle("danceFloor", spec.danceFloor);
  if (spec.headTable || parsed.understood.headTable) toggle("headTable", !!spec.headTable);
  chips.push({
    field: "stagePosition", kind: kind("stagePosition"), control: "position",
    value: spec.stagePosition ?? "front", options: STAGE_POSITIONS, removable: false,
  });
  if (spec.screen || parsed.understood.screen) toggle("screen", !!spec.screen);
  if (spec.auctionArea || parsed.understood.auctionArea) toggle("auctionArea", !!spec.auctionArea);
  chips.push({
    field: "entrancePosition", kind: kind("entrancePosition"), control: "position",
    value: spec.entrancePosition ?? "centre", options: ENTRANCE_POSITIONS, removable: false,
  });
  return chips;
}

/** Edit patch for a chip control, clamped to the structured form's
 *  ranges. Null = the value is not a legal edit for that field. */
export function assumptionEditPatch(
  spec: HallSpec,
  field: HallSpecField,
  value: number | boolean | string,
): Partial<HallSpec> | null {
  void spec;
  if (field in COUNT_MAX) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const v = Math.max(0, Math.min(COUNT_MAX[field]!, Math.round(value)));
    return { [field]: v } as Partial<HallSpec>;
  }
  if (field in SEAT_OPTIONS) {
    if (typeof value !== "number") return null;
    const opts = SEAT_OPTIONS[field]!;
    const v = opts.reduce((best, o) => (Math.abs(o - value) <= Math.abs(best - value) ? o : best), opts[0]);
    return { [field]: v } as Partial<HallSpec>;
  }
  switch (field) {
    case "danceFloor": case "headTable": case "screen": case "auctionArea":
      return typeof value === "boolean" ? ({ [field]: value } as Partial<HallSpec>) : null;
    case "stagePosition":
      return STAGE_POSITIONS.includes(value as StagePosition)
        ? { stagePosition: value as StagePosition } : null;
    case "entrancePosition":
      return ENTRANCE_POSITIONS.includes(value as EntrancePosition)
        ? { entrancePosition: value as EntrancePosition } : null;
    default:
      return null; // tableGroups: edited via the structured form / map editor
  }
}

/** Remove patch: take the feature out entirely. Null when the field
 *  cannot be removed (seats per table, stage, entrance, groups) —
 *  those are edited, not deleted, because the twin always draws them. */
export function assumptionRemovePatch(
  spec: HallSpec,
  field: HallSpecField,
): Partial<HallSpec> | null {
  void spec;
  if (field in COUNT_MAX) return { [field]: 0 } as Partial<HallSpec>;
  switch (field) {
    case "danceFloor": case "headTable": case "screen": case "auctionArea":
      return { [field]: false } as Partial<HallSpec>;
    default:
      return null;
  }
}
