/**
 * Seat-screen bridge per-frame tax: SeatScreenBridge (the verify
 * harness hook publishing window.__hall3dSeats) ran on EVERY
 * rendered frame — the ~1.5 s arrival push and every orbit/pinch
 * frame — and each run called getBoundingClientRect() (a layout
 * read) and allocated a fresh array plus one fresh object per
 * seat. On a 600-seat hall at 60 fps that is 601 objects/frame
 * (36k/s of GC pressure) plus 60 layout reads/s, on exactly the
 * low-end phones the render budget (dpr/MSAA/shadow degradation)
 * exists to protect. The bridge contract itself stays: same
 * window shape, same CSS-pixel coordinates, updated every frame
 * for scripts/verify-screens.ts. Only the waste goes: canvas
 * size comes from R3F state (already tracked, no DOM read) and
 * the output array/objects are reused across frames.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const seats = [
  { id: "s1", x: -2, z: 3, status: "FREE" },
  { id: "s2", x: 2, z: -3, status: "BOOKED" },
];
// Deterministic stand-in for camera projection: NDC from world x/z.
const project = (x: number, z: number) => ({ x: x / 10, y: z / 10 });

describe("hall 3D seat bridge — no per-frame allocation or layout read", () => {
  it("reuses the output array and point objects across frames", async () => {
    const mod = await import("@/components/hall3d/scene-shared");
    const update = (
      mod as { updateSeatScreenPoints?: unknown }
    ).updateSeatScreenPoints;
    expect(typeof update).toBe("function");
    const fn = update as (
      out: Array<{ id: string; x: number; y: number; status: string }>,
      s: typeof seats,
      w: number,
      h: number,
      p: typeof project,
    ) => Array<{ id: string; x: number; y: number; status: string }>;

    const out: Array<{ id: string; x: number; y: number; status: string }> = [];
    const first = fn(out, seats, 390, 520, project);
    const firstPoint = first[0];
    // Characterisation: coordinates are the old formula exactly —
    // (ndc.x*0.5+0.5)*width, (-ndc.y*0.5+0.5)*height.
    expect(first).toEqual([
      { id: "s1", x: 156, y: 182, status: "FREE" },
      { id: "s2", x: 234, y: 338, status: "BOOKED" },
    ]);

    // Next frame (camera moved, a status flipped): same array,
    // same point objects, values updated in place.
    const moved = [
      { id: "s1", x: 0, z: 0, status: "HELD" },
      { id: "s2", x: 2, z: -3, status: "BOOKED" },
    ];
    const second = fn(out, moved, 390, 520, project);
    expect(second).toBe(first);
    expect(second[0]).toBe(firstPoint);
    expect(second[0]).toEqual({ id: "s1", x: 195, y: 260, status: "HELD" });

    // Seat count shrink/grow (poll adds a table) resizes honestly.
    expect(fn(out, seats.slice(0, 1), 390, 520, project)).toHaveLength(1);
    expect(
      fn(out, [...seats, { id: "s3", x: 0, z: 0, status: "FREE" }], 390, 520, project),
    ).toHaveLength(3);
  });

  it("CameraRig bridge reads no layout and still publishes the harness contract", () => {
    const rig = fs.readFileSync(
      path.join(process.cwd(), "src/components/hall3d/CameraRig.tsx"),
      "utf8",
    );
    expect(rig).not.toContain("getBoundingClientRect");
    expect(rig).toContain("updateSeatScreenPoints");
    // The verify harness contract is unchanged.
    expect(rig).toContain("__hall3dSeats");
  });
});
