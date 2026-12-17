/**
 * 3D hall view (P0-7), 2D zoom-to-table + find-my-table (P1-7), and
 * the Arabic font payload (P2-4) — frontend final-review round.
 *
 * The scene itself is verified in the browser by verify:screens
 * (canvas renders, a real seat tap holds a seat, EN+AR light+dark).
 * These tests pin the pure math underneath it: the 3D scene must be
 * the SAME layout as the 2D map (a seat's 3D position is its 2D dot's
 * position, in world units), the 2D zoom must centre the tapped
 * table, and the Arabic font imports must stay subset-only.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CAMERA_POS,
  ROUND_TABLE_TOP_Y,
  SEAT_HEIGHT,
  WORLD_D,
  WORLD_W,
  findMyTableLabel,
  fitZoomForCanvas,
  freeSeatCount,
  planToWorld,
  seatWorldPositions,
  tableWorldSize,
  zoomTransform2D,
} from "@/components/hall3d/geometry";
import { DEMO_LAYOUT, LEGACY_CINEMA_LAYOUT } from "@/features/seating";
import type { SeatView, TableWithSeats } from "@/lib/types";

function makeTables(): TableWithSeats[] {
  // The demo hall, with real seats attached — the same shape the
  // guest map draws (10 tables, 120 seats).
  return DEMO_LAYOUT.map((spec, ti) => ({
    id: `table-${ti}`,
    eventId: "event-1",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `seat-${ti}-${i}`,
      tableId: `table-${ti}`,
      eventId: "event-1",
      label: `${i + 1}`,
      status: i === 0 && ti === 0 ? "BOOKED" : "FREE",
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })) as SeatView[],
  }));
}

describe("planToWorld", () => {
  it("maps the plan centre to the world origin", async () => {
    expect(planToWorld(50, 50)).toEqual({ x: 0, z: 0 });
  });

  it("puts the stage at the far end (negative z) and the entrance near (positive z)", async () => {
    const stage = planToWorld(50, 5.5);
    const entrance = planToWorld(50, 96.5);
    expect(stage.z).toBeLessThan(0);
    expect(entrance.z).toBeGreaterThan(0);
    // y is % of hall height: stage/entrance sit symmetric near
    // the two ends of the 12.8-deep world (arch-venue fix — the
    // old -5.85/3.25 pair encoded z compressed 0.78x vs depth).
    expect(stage.z).toBeCloseTo(-5.696);
    expect(entrance.z).toBeCloseTo(5.952);
  });

  it("stays inside the world box for every corner of the plan", async () => {
    for (const [x, y] of [
      [0, 0],
      [100, 0],
      [0, 100],
      [100, 100],
    ]) {
      const w = planToWorld(x, y);
      expect(Math.abs(w.x)).toBeLessThanOrEqual(WORLD_W / 2);
      expect(Math.abs(w.z)).toBeLessThanOrEqual(WORLD_D / 2);
    }
  });
});

describe("seatWorldPositions — the 3D scene is the 2D map", () => {
  it("a round table's seats sit on the same orbit as the 2D dots", async () => {
    const tables = await makeTables();
    const t01 = tables[0]; // T-01 at (37, 20), 10 seats
    const positions = seatWorldPositions(t01);
    expect(positions).toHaveLength(10);
    const centre = planToWorld(t01.x, t01.y);
    for (const p of positions) {
      const r = Math.hypot(p.x - centre.x, p.z - centre.z);
      // Round-table orbit: 15% wide table × 1.15 orbit, in world units.
      expect(r).toBeCloseTo(0.8625, 3);
    }
    // First seat is at the top of the table (angle -90°), like the 2D map.
    expect(positions[0].x).toBeCloseTo(centre.x, 3);
    expect(positions[0].z).toBeLessThan(centre.z);
  });

  it("a vertical long table's seats run down both long sides", async () => {
    const tables = await makeTables();
    const t09 = tables.find((t) => t.label === "T-09")!;
    const positions = seatWorldPositions(t09);
    expect(positions).toHaveLength(20);
    const centre = planToWorld(t09.x, t09.y);
    const left = positions.filter((p) => p.x < centre.x);
    const right = positions.filter((p) => p.x > centre.x);
    expect(left).toHaveLength(10);
    expect(right).toHaveLength(10);
    // Seats stay inside the hall and clear of the table's centre line.
    for (const p of positions) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(WORLD_W / 2);
      expect(Math.abs(p.x - centre.x)).toBeCloseTo(0.39, 2);
    }
  });

  it("row seats stay out of the centre aisle", async () => {
    const tables: TableWithSeats[] = LEGACY_CINEMA_LAYOUT.map((spec, ti) => ({
      id: `row-${ti}`,
      eventId: "event-1",
      label: spec.label,
      kind: spec.kind,
      x: spec.x,
      y: spec.y,
      vip: spec.vip,
      seats: Array.from({ length: spec.seats }, (_, i) => ({
        id: `rowseat-${ti}-${i}`,
        tableId: `row-${ti}`,
        eventId: "event-1",
        label: `${i + 1}`,
        status: "FREE",
        heldByGuestId: null,
        holdExpiresAt: null,
        bookedByGuestId: null,
        tableLabel: spec.label,
        tableKind: spec.kind,
        tableVip: spec.vip,
        tableX: spec.x,
        tableY: spec.y,
      })) as SeatView[],
    }));
    for (const row of tables) {
      for (const p of seatWorldPositions(row)) {
        // Centre aisle is plan x 46–54 → world x -0.4..0.4; the
        // nearest seats sit at plan x 44 / 56 → world ±0.6.
        expect(Math.abs(p.x)).toBeGreaterThanOrEqual(0.6);
        expect(p.x).toBeGreaterThanOrEqual(-4.2);
        expect(p.x).toBeLessThanOrEqual(4.2);
      }
    }
  });

  it("every seat of the demo hall lands inside the world box", async () => {
    for (const table of await makeTables()) {
      for (const p of seatWorldPositions(table)) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(WORLD_W / 2 + 0.01);
        expect(Math.abs(p.z)).toBeLessThanOrEqual(WORLD_D / 2 + 0.01);
      }
    }
  });

  it("tableWorldSize honours scale and long-table height", async () => {
    const tables = await makeTables();
    const round = tableWorldSize(tables[0]);
    expect(round.w).toBeCloseTo(1.5, 3);
    const long = tableWorldSize(tables.find((t) => t.label === "T-09")!);
    expect(long.w).toBeCloseTo(0.65, 3);
    expect(long.d).toBeCloseTo(5.376, 3);
  });
});

describe("findMyTableLabel", () => {
  it("finds the table holding one of my seats", async () => {
    const tables = await makeTables();
    expect(findMyTableLabel(tables, new Set(["seat-2-3"]))).toBe("T-03");
  });

  it("returns null when I hold nothing yet", async () => {
    expect(findMyTableLabel(await makeTables(), new Set())).toBeNull();
  });

  it("counts free seats for the focused-table readout", async () => {
    const tables = await makeTables();
    // T-01 has its first seat BOOKED in the fixture.
    expect(freeSeatCount(tables[0])).toBe(9);
    expect(freeSeatCount(tables[1])).toBe(10);
  });
});

describe("zoomTransform2D (P1-7)", () => {
  it("is the identity with no table", async () => {
    expect(zoomTransform2D(null, 390)).toBe("none");
  });

  it("centres the tapped table in the frame", async () => {
    const tables = await makeTables();
    const mapWidth = 390;
    const mapHeight = mapWidth * 1.28;
    for (const table of tables) {
      const t = zoomTransform2D(table, mapWidth);
      const m = t.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/);
      expect(m).not.toBeNull();
      const [, tx, ty, s] = m!;
      expect(Number(s)).toBe(2.2);
      const cx = (table.x / 100) * mapWidth;
      const cy = (table.y / 100) * mapHeight;
      // After translate + scale (origin top-left), the table centre
      // lands exactly on the frame centre.
      const px = Number(tx) + Number(s) * cx;
      const py = Number(ty) + Number(s) * cy;
      expect(px).toBeCloseTo(mapWidth / 2, 0);
      expect(py).toBeCloseTo(mapHeight / 2, 0);
    }
  });
});

describe("Arabic font payload (P2-4)", () => {
  const css = fs.readFileSync(
    path.join(process.cwd(), "src/app/globals.css"),
    "utf8",
  );

  it("loads Cairo 400 + 700 only — the 600 file is gone", async () => {
    expect(css).toContain('@import "@fontsource/cairo/400.css"');
    expect(css).toContain('@import "@fontsource/cairo/700.css"');
    expect(css).not.toContain('@import "@fontsource/cairo/600.css"');
  });

  it("keeps Amiri 400 + 700 — the Arabic display face", async () => {
    expect(css).toContain('@import "@fontsource/amiri/400.css"');
    expect(css).toContain('@import "@fontsource/amiri/700.css"');
  });

  it("loads only woff2-subset weights that exist in @fontsource", async () => {
    // Every @fontsource import in the CSS must name a real weight
    // file — a typo would silently drop a whole face.
    for (const match of css.matchAll(/@fontsource\/([a-z-]+)\/(\d+)\.css/g)) {
      const [, family, weight] = match;
      expect(
        fs.existsSync(
          path.join(process.cwd(), "node_modules/@fontsource", family, `${weight}.css`),
        ),
        `@fontsource/${family}/${weight}.css must exist`,
      ).toBe(true);
    }
  });
});

describe("fitZoomForCanvas — the whole hall fits, on any screen", () => {
  // Independent re-derivation of the camera projection (written from
  // the camera position, not from fitZoomForCanvas's constants): a
  // world point projects to screenX = (x − z)/√2 and
  // screenY = (−48x + 84y − 48z)/108.0 for the (42, 48, 42) camera.
  function project(x: number, y: number, z: number): { sx: number; sy: number } {
    return { sx: (x - z) / Math.SQRT2, sy: (-48 * x + 84 * y - 48 * z) / 108.0 };
  }

  it("fits the hall's bounding box inside the canvas, phone + laptop", async () => {
    // The hall's bounding box: the floor slab plus the tallest object.
    const corners: Array<[number, number, number]> = [];
    for (const x of [-5.3, 5.3])
      for (const y of [-0.32, 1.1])
        for (const z of [-6.7, 6.7]) corners.push([x, y, z]);
    for (const [w, h] of [
      [356, 456], // phone canvas (the probe's real size)
      [390, 844], // phone viewport
      [1280, 720], // laptop
      [800, 400], // short + wide
    ]) {
      const zoom = fitZoomForCanvas(w, h);
      // Orthographic: visible half-width = (w/2)/zoom, half-height = (h/2)/zoom.
      const halfW = w / 2 / zoom;
      const halfH = h / 2 / zoom;
      for (const [x, y, z] of corners) {
        const { sx, sy } = await project(x, y, z);
        expect(Math.abs(sx)).toBeLessThanOrEqual(halfW);
        expect(Math.abs(sy)).toBeLessThanOrEqual(halfH);
      }
    }
  });

  it("is tighter than the old height/17.5 guess on a phone canvas", async () => {
    // The old formula zoomed too far in (26 on a 456px canvas) and
    // cut the hall off left, right and bottom — the first screenshots.
    expect(fitZoomForCanvas(356, 456)).toBeLessThan(456 / 17.5);
    expect(fitZoomForCanvas(356, 456)).toBeGreaterThan(15);
  });

  it("grows with the canvas, and the width binds on a portrait phone", async () => {
    expect(fitZoomForCanvas(1280, 720)).toBeGreaterThan(fitZoomForCanvas(356, 456));
    // Portrait: the hall is wider than it is tall on screen, so the
    // width decides the zoom — doubling the height changes nothing.
    expect(fitZoomForCanvas(356, 900)).toBeCloseTo(fitZoomForCanvas(356, 456), 6);
  });
});

describe("seat sightline — every seat is tappable, not just the near side", () => {
  it("a far-side seat's top clears the round-table top from the camera", async () => {
    // Camera elevation: tan = height / horizontal distance.
    const [cx, cy, cz] = CAMERA_POS;
    const tanElev = cy / Math.hypot(cx, cz);
    // A round-table seat sits 0.1125 past the table rim (orbit 0.8625
    // − radius 0.75); the sightline rises tanElev per unit it travels.
    const rimGap = 0.8625 - 0.75;
    const sightlineAtRim = SEAT_HEIGHT + rimGap * tanElev;
    expect(sightlineAtRim).toBeGreaterThan(ROUND_TABLE_TOP_Y);
    // And the old 0.3-high seats provably did not clear it.
    expect(0.3 + rimGap * tanElev).toBeLessThan(ROUND_TABLE_TOP_Y);
  });
});
