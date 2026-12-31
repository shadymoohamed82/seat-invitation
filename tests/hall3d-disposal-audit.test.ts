/**
 * GPU disposal completeness audit (lane B card, 2026-12-23).
 *
 * Who frees what in the 3D hall:
 * - Imperative geometries (passed via geometry={...} props, so R3F
 *   never sees them as children and does NOT dispose them): freed
 *   by the manual effect cleanups in Hall3D/SceneBuilders.
 * - JSX materials (meshStandardMaterial / meshBasicMaterial /
 *   pointsMaterial children): R3F removeChild disposeOnIdle calls
 *   material.dispose() on unmount/rebuild — unless dispose={null}
 *   or <primitive> opts out, so both are banned here.
 * - InstancedMesh instanceMatrix/instanceColor buffers:
 *   THREE.InstancedMesh.dispose() frees both, and R3F calls it on
 *   unmount (key={...-count} rebuilds included).
 * - Textures / render targets: none exist in hall3d (the shadow
 *   map RT belongs to the directional light; R3F disposes the
 *   light, and Canvas unmount disposes the renderer + context).
 * These guards keep that completeness true as the scene grows:
 * a new imperative geometry/material/texture without a disposal
 * path turns this file red.
 *
 * The one real per-frame allocation the audit found:
 * SeatScreenBridge created its project closure inside useFrame —
 * one fresh closure per rendered frame (arrival push, orbit),
 * contradicting its own zero-steady-state-allocation claim. The
 * projection function is now memoised once (camera via ref, the
 * file's existing pattern); useFrame allocates nothing.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (f: string) =>
  fs.readFileSync(path.join(process.cwd(), "src/components/hall3d", f), "utf8");

const hall = read("Hall3D.tsx");
const builders = read("SceneBuilders.tsx") + read("SceneDecor.tsx");
const rig = read("CameraRig.tsx");
const all = hall + builders + rig;

describe("hall 3D GPU disposal — completeness guards", () => {
  it("every imperative geometry creation has a matching dispose", () => {
    const created = all.match(/new THREE\.[A-Za-z]*Geometry\(/g) ?? [];
    const disposed = all.match(/[A-Za-z.]+\.dispose\(\)/g) ?? [];
    // 12 today: table/box/floor/seat/crown/chairBack/centrepiece
    // (Hall3D), particle (Hall3D), ring/beam (SceneBuilders),
    // + Efficiency37 dance-inlay ring + string-lights points.
    expect(created.length).toBe(12);
    expect(disposed.length).toBe(created.length);
    for (const name of [
      "geometries.table", "geometries.box", "geometries.floor",
      "geometries.seat", "geometries.crown", "geometries.chairBack",
      "geometries.centrepiece", "particleGeometry",
      "geometries.ring", "geometries.beam", "ring", "geometry",
    ]) {
      expect(all).toContain(`${name}.dispose()`);
    }
  });

  it("materials are JSX children R3F auto-disposes; no opt-outs", () => {
    // No imperative material (would need manual dispose), no
    // material={...} prop passing one in, and no dispose={null} /
    // <primitive> opting a subtree out of R3F unmount disposal
    // (which is what frees JSX materials + InstancedMesh buffers).
    expect(all).not.toMatch(/new THREE\.[A-Za-z]*Material\(/);
    expect(all).not.toContain("material={");
    expect(all).not.toContain("dispose={null}");
    expect(all).not.toContain("<primitive");
    const jsxMaterials =
      all.match(/<(meshStandardMaterial|meshBasicMaterial|pointsMaterial)/g) ??
      [];
    expect(jsxMaterials.length).toBeGreaterThan(0);
  });

  it("no textures or render targets to leak", () => {
    expect(all).not.toMatch(/new THREE\.[A-Za-z]*Texture\(/);
    expect(all).not.toContain("WebGLRenderTarget");
    expect(all).not.toContain("useTexture");
  });

  it("instanced meshes rely on R3F calling InstancedMesh.dispose", () => {
    // Every instanced mesh is a declarative R3F child (never an
    // imperative new THREE.InstancedMesh handed in), so unmount
    // and key-count rebuilds free instanceMatrix/instanceColor.
    expect(all).not.toContain("new THREE.InstancedMesh");
    const instanced = all.match(/<instancedMesh/g) ?? [];
    // 8 count-guarded + lane B's 2 PerimeterShell (skirting/trim)
    // + Efficiency37's FurnitureDetails (legs+stems, one draw).
    expect(instanced.length).toBe(11);
  });
});

describe("hall 3D seat bridge — zero per-frame allocation", () => {
  it("useFrame creates no project closure; it is memoised once", () => {
    const bridge = rig.slice(rig.indexOf("export function SeatScreenBridge"));
    const frameStart = bridge.indexOf("useFrame(() => {");
    expect(frameStart).toBeGreaterThan(-1);
    const frameBody = bridge.slice(
      frameStart,
      bridge.indexOf("\n  });", frameStart),
    );
    // The old code built `(x, z) => v.set(...).project(camera)`
    // fresh on every rendered frame.
    expect(frameBody).not.toContain("(x, z) =>");
    expect(frameBody).not.toContain("v.set(");
    expect(frameBody).toContain("project)");
    // One memoised projection for the bridge's lifetime; the
    // camera is read through a ref so a default-camera swap
    // cannot strand a stale camera in the closure.
    expect(bridge).toContain("const project = useMemo(");
    expect(bridge).toContain("cameraRef.current");
  });
});
