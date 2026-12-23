/**
 * Non-round table instancing: round/oval tables, seats, chair
 * backs and centrepieces are each ONE instanced mesh, but every
 * long/square/row table (and every VIP crown) was its own mesh +
 * material — N draw calls for a conference hall of long tables
 * or row bands, on the phones the render budget protects. They
 * now instance like the rest: same box geometry, same position/
 * scale (boxTableInstance is the old per-mesh math verbatim),
 * same tap-to-focus via instanceId, still no shadow casting
 * (the baked shadow signature never signed them).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { planToWorld, tableRenderSize } from "@/components/hall3d/geometry";
import type { TableWithSeats } from "@/lib/types";

const table = (kind: TableWithSeats["kind"]): TableWithSeats =>
  ({
    id: `t-${kind}`, eventId: "e1", label: kind, kind,
    x: 30, y: 40, vip: false, seats: [],
  }) as TableWithSeats;

describe("hall 3D non-round tables — one instanced mesh", () => {
  it("boxTableInstance is the old per-mesh position/scale exactly", async () => {
    const mod = await import("@/components/hall3d/geometry");
    const fn = (mod as { boxTableInstance?: unknown }).boxTableInstance;
    expect(typeof fn).toBe("function");
    const box = fn as (t: TableWithSeats) => {
      x: number; y: number; z: number; w: number; h: number; d: number;
    };
    for (const kind of ["long", "square", "row"] as const) {
      const t = table(kind);
      const size = tableRenderSize(t);
      const w = planToWorld(t.x, t.y);
      // Old SceneBuilders mesh: position [w.x, row?0.09:0.23, w.z],
      // scale [size.w, row?0.18:0.46, size.d] on the unit box.
      expect(box(t)).toEqual({
        x: w.x, y: kind === "row" ? 0.09 : 0.23, z: w.z,
        w: size.w, h: kind === "row" ? 0.18 : 0.46, d: size.d,
      });
    }
  });

  it("SceneBuilders instances other tables + crowns, no per-table mesh", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/hall3d/SceneBuilders.tsx"),
      "utf8",
    );
    expect(src).not.toContain("otherTables.map");
    expect(src).not.toContain(".filter((t) => t.vip)");
    expect(src).toContain("otherRef");
    expect(src).toContain("crownRef");
    // Tap-to-focus resolves through instanceId, like round tables.
    expect(src).toContain("otherTables[e.instanceId]");
    expect(src).toContain("vipTables[e.instanceId]");
  });

  it("zero-count instanced meshes draw no phantom identity instance", () => {
    // args use Math.max(1, n): without count=n an empty hall kind
    // renders one identity-matrix instance at the origin.
    const src = ["Hall3D.tsx", "SceneBuilders.tsx"]
      .map((f) =>
        fs.readFileSync(
          path.join(process.cwd(), "src/components/hall3d", f),
          "utf8",
        ),
      )
      .join("\n");
    for (const n of [
      "cylinderTables.length", "otherTables.length", "vipTables.length",
      "flatSeats.length", "centrepieces.length",
    ]) {
      expect(src).toContain(`mesh.count = ${n}`);
    }
  });
});
