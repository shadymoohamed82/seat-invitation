/**
 * Lane B (3D/cost): two named per-frame / per-draw taxes.
 *
 * 1. SeatScreenBridge projected EVERY seat on EVERY rendered
 *    frame, although its only consumer is the verify harness
 *    (scripts/verify-screens.ts reads window.__hall3dSeats after
 *    the camera settles). With frameloop="demand" a static scene
 *    still renders frames the guest can trigger without moving
 *    the camera (poll invalidates, selection, resize settle) —
 *    each one re-projected the whole hall to republish identical
 *    numbers. The gate: projection is a pure function of the two
 *    camera matrices Vector3.project reads (matrixWorldInverse +
 *    projectionMatrix), the seat list and the canvas size. If
 *    none changed, the published points are already exact and
 *    the frame does zero seat work. Comparing the matrices
 *    themselves (not camera position) also covers the one-frame
 *    matrix lag at the end of a camera flight: the settle frame
 *    publishes with the previous matrix, the next frame's matrix
 *    differs, so it republishes exact — never stale.
 *
 * 2. Room skirting + foil trim were 8 separate meshes (4 + 4),
 *    8 draw calls and 8 material instances for two shared
 *    materials on one shared box geometry. Now one InstancedMesh
 *    each (2 draw calls), same transforms (characterised below
 *    to the exact float expressions), same materials, same
 *    receiveShadow on the skirting only, raycast still null,
 *    frustumCulled off so an instance can never be culled where
 *    the old per-side mesh would have drawn — zero visual change
 *    by construction, not by eyeball.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("hall 3D seat bridge — unchanged frame does zero seat work", () => {
  it("matrix gate: identical matrices skip, any element change publishes", async () => {
    const mod = await import("@/components/hall3d/scene-shared");
    const changed = (
      mod as { seatBridgeMatricesChanged?: unknown }
    ).seatBridgeMatricesChanged;
    const snapshot = (
      mod as { seatBridgeSnapshotMatrices?: unknown }
    ).seatBridgeSnapshotMatrices;
    expect(typeof changed).toBe("function");
    expect(typeof snapshot).toBe("function");
    const gate = changed as (
      prev: Float64Array,
      mwi: ArrayLike<number>,
      pm: ArrayLike<number>,
    ) => boolean;
    const snap = snapshot as (
      prev: Float64Array,
      mwi: ArrayLike<number>,
      pm: ArrayLike<number>,
    ) => void;

    const mwi = Array.from({ length: 16 }, (_, i) => i * 0.5 - 4);
    const pm = Array.from({ length: 16 }, (_, i) => 2 - i * 0.25);
    const prev = new Float64Array(32);

    // First frame (zero snapshot) must publish.
    expect(gate(prev, mwi, pm)).toBe(true);
    snap(prev, mwi, pm);
    // Same matrices again: the published points are already
    // exact — skip every seat projection.
    expect(gate(prev, [...mwi], [...pm])).toBe(false);
    // One element of either matrix moving (camera flight, fov /
    // aspect change) republishes.
    const movedMwi = [...mwi];
    movedMwi[12] += 0.001;
    expect(gate(prev, movedMwi, pm)).toBe(true);
    const movedPm = [...pm];
    movedPm[5] += 0.001;
    expect(gate(prev, mwi, movedPm)).toBe(true);
    // After snapshotting the new matrices the gate closes again.
    snap(prev, movedMwi, movedPm);
    expect(gate(prev, movedMwi, movedPm)).toBe(false);
    // NaN can never compare equal, so a degenerate matrix falls
    // back to publishing every frame — today's behaviour, never
    // a stale publish.
    const nanMwi = [...movedMwi];
    nanMwi[0] = Number.NaN;
    expect(gate(prev, nanMwi, movedPm)).toBe(true);
  });

  it("bridge gates on matrices + seat list + size before projecting", () => {
    const rig = read("src/components/hall3d/CameraRig.tsx");
    const bridge = rig.slice(rig.indexOf("export function SeatScreenBridge"));
    expect(bridge).toContain("seatBridgeMatricesChanged");
    expect(bridge).toContain("matrixWorldInverse.elements");
    expect(bridge).toContain("projectionMatrix.elements");
    // The harness contract is untouched.
    expect(bridge).toContain("__hall3dSeats");
    expect(bridge).toContain("updateSeatScreenPoints");
    // Hidden-tab early return stays ahead of the gate, so a
    // hidden frame never consumes the snapshot.
    expect(bridge.indexOf("document.hidden")).toBeLessThan(
      bridge.indexOf("seatBridgeMatricesChanged"),
    );
  });
});

describe("hall 3D perimeter shell — 8 meshes become 2 instanced draws", () => {
  it("skirting/trim transforms are the old meshes' exact boxes", async () => {
    const mod = await import("@/components/hall3d/SceneBuilders");
    const skirt = (
      mod as { SKIRTING_BOXES?: ReadonlyArray<{ p: readonly number[]; s: readonly number[] }> }
    ).SKIRTING_BOXES;
    const trim = (
      mod as { TRIM_BOXES?: ReadonlyArray<{ p: readonly number[]; s: readonly number[] }> }
    ).TRIM_BOXES;
    // WORLD_W = 10, WORLD_D = 12.8 (geometry.ts). Expected values
    // use the old JSX's own arithmetic, so equality is exact.
    const W = 10;
    const D = 12.8;
    expect(skirt).toEqual([
      { p: [0, 0.14, -D / 2 - 0.18], s: [W + 0.7, 0.28, 0.14] },
      { p: [0, 0.14, D / 2 + 0.18], s: [W + 0.7, 0.28, 0.14] },
      { p: [-W / 2 - 0.18, 0.14, 0], s: [0.14, 0.28, D + 0.7] },
      { p: [W / 2 + 0.18, 0.14, 0], s: [0.14, 0.28, D + 0.7] },
    ]);
    expect(trim).toEqual([
      { p: [0, 0.3, -D / 2 - 0.18], s: [W + 0.74, 0.035, 0.18] },
      { p: [0, 0.3, D / 2 + 0.18], s: [W + 0.74, 0.035, 0.18] },
      { p: [-W / 2 - 0.18, 0.3, 0], s: [0.18, 0.035, D + 0.74] },
      { p: [W / 2 + 0.18, 0.3, 0], s: [0.18, 0.035, D + 0.74] },
    ]);
  });

  it("one instancedMesh per material, same shading, never culled", () => {
    const src = read("src/components/hall3d/SceneBuilders.tsx");
    // The 8 per-side meshes are gone.
    expect(src).not.toContain("skirt-${i}");
    expect(src).not.toContain("trim-${i}");
    const shell = src.slice(
      src.indexOf("function PerimeterShell"),
      src.indexOf("export function FloorAndStage"),
    );
    expect(shell.length).toBeGreaterThan(0);
    expect(shell.match(/<instancedMesh/g)).toHaveLength(2);
    expect(shell.match(/frustumCulled=\{false\}/g)).toHaveLength(2);
    expect(shell.match(/raycast=\{\(\) => null\}/g)).toHaveLength(2);
    // Skirting received shadows; trim did not. Exactly one
    // receiveShadow in the shell preserves that.
    expect(shell.match(/receiveShadow/g)).toHaveLength(1);
    // Materials byte-identical to the old meshes.
    expect(shell).toContain(
      "<meshStandardMaterial color={theme.surface} roughness={0.8} />",
    );
    expect(shell).toContain(
      "<meshStandardMaterial color={theme.gold} roughness={0.35} metalness={0.85} />",
    );
    // Shared unit-box geometry, 4 instances each.
    expect(shell.match(/geometry=\{geometries\.box\}/g)).toHaveLength(2);
    expect(shell).toContain("SKIRTING_BOXES.length");
    expect(shell).toContain("TRIM_BOXES.length");
  });
});
