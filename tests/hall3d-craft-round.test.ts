/** Hall twin craft round — research-applied pins. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
describe("hall twin craft", () => {
  const hall = read("src/components/hall3d/Hall3D.tsx");
  const builders = read("src/components/hall3d/SceneBuilders.tsx");
  it("ACES tone mapping, never flat", () => {
    expect(hall).toContain("ACESFilmicToneMapping");
    expect(hall).not.toMatch(/^\s+flat\s*$/m);
  });
  it("exactly one shadow-casting light, tight frustum, 1024 map", () => {
    expect(hall.match(/castShadow/g)).toHaveLength(1);
    expect(hall).toContain("shadow-mapSize={[1024, 1024]}");
    expect(builders).toContain("receiveShadow");
  });
  it("layered warm light + stage accent only when listed", () => {
    expect(hall).toContain('color="#ffe3b3"');
    expect(hall).toContain("twin.stage &&");
    expect(hall).toContain("<fog");
  });
  it("draped tables, floral centrepieces, PBR gold", () => {
    expect(hall).toContain("CylinderGeometry(1, 0.82, 1, 24)");
    expect(hall).toContain("SphereGeometry(0.16");
    expect(builders).toContain("metalness={0.85}");
  });
  it("performance guards stay: demand loop, dpr cap, instancing", () => {
    expect(hall).toContain('frameloop="demand"');
    expect(hall).toContain("dpr={budget.dpr}");
    expect(hall).toContain("hall3dRenderBudget");
    expect(builders.match(/instancedMesh/g)!.length).toBeGreaterThanOrEqual(4);
  });
});
