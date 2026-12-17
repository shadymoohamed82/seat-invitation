/**
 * Venue-builder coherence: ONE geometric truth.
 *
 * Venue data, the 2D map, the 3D twin, capacity and the photo
 * (vision) conversion must all derive from the same TableSpec
 * geometry. These tests pin the divergences found in the audit:
 *
 * 1. Preview builders dropped `scale` (and specsToPreviewTables
 *    dropped orient/hPct/accessible/displayName/straight), so a
 *    dense hall previewed full-size while live 2D/3D drew it
 *    compact — two different halls.
 * 2. Straight rows were gated sag-free but drawn with the arc
 *    (2D + 3D), and the flag never reached the event tables.
 * 3. Long-table hPct went stale when seats changed in the editor
 *    (and was absent on editor-added longs): capacity said one
 *    number, the drawn table was built for another, and the gate
 *    judged the stale length. Length now derives from seats at
 *    every storage/materialisation boundary.
 * 4. Stored venue capacity could drift from the layout seats;
 *    capacity now derives from the layout on read, and every
 *    built-in's seed capacity equals its layout's seat sum.
 * 5. The vision spec homogenised mixed round sizes, so its seat
 *    total disagreed with the approved tables.
 * 6. validateCustomLayout accepted scale < 0.5, whose shrunken
 *    footprint passes the gate while fixed-px seat dots overlap.
 */
import { describe, expect, it } from "vitest";
import {
  LONG_TABLE_OVERHANG,
  OVAL_TABLE_W_PCT,
  ROUND_TABLE_H_PCT,
  ROUND_TABLE_W_PCT,
  SEAT_ORBIT,
  SQUARE_TABLE_H_PCT,
  SQUARE_TABLE_W_PCT,
  rowSeatMapPos,
  squareSeatPos,
} from "@/lib/shared/hall-geometry";
import {
  longTableHeightPct,
  longTableRenderSize,
  normalizeLayoutGeometry,
  tableFootprint,
} from "@/lib/shared/layout-check";
import {
  generateLayout,
  generateRowsLayout,
  hallTypeLayout,
  layoutTablesToPreview,
  validateCustomLayout,
} from "@/lib/shared/layout-generation";
import { resolveVenueLayout, specsToPreviewTables } from "@/lib/shared/venue-layout";
import { layoutCapacity } from "@/lib/shared/hall-asset";
import { hallSpecSeatTotal } from "@/lib/shared/venue-parsing";
import { planLayoutConsequences } from "@/lib/shared/layout-consequences";
import { planToWorld, seatWorldPositions } from "@/components/hall3d/geometry";
import { DEMO_LAYOUT } from "@/lib/shared/demo-layout";
import { DEFAULT_VENUES, builtinVenueLayout, suggestLayoutFromPhoto } from "@/features/seating";
import type { TableSpec, TableWithSeats } from "@/lib/types";

/** The 2D seat centre in plan-% — SeatMapTables' box-% formulas. */
function seatPlanPos2D(table: TableWithSeats, i: number): { x: number; y: number } {
  const seats = table.seats.length;
  if (table.kind === "row") {
    return rowSeatMapPos(table.y, i, seats, table.straight);
  }
  const scale = table.scale && table.scale > 0 && table.scale <= 1 ? table.scale : 1;
  let wPct: number, hPct: number, px: number, py: number;
  if (table.kind === "long") {
    const size = longTableRenderSize(table);
    wPct = size.wPct; hPct = size.hPct;
    const half = Math.ceil(seats / 2);
    const side = i < half ? 0 : 1;
    const idx = side === 0 ? i : i - half;
    const count = side === 0 ? half : seats - half;
    if (table.orient === "h") {
      px = ((idx + 0.5) / count) * 100;
      py = side === 0 ? -LONG_TABLE_OVERHANG * 100 : 100 + LONG_TABLE_OVERHANG * 100;
    } else {
      px = side === 0 ? -LONG_TABLE_OVERHANG * 100 : 100 + LONG_TABLE_OVERHANG * 100;
      py = ((idx + 0.5) / count) * 100;
    }
  } else if (table.kind === "square") {
    wPct = SQUARE_TABLE_W_PCT * scale; hPct = SQUARE_TABLE_H_PCT * scale;
    const pos = squareSeatPos(i, seats); px = pos.px; py = pos.py;
  } else {
    wPct = (table.kind === "oval" ? OVAL_TABLE_W_PCT : ROUND_TABLE_W_PCT) * scale;
    hPct = ROUND_TABLE_H_PCT * scale;
    const angle = (i / seats) * Math.PI * 2 - Math.PI / 2;
    px = 50 + 50 * Math.cos(angle) * SEAT_ORBIT;
    py = 50 + 50 * Math.sin(angle) * SEAT_ORBIT;
  }
  return {
    x: table.x + ((px - 50) / 100) * wPct,
    y: table.y + ((py - 50) / 100) * hPct,
  };
}

function expect2DEquals3D(tables: TableWithSeats[]) {
  for (const table of tables) {
    const world = seatWorldPositions(table);
    expect(world.length).toBe(table.seats.length);
    world.forEach((w, i) => {
      const plan = seatPlanPos2D(table, i);
      const expected = planToWorld(plan.x, plan.y);
      expect(w.x, `${table.label} seat ${i + 1} x`).toBeCloseTo(expected.x, 9);
      expect(w.z, `${table.label} seat ${i + 1} z`).toBeCloseTo(expected.z, 9);
    });
  }
}

describe("preview builders carry the whole geometry", () => {
  it("layoutTablesToPreview keeps scale and straight (dense + row halls)", () => {
    const dense = generateLayout({
      roundTables: 30, seatsPerRound: 10, longTables: 0, seatsPerLong: 20,
      vipTables: 0, danceFloor: false,
    } as never);
    expect(dense.tables.some((t) => t.scale === 0.7)).toBe(true);
    const preview = layoutTablesToPreview(dense.tables);
    preview.forEach((p, i) => expect(p.scale).toBe(dense.tables[i].scale));

    const rows = generateRowsLayout(15, 20, 2);
    const rowPreview = layoutTablesToPreview(rows);
    expect(rowPreview.every((t) => t.straight === true)).toBe(true);
  });

  it("specsToPreviewTables keeps scale/orient/hPct/accessible/displayName/straight", () => {
    const specs: TableSpec[] = [
      { label: "T-01", kind: "round", x: 24, y: 20, vip: true, seats: 10, scale: 0.8, accessible: true, displayName: "Head" },
      { label: "T-02", kind: "long", x: 50, y: 90, vip: false, seats: 12, orient: "h", hPct: longTableHeightPct(12) },
      { label: "A", kind: "row", x: 50, y: 20, vip: false, seats: 20, straight: true },
    ];
    const [a, b, c] = specsToPreviewTables(specs);
    expect(a).toMatchObject({ scale: 0.8, accessible: true, displayName: "Head" });
    expect(b).toMatchObject({ orient: "h", hPct: longTableHeightPct(12) });
    expect(c.straight).toBe(true);
  });
});

describe("2D seat = 3D seat, every kind", () => {
  it("demo hall, dense scaled hall, square/oval hall, straight + curved rows", () => {
    expect2DEquals3D(specsToPreviewTables(DEMO_LAYOUT));
    const dense = generateLayout({
      roundTables: 30, seatsPerRound: 10, longTables: 0, seatsPerLong: 20,
      vipTables: 0, danceFloor: false,
    } as never);
    expect2DEquals3D(layoutTablesToPreview(dense.tables));
    const metro = builtinVenueLayout("metropolitan-ballroom")!;
    expect2DEquals3D(layoutTablesToPreview(metro.tables));
    const garden = builtinVenueLayout("garden-terrace")!;
    expect2DEquals3D(layoutTablesToPreview(garden.tables));
    expect2DEquals3D(layoutTablesToPreview(generateRowsLayout(15, 20, 2)));
    expect2DEquals3D(layoutTablesToPreview(generateRowsLayout(8, 16, 2, { curved: true })));
    // Horizontal long (head table shape) at derived height.
    expect2DEquals3D(specsToPreviewTables([
      { label: "T-01", kind: "long", x: 50, y: 14, vip: false, seats: 12, orient: "h", hPct: longTableHeightPct(12) },
    ]));
  });

  it("a straight row's drawn seats are sag-free, matching its footprint", () => {
    for (let i = 0; i < 20; i++) {
      expect(rowSeatMapPos(30, i, 20, true).y).toBe(30);
    }
    expect(rowSeatMapPos(30, 10, 20, false).y).toBeLessThan(30);
    const fp = tableFootprint(
      { label: "A", kind: "row", x: 50, y: 30, straight: true }, 358,
    );
    // Drawn seat centres sit inside the gated footprint vertically.
    expect(fp.y0).toBeLessThan(30);
    expect(fp.y1).toBeGreaterThan(30);
    expect(30 - fp.y0).toBeLessThan(2.5); // no hidden arc above the gate
  });
});

describe("long-table length derives from seats", () => {
  it("normalizeLayoutGeometry heals a stale hPct and leaves other kinds alone", () => {
    const stale: TableSpec[] = [
      { label: "T-01", kind: "long", x: 6.5, y: 61, vip: false, seats: 20, hPct: longTableHeightPct(8) },
      { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10, scale: 0.8 },
    ];
    const healed = normalizeLayoutGeometry(stale);
    expect(healed[0].hPct).toBe(longTableHeightPct(20));
    expect(healed[1]).toBe(stale[1]);
  });

  it("growing seats grows the footprint the gate judges (editor stepper path)", () => {
    const before: TableSpec = {
      label: "T-01", kind: "long", x: 6.5, y: 50, vip: false,
      seats: 8, hPct: longTableHeightPct(8),
    };
    const grown = normalizeLayoutGeometry([{ ...before, seats: 20 }])[0];
    const fpBefore = tableFootprint(before, 358);
    const fpGrown = tableFootprint(grown, 358);
    expect(fpGrown.y1 - fpGrown.y0).toBeGreaterThan(fpBefore.y1 - fpBefore.y0);
    expect(grown.hPct).toBe(longTableHeightPct(20));
  });

  it("resolveVenueLayout heals a stored stale hPct instead of drawing it", () => {
    const layout = resolveVenueLayout({
      layout: "round",
      layoutJson: [
        { label: "T-01", kind: "long", x: 6.5, y: 50, vip: false, seats: 10, hPct: 42 },
      ],
    });
    expect(layout[0].hPct).toBe(longTableHeightPct(10));
  });

  it("validateCustomLayout refuses a scale the API schemas refuse", () => {
    const problems = validateCustomLayout([
      { label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10, scale: 0.3 },
    ]);
    expect(problems.length).toBeGreaterThan(0);
  });
});

describe("capacity = layout seats, everywhere", () => {
  it("every built-in venue's seed capacity equals its layout seat sum", () => {
    for (const v of DEFAULT_VENUES) {
      const layout = v.hallType
        ? hallTypeLayout(v.hallType as never).tables
        : builtinVenueLayout(v.id)?.tables ?? DEMO_LAYOUT;
      expect(layoutCapacity(layout), v.id).toBe(v.capacity);
    }
  });

  it("layoutCapacity and consequence capacity agree with the seat sum", () => {
    const layout = normalizeLayoutGeometry([
      { label: "T-01", kind: "long", x: 6.5, y: 50, vip: false, seats: 12 },
      { label: "T-02", kind: "round", x: 50, y: 50, vip: false, seats: 10 },
    ]);
    expect(layoutCapacity(layout)).toBe(22);
    const plan = planLayoutConsequences(layout, layout, []);
    expect(plan.capacityBefore).toBe(22);
    expect(plan.capacityAfter).toBe(22);
    const preview = layoutTablesToPreview(layout);
    expect(preview.reduce((n, t) => n + t.seats.length, 0)).toBe(22);
  });
});

describe("photo conversion keeps one truth", () => {
  it("vision spec seat total equals the approved tables' capacity (mixed sizes)", async () => {
    const provider = {
      name: "test",
      async readPhoto() {
        return {
          tables: [
            { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
            { kind: "round", seats: 8, position: "front-right", confidence: "clear" },
            { kind: "round", seats: 8, position: "back-left", confidence: "clear" },
            { kind: "long", seats: 12, position: "back-right", confidence: "clear" },
          ],
          features: ["stage"],
          couldNotShow: [],
          peopleVisible: false,
          provider: "test",
          model: "test",
        } as never;
      },
    };
    const suggestion = await suggestLayoutFromPhoto(provider as never, "data:image/jpeg;base64,x");
    const tableSeats = suggestion.tables.reduce((n, t) => n + t.seats, 0);
    expect(hallSpecSeatTotal(suggestion.spec)).toBe(tableSeats);
    // The suggested tables pass the same gate and carry derived length.
    expect(validateCustomLayout(suggestion.tables)).toEqual([]);
    for (const t of suggestion.tables) {
      if (t.kind === "long") expect(t.hPct).toBe(longTableHeightPct(t.seats));
    }
    expect2DEquals3D(layoutTablesToPreview(suggestion.tables));
  });
});
