/**
 * Empty instanced meshes still cost a draw submission per frame
 * (lane E, 2026-12-23).
 *
 * All eight instanced meshes mounted unconditionally with
 * args count Math.max(1, n) and mesh.count = n. When a kind is
 * absent (count 0) three 0.187 still walks it every rendered
 * frame: renderObject -> setProgram (program bind + full uniform
 * upload, lights included) -> bindingStates.setup (attribute
 * state) -> renderBufferDirect, and only the final
 * renderInstances(primcount 0) early-returns before the GL draw.
 * The material's shader program is also compiled on first frame
 * for a mesh that may never draw (hero ring/beam before any seat
 * is mine/selected). Zero fragments, nonzero per-frame CPU/state
 * churn on exactly the arrival-push/orbit frames the render
 * budget protects.
 *
 * Recomputed numbers (simulation/lab arithmetic, NOT phone FPS):
 * typical wedding hall — round tables only, no VIP, no hero seat
 * yet, stage+dance+entrance listed, no screen/extras:
 *   fixed meshes: floor 1 + grounding 1 + skirting 4 + trim 4
 *     + stage 2 + dance 2 + entrance strip/doors/lintel 4 = 18
 *   instanced before: round+other(0)+crown(0)+seats+backs
 *     +centrepieces+heroRing(0)+heroBeam(0) = 8 (4 empty)
 *   points 1
 *   total submissions/frame: 18+8+1 = 27 before, 18+4+1 = 23
 *   (lane B later instanced skirting+trim: fixed 18 -> 12,
 *   instanced 4 -> 6, total 23 -> 19; see perimeter test)
 *   after — 4/27 = 14.8% of draw submissions removed, instanced
 *   submissions halved 8 -> 4, every removed one drawing nothing.
 * A long-table-only hall additionally empties the castShadow
 * round mesh, so its baked shadow pass drops that submission too.
 *
 * Fix: mount each instanced mesh only when its count is > 0
 * (seats+backs share the flatSeats guard, hero ring+beam share
 * the heroSeats guard). Count 0 drew nothing and could not be
 * tapped (no instances), so pixels and taps are unchanged.
 * Mount timing: the instance-writing layout effects depend on
 * the same arrays, so a 0 -> n transition mounts the mesh in the
 * same commit and the effect then writes its matrices; n -> 0
 * unmounts and R3F's removeChild invalidates the demand loop, so
 * no stale frame survives. Unmount also frees the instance
 * buffers + JSX material via R3F disposal (disposal audit).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const builders =
  fs.readFileSync(path.join(process.cwd(), "src/components/hall3d/SceneBuilders.tsx"), "utf8") +
  fs.readFileSync(path.join(process.cwd(), "src/components/hall3d/SceneDecor.tsx"), "utf8");
const hall = fs.readFileSync(
  path.join(process.cwd(), "src/components/hall3d/Hall3D.tsx"),
  "utf8",
);

describe("hall 3D empty instanced meshes — not mounted, no submission", () => {
  it("every instanced mesh is guarded by its count > 0", () => {
    // One guard per count source; seats+backs and hero ring+beam
    // share theirs, so 6 guards cover all 8 instanced meshes.
    for (const guard of [
      "cylinderTables.length > 0",
      "otherTables.length > 0",
      "vipTables.length > 0",
      "flatSeats.length > 0",
      "centrepieces.length > 0",
      "heroSeats.length > 0",
    ]) {
      expect(builders).toContain(guard);
    }
    // No instanced mesh was deleted to achieve this: the 8
    // count-guarded ones, plus lane B's 2 PerimeterShell meshes
    // (skirting/trim instanced from 8 fixed meshes; constant
    // count 4 each, never empty, so no count guard applies),
    // plus Efficiency37's ONE FurnitureDetails mesh (chair legs
    // + centrepiece stems, instance colours — authored furniture
    // for a single extra draw call, gate §6).
    expect(builders.match(/<instancedMesh/g) ?? []).toHaveLength(11);
  });

  it("characterisation: counts, taps, shadows, hero name unchanged", () => {
    // Instance counts are still written by the same effects.
    expect(hall).toContain("mesh.count = cylinderTables.length");
    expect(hall).toContain("mesh.count = flatSeats.length");
    expect(hall).toContain("mesh.count = centrepieces.length");
    expect(builders).toContain("mesh.count = otherTables.length");
    expect(builders).toContain("mesh.count = vipTables.length");
    expect(builders).toContain("mesh.count = heroSeats.length");
    // Tap targets and shadow casters keep their exact wiring:
    // round/seats/backs cast, decoration never raycasts.
    expect(builders.match(/castShadow/g) ?? []).toHaveLength(3);
    expect(builders).toContain("onPointerDown={tapSeat}");
    expect(builders).toContain('name="data-hero-seat"');
    expect(builders.match(/raycast=\{\(\) => null\}/g) ?? []).toHaveLength(
      // Source occurrences (skirting/trim are one .map each):
      // grounding 1 + skirting 1 + trim 1 + dance edge 1
      // + backs 1 + centrepieces 1 + hero ring/beam 2 = 8
      8,
    );
    // Demand rendering stays: an idle scene still costs nothing.
    expect(hall).toContain('frameloop="demand"');
  });
});
