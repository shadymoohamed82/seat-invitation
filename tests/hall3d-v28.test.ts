/**
 * v2.28 — 3D geometry for square and oval tables: world sizes and
 * seat positions must match the 2D map exactly (the 2D dot and the
 * 3D chair are the same seat in the same place).
 */
import { describe, expect, it } from "vitest";
import {
  planToWorld,
  seatWorldPositions,
  tableWorldSize,
} from "@/components/hall3d/geometry";
import type { TableWithSeats } from "@/lib/types";

function table(
  kind: "round" | "long" | "row" | "square" | "oval",
  seats: number,
  x = 50,
  y = 50,
): TableWithSeats {
  return {
    id: `preview-T-01`,
    eventId: "",
    label: "T-01",
    kind,
    x,
    y,
    vip: false,
    seats: Array.from({ length: seats }, (_, i) => ({
      id: `preview-T-01-${i + 1}`,
      tableId: "preview-T-01",
      eventId: "",
      label: `Seat ${i + 1}`,
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: "T-01",
      tableKind: kind,
      tableVip: false,
      tableX: x,
      tableY: y,
    })),
  };
}

describe("tableWorldSize (v2.28)", () => {
  it("a square is 1.5 × 1.5 — the round box", () => {
    expect(tableWorldSize(table("square", 8))).toEqual({ w: 1.5, d: 1.5 });
  });

  it("an oval is 2.0 × 1.5 — wider, same height", () => {
    expect(tableWorldSize(table("oval", 10))).toEqual({ w: 2, d: 1.5 });
  });
});

describe("seatWorldPositions (v2.28)", () => {
  it("square seats sit on the four sides, outside the slab", () => {
    const t = table("square", 8);
    const positions = seatWorldPositions(t);
    expect(positions).toHaveLength(8);
    const centre = planToWorld(50, 50);
    // Top side (2 seats), right side, bottom side, left side.
    const top = positions.filter((p) => p.z < centre.z - 0.7);
    const bottom = positions.filter((p) => p.z > centre.z + 0.7);
    const left = positions.filter((p) => p.x < centre.x - 0.7);
    const right = positions.filter((p) => p.x > centre.x + 0.7);
    expect(top).toHaveLength(2);
    expect(bottom).toHaveLength(2);
    expect(left).toHaveLength(2);
    expect(right).toHaveLength(2);
  });

  it("oval seats sit on an ellipse — wider in x than in z", () => {
    const t = table("oval", 10);
    const positions = seatWorldPositions(t);
    expect(positions).toHaveLength(10);
    const centre = planToWorld(50, 50);
    const maxDx = Math.max(...positions.map((p) => Math.abs(p.x - centre.x)));
    const maxDz = Math.max(...positions.map((p) => Math.abs(p.z - centre.z)));
    // With 10 seats no seat sits exactly at the ellipse's x extreme
    // (angles -90°, -54°, -18°…): the widest seat is cos(18°) out.
    expect(maxDx).toBeCloseTo(1.15 * Math.cos(Math.PI / 10), 2);
    expect(maxDz).toBeCloseTo(0.86, 2);
    expect(maxDx).toBeGreaterThan(maxDz);
  });

  it("a square's 3D chairs match its 2D dots (same box-%)", () => {
    // Seat 1 of an 8-seat square is top-side, first: 2D box-%
    // (25, -10) → world x = centre.x - 0.375, z = centre.z - 0.9.
    const t = table("square", 8);
    const positions = seatWorldPositions(t);
    const centre = planToWorld(50, 50);
    expect(positions[0].x).toBeCloseTo(centre.x - 0.375, 2);
    expect(positions[0].z).toBeCloseTo(centre.z - 0.9, 2);
  });
});
