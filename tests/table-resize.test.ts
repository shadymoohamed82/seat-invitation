/**
 * Table resize — the editor's size intelligence: snap, presets,
 * seats that auto-adjust only when chairs would squeeze, and the
 * footprint really shrinking (the host's original complaint: a
 * table could not be made smaller at all).
 */
import { describe, expect, it } from "vitest";
import {
  activeSizePreset,
  comfortableMaxSeats,
  resizeTable,
  resizeTableByStep,
  resizeTableToPreset,
  snapTableSizePct,
  tableSizeBounds,
  tableSizePct,
} from "@/lib/shared/table-resize";
import { tableFootprint } from "@/lib/shared/layout-check";
import { TABLE_SEAT_LIMITS } from "@/lib/shared/hall-geometry";
import type { TableSpec } from "@/lib/types";

const round = (seats = 10, scale?: number): TableSpec => ({
  label: "T-01", kind: "round", x: 20, y: 20, vip: false, seats,
  ...(scale !== undefined ? { scale } : {}),
});
const long = (seats = 20): TableSpec => ({
  label: "T-09", kind: "long", x: 6.5, y: 61, vip: false, seats,
});

describe("size model", () => {
  it("reads size % from scale, defaulting to full size", () => {
    expect(tableSizePct(round(10))).toBe(100);
    expect(tableSizePct(round(10, 0.7))).toBe(70);
    expect(tableSizePct(long(14))).toBe(70);
  });

  it("snaps to 5% steps and clamps to the validated scale bounds", () => {
    expect(snapTableSizePct("round", 67)).toBe(65);
    expect(snapTableSizePct("round", 10)).toBe(50);
    expect(snapTableSizePct("round", 140)).toBe(100);
    // Long tables snap to whole seat pairs: 8–20 seats = 40–100%.
    expect(snapTableSizePct("long", 33)).toBe(40);
    expect(snapTableSizePct("long", 72)).toBe(70);
    expect(snapTableSizePct("row", 60)).toBe(100);
  });

  it("presets are Small/Medium/Large and report the active one", () => {
    expect(resizeTableToPreset(round(), "small").table.scale).toBe(0.65);
    expect(resizeTableToPreset(round(), "medium").table.scale).toBe(0.85);
    const large = resizeTableToPreset(round(10, 0.7), "large");
    expect(large.table.scale).toBeUndefined();
    expect(activeSizePreset(large.table)).toBe("large");
    expect(activeSizePreset(round(10, 0.72))).toBeNull();
    expect(resizeTableToPreset(long(), "small").table.seats).toBe(8);
    expect(resizeTableToPreset(long(8), "medium").table.seats).toBe(14);
  });

  it("steppers move one snap step and bounds know the ends", () => {
    expect(resizeTableByStep(round(), -1).sizePct).toBe(95);
    expect(resizeTableByStep(long(), -1).table.seats).toBe(18);
    expect(tableSizeBounds(round())).toEqual({ canShrink: true, canGrow: false });
    expect(tableSizeBounds(round(6, 0.5))).toEqual({ canShrink: false, canGrow: true });
    expect(tableSizeBounds(long(8))).toEqual({ canShrink: false, canGrow: true });
  });
});

describe("seats auto-adjust intelligently", () => {
  it("shrinking lowers seats only when chairs would squeeze", () => {
    // 12 seats at half size would merge on a phone map.
    const shrunk = resizeTable(round(12), 50);
    expect(shrunk.table.seats).toBe(7);
    expect(shrunk.seatsReducedFrom).toBe(12);
    // A modest shrink keeps every seat.
    const modest = resizeTable(round(10), 85);
    expect(modest.table.seats).toBe(10);
    expect(modest.seatsReducedFrom).toBeNull();
  });

  it("growing never invents seats, but reports the comfortable ceiling", () => {
    const grown = resizeTable(round(8, 0.65), 100);
    expect(grown.table.seats).toBe(8);
    expect(grown.comfortableSeats).toBe(TABLE_SEAT_LIMITS.round.max);
  });

  it("comfortable ceiling falls as size falls, never below the kind minimum", () => {
    for (const kind of ["round", "square", "oval"] as const) {
      const ceilings = [50, 65, 85, 100].map((pct) => comfortableMaxSeats(kind, pct));
      expect(ceilings).toEqual([...ceilings].sort((a, b) => a - b));
      expect(ceilings[0]).toBeGreaterThanOrEqual(TABLE_SEAT_LIMITS[kind].min);
      expect(ceilings[3]).toBe(TABLE_SEAT_LIMITS[kind].max);
    }
    // The generator's own compact hall (0.7, 10 seats) stays comfortable.
    expect(comfortableMaxSeats("round", 70)).toBeGreaterThanOrEqual(10);
  });

  it("a long table resize is a seat change, reported as a reduction", () => {
    const shrunk = resizeTable(long(20), 40);
    expect(shrunk.table.seats).toBe(8);
    expect(shrunk.seatsReducedFrom).toBe(20);
  });

  it("rows never resize (legacy halls render as stored)", () => {
    const row: TableSpec = { label: "A", kind: "row", x: 50, y: 20, vip: false, seats: 16 };
    expect(resizeTable(row, 50).table).toBe(row);
  });
});

describe("the footprint really shrinks", () => {
  it("a shrunk round table occupies less of the plan at phone width", () => {
    const before = tableFootprint(round(10), 358);
    const after = tableFootprint(resizeTable(round(10), 65).table, 358);
    expect(after.x1 - after.x0).toBeLessThan(before.x1 - before.x0);
    expect(after.y1 - after.y0).toBeLessThan(before.y1 - before.y0);
  });
});
