/**
 * Table resize — the one size truth for the hall-map editor.
 *
 * Why this exists: a table's drawn size already had a data field
 * (`scale`, 0.5–1, validated server-side) but no way for the host
 * to change it — a generated hall's tables could be moved and
 * re-seated, never shrunk, so a crowded map stayed crowded. This
 * module is the intelligence behind the editor's size controls
 * (drag handle, slider, steppers, Small/Medium/Large presets):
 * every route asks the same functions, so they can never disagree
 * about what a size means.
 *
 * Size model, per kind — one number the host sees, 40–100%:
 * - round / square / oval: size % IS the stored `scale` × 100
 *   (50–100, snapped to 5). Large = 100 is the generator's full
 *   size; nothing here can exceed the validated scale ceiling.
 * - long: length derives from seats (normalizeLayoutGeometry),
 *   so size % is seats ÷ 20 × 100 (8 seats = 40%, 20 = 100%),
 *   snapped to whole seat pairs. Resizing a long table IS
 *   re-seating it — the footprint follows automatically.
 * - row: retired shape, never resized (sizePct returns 100 and
 *   resizeTable is a no-op) — legacy halls keep rendering as-is.
 *
 * Seats auto-adjust — one direction only, on purpose: shrinking a
 * table can squeeze its seat dots together on a phone map, so a
 * shrink that would push adjacent seat centres under
 * COMFORT_SPACING_PX at phone width lowers the seat count to the
 * largest comfortable number (never below the kind's minimum).
 * Growing never invents seats — capacity is the host's choice;
 * the editor shows the comfortable ceiling as feedback instead.
 */
import { TABLE_SEAT_LIMITS } from "./hall-geometry";
import {
  ovalSeatSpacingPx,
  roundSeatSpacingPx,
  squareSeatSpacingPx,
} from "./seat-pixels";
import type { TableKind, TableSpec } from "@/lib/types";

/** Stored-scale bounds — the same 0.5–1 the layout validator enforces. */
export const TABLE_SCALE_MIN = 0.5;
export const TABLE_SCALE_MAX = 1;
/** Slider/handle snap for grid kinds: 5% steps (0.05 of scale). */
export const TABLE_SIZE_STEP_PCT = 5;
/** Phone map width the comfort rule is judged at (layout tests' width). */
export const COMFORT_MAP_WIDTH_PX = 358;
/**
 * Smallest adjacent seat-centre spacing, px at phone width, that
 * still reads as separate chairs. 13px keeps the generator's own
 * compact halls comfortable (0.7 scale, 10 seats ≈ 13.4px) while
 * catching a hand-shrunk table whose dots would merge.
 */
export const COMFORT_SPACING_PX = 13;

export type TableSizePreset = "small" | "medium" | "large";

/** Preset sizes in host-facing % — few choices first (choice diet). */
export const TABLE_SIZE_PRESETS: Record<TableSizePreset, number> = {
  small: 65,
  medium: 85,
  large: 100,
};
/** Long-table presets land on real seat counts: 8 / 14 / 20. */
const LONG_PRESET_SEATS: Record<TableSizePreset, number> = {
  small: 8,
  medium: 14,
  large: 20,
};

type ResizableKind = Exclude<TableKind, "row">;

function isResizable(kind: TableKind): kind is ResizableKind {
  return kind !== "row";
}

/** The size % the host sees for this table right now. */
export function tableSizePct(t: Pick<TableSpec, "kind" | "seats" | "scale">): number {
  if (t.kind === "long") return Math.round((t.seats / TABLE_SEAT_LIMITS.long.max) * 100);
  if (t.kind === "row") return 100;
  const s = t.scale && t.scale > 0 && t.scale <= 1 ? t.scale : 1;
  return Math.round(s * 100);
}

/** Snap a requested size % to the steps this kind can actually take. */
export function snapTableSizePct(kind: TableKind, pct: number): number {
  if (!isResizable(kind)) return 100;
  if (kind === "long") {
    const { min, max, step } = TABLE_SEAT_LIMITS.long;
    const seats = Math.round(((pct / 100) * max) / step) * step;
    const clamped = Math.max(min, Math.min(max, seats));
    return Math.round((clamped / max) * 100);
  }
  const snapped = Math.round(pct / TABLE_SIZE_STEP_PCT) * TABLE_SIZE_STEP_PCT;
  return Math.max(TABLE_SCALE_MIN * 100, Math.min(TABLE_SCALE_MAX * 100, snapped));
}

/** The preset whose size this table currently matches, if any. */
export function activeSizePreset(
  t: Pick<TableSpec, "kind" | "seats" | "scale">,
): TableSizePreset | null {
  const pct = tableSizePct(t);
  for (const preset of ["small", "medium", "large"] as const) {
    const target =
      t.kind === "long"
        ? Math.round((LONG_PRESET_SEATS[preset] / TABLE_SEAT_LIMITS.long.max) * 100)
        : TABLE_SIZE_PRESETS[preset];
    if (pct === target) return preset;
  }
  return null;
}

/** Seat-centre spacing at phone width for a grid kind at a scale. */
function spacingPx(kind: ResizableKind, seats: number, scale: number): number {
  if (kind === "square") return squareSeatSpacingPx(COMFORT_MAP_WIDTH_PX, seats, scale);
  if (kind === "oval") return ovalSeatSpacingPx(COMFORT_MAP_WIDTH_PX, seats, scale);
  return roundSeatSpacingPx(COMFORT_MAP_WIDTH_PX, seats, scale);
}

/**
 * Largest seat count this kind holds comfortably at this size —
 * the capacity feedback line, and the ceiling a shrink enforces.
 * Long tables: length follows seats, so every count is comfortable.
 */
export function comfortableMaxSeats(kind: TableKind, sizePct: number): number {
  if (!isResizable(kind)) return 0;
  const limits = TABLE_SEAT_LIMITS[kind];
  if (kind === "long") return limits.max;
  const scale = snapTableSizePct(kind, sizePct) / 100;
  for (let seats = limits.max; seats > limits.min; seats--) {
    if (spacingPx(kind, seats, scale) >= COMFORT_SPACING_PX) return seats;
  }
  return limits.min;
}

export interface ResizeResult {
  table: TableSpec;
  /** Size % actually applied, after snapping. */
  sizePct: number;
  /** Seats before → after, when the shrink had to lower them. */
  seatsReducedFrom: number | null;
  /** Comfortable seat ceiling at the new size (capacity feedback). */
  comfortableSeats: number;
}

/**
 * Resize one table to a requested size %. Pure: returns the new
 * spec; collision with neighbours is the editor's gate
 * (validateCustomLayout), exactly like a move.
 */
export function resizeTable(t: TableSpec, requestedPct: number): ResizeResult {
  const sizePct = snapTableSizePct(t.kind, requestedPct);
  const comfortableSeats = comfortableMaxSeats(t.kind, sizePct);
  if (!isResizable(t.kind)) {
    return { table: t, sizePct, seatsReducedFrom: null, comfortableSeats };
  }
  if (t.kind === "long") {
    const seats = Math.round((sizePct / 100) * TABLE_SEAT_LIMITS.long.max);
    return {
      table: { ...t, seats },
      sizePct,
      seatsReducedFrom: seats < t.seats ? t.seats : null,
      comfortableSeats,
    };
  }
  const scale = sizePct / 100;
  const seats = Math.min(t.seats, comfortableSeats);
  return {
    // Large stores no scale at all — the same shape the generator
    // writes for a full-size table, so nothing downstream changes.
    table: { ...t, seats, ...(scale >= 1 ? { scale: undefined } : { scale }) },
    sizePct,
    seatsReducedFrom: seats < t.seats ? t.seats : null,
    comfortableSeats,
  };
}

/** Resize to a named preset (Small / Medium / Large). */
export function resizeTableToPreset(t: TableSpec, preset: TableSizePreset): ResizeResult {
  const pct =
    t.kind === "long"
      ? (LONG_PRESET_SEATS[preset] / TABLE_SEAT_LIMITS.long.max) * 100
      : TABLE_SIZE_PRESETS[preset];
  return resizeTable(t, pct);
}

/** One stepper tap: ±5% for grid kinds, ±2 seats for long tables. */
export function resizeTableByStep(t: TableSpec, direction: 1 | -1): ResizeResult {
  const stepPct =
    t.kind === "long"
      ? (TABLE_SEAT_LIMITS.long.step / TABLE_SEAT_LIMITS.long.max) * 100
      : TABLE_SIZE_STEP_PCT;
  return resizeTable(t, tableSizePct(t) + direction * stepPct);
}

/** Can this table still shrink / grow from where it is? */
export function tableSizeBounds(t: Pick<TableSpec, "kind" | "seats" | "scale">): {
  canShrink: boolean;
  canGrow: boolean;
} {
  const pct = tableSizePct(t);
  return {
    canShrink: pct > snapTableSizePct(t.kind, 0),
    canGrow: pct < 100,
  };
}
