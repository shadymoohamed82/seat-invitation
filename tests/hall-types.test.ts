/**
 * v2.6 (P0-5 + P1-1) — the four hall types + the rows generator.
 * Every generator must pass the SAME checkLayout gate as every other
 * map, at every rendered width (560/358/326/256px) — a failing layout
 * never ships. (v2.23: the theatre hall type was retired; the rows
 * generator stays as the generic row engine.)
 */
import { describe, expect, it } from "vitest";
import { checkLayout } from "@/features/seating";
import type { HallFeature } from "@/lib/types";
import {
  CUSTOM_LAYOUT_WIDTHS,
  generateBanquetLayout,
  generateCabaretLayout,
  generateGalaLayout,
  generateGardenLayout,
  generateRowsLayout,
  hallTypeLayout,
  HALL_TYPE_DEFAULTS,
  validateCustomLayout,
  type HallType,
} from "@/features/seating";
import type { TableSpec } from "@/lib/types";

function gateClean(tables: TableSpec[], features?: HallFeature[]): void {
  expect(validateCustomLayout(tables, features)).toEqual([]);
  for (const w of CUSTOM_LAYOUT_WIDTHS) {
    expect(checkLayout(tables, w, features ?? [])).toEqual([]);
  }
}

const seatTotal = (tables: TableSpec[]) =>
  tables.reduce((n, t) => n + t.seats, 0);

describe("hall types pass the geometry gate", () => {
  it("gala: 12 round tables, sponsor tables at the front, auction area", async () => {
    const { tables, features } = generateGalaLayout();
    await gateClean(tables, features);
    expect(tables).toHaveLength(12);
    expect(seatTotal(tables)).toBe(120);
    expect(tables.filter((t) => t.vip)).toHaveLength(2);
    expect(tables[0].displayName).toBe("Sponsor Table 1");
    expect(tables[1].displayName).toBe("Sponsor Table 2");
    expect(features.map((f) => f.label)).toContain("AUCTION");
    expect(features.map((f) => f.label)).toContain("STAGE");
    // Accessible tables sit at the back, near the entrance.
    expect(tables.filter((t) => t.accessible).length).toBeGreaterThan(0);
  });

  it("cabaret: 10 round tables in arcs facing a wide stage + screen", async () => {
    const { tables, features } = generateCabaretLayout();
    await gateClean(tables, features);
    expect(tables).toHaveLength(10);
    expect(seatTotal(tables)).toBe(100);
    expect(features.map((f) => f.label)).toContain("SCREEN");
    expect(features.map((f) => f.label)).toContain("PERFORMANCE FLOOR");
    expect(features.map((f) => f.label)).not.toContain("DANCE FLOOR");
  });

  it("garden: 8 round clusters with paths and trees, no walls", async () => {
    const { tables, features } = generateGardenLayout();
    await gateClean(tables, features);
    expect(tables).toHaveLength(8);
    expect(seatTotal(tables)).toBe(80);
    expect(features.map((f) => f.label)).toContain("TREES");
    expect(features.map((f) => f.label)).toContain("PATH");
    expect(features.map((f) => f.label)).toContain("COVERED AREA");
  });

  it("banquet: long tables only + one long head table at the front", async () => {
    const { tables, features } = generateBanquetLayout();
    await gateClean(tables, features);
    expect(tables.every((t) => t.kind === "long")).toBe(true);
    expect(tables[0].displayName).toBe("Head Table");
    expect(tables[0].vip).toBe(true);
    expect(seatTotal(tables)).toBe(12 + 4 * 16);
    expect(features.map((f) => f.label)).toContain("ENTRANCE");
  });

  it("hallTypeLayout resolves all four types, and the defaults are segment-correct", async () => {
    const types: HallType[] = ["gala", "cabaret", "garden", "banquet"];
    for (const type of types) {
      const layout = hallTypeLayout(type);
      expect(layout.tables.length).toBeGreaterThan(0);
      await gateClean(layout.tables, layout.features);
    }
    expect(HALL_TYPE_DEFAULTS.gala.linkMode).toBe("private");
    expect(HALL_TYPE_DEFAULTS.banquet.hostAssigned).toBe(true);
    expect(() => hallTypeLayout("nope" as HallType)).toThrow(/Unknown hall type/);
  });
});

describe("rows generator (P1-1)", () => {
  it("a small row hall (8 rows × 16) passes the gate", async () => {
    const tables = generateRowsLayout(8, 16, 2);
    await gateClean(tables, [
      { label: "STAGE", x0: 20, x1: 80, y0: 2, y1: 7 },
      { label: "ENTRANCE", x0: 37, x1: 63, y0: 94.5, y1: 98.5 },
    ]);
    expect(seatTotal(tables)).toBe(128);
  });

  it("refuses impossible sizes with a reason", async () => {
    expect(() => generateRowsLayout(16, 20)).toThrow(/1 to 15 rows/);
    expect(() => generateRowsLayout(10, 21)).toThrow(/4 to 20 seats/);
    expect(() => generateRowsLayout(10, 16, 11)).toThrow(/VIP rows/);
    expect(() => generateBanquetLayout(5, 16)).toThrow(/1 to 4 long tables/);
    expect(() => generateBanquetLayout(4, 15)).toThrow(/even number/);
  });
});
