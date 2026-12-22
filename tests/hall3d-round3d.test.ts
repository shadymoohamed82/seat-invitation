/**
 * Round 3D (hall-twin quality/performance/first frame):
 * perspective lens fit math, mobile DPR cap, context-lost
 * fallback, Arabic-safe labels, always-present view choices.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { HALL3D_FOV, fitDistanceForCanvas } from "@/components/hall3d/geometry";

const read = (f: string) =>
  fs.readFileSync(path.join(process.cwd(), "src/components/hall3d", f), "utf8");

describe("fitDistanceForCanvas — perspective whole-hall fit", () => {
  it("fits the hall half-extents inside the lens, phone + laptop", () => {
    const tanV = Math.tan(((HALL3D_FOV / 2) * Math.PI) / 180);
    for (const [w, h] of [[366, 381], [390, 844], [1280, 720], [800, 400]]) {
      const d = fitDistanceForCanvas(w, h);
      expect(8.49).toBeLessThanOrEqual(d * tanV * (w / h));
      expect(5.89).toBeLessThanOrEqual(d * tanV);
    }
  });
  it("a narrower canvas needs a longer distance; zero size is 0", () => {
    expect(fitDistanceForCanvas(320, 381)).toBeGreaterThan(fitDistanceForCanvas(560, 381));
    expect(fitDistanceForCanvas(0, 381)).toBe(0);
  });
});

describe("scene wiring", () => {
  it("perspective camera, DPR capped at 1.5, demand frameloop", () => {
    const src = read("Hall3D.tsx");
    expect(src).toContain("PerspectiveCamera");
    expect(src).not.toContain("OrthographicCamera");
    // Cohesion22 FPS budget: DPR still capped at 1.5, now via
    // hall3dRenderBudget so low-end devices drop to 1.
    expect(src).toContain("dpr={budget.dpr}");
    expect(read("scene-shared.ts")).toContain("dpr: [1, 1.5]");
    expect(src).toContain('frameloop="demand"');
  });
  it("a lost WebGL context falls back instead of freezing", () => {
    expect(read("Hall3D.tsx")).toContain("webglcontextlost");
    expect(read("Hall3DView.tsx")).toContain("onContextLost={onLoadFailed}");
  });
  it("camera easing is frame-rate independent and pan is clamped", () => {
    const src = read("CameraRig.tsx");
    expect(src).toContain("entryPushing.current ? 2.4 : 6"); // entry push eases slower, flights snappy
    expect(src).toContain("MathUtils.clamp(controls.target.x");
    expect(src).not.toContain("lerp(d.position, 0.18)");
  });
});

describe("wrapper chrome", () => {
  it("canvas aspect leaves no empty band (portrait 3/4 phone, 100/98 wider)", () => {
    // Arrival-journey round: portrait full-bleed on phones (the
    // reel grammar), the proven 100/98 frame from sm up — never
    // the old 100/128 empty band at any width.
    const view = read("Hall3DView.tsx");
    expect(view).toContain("aspect-[3/4]");
    expect(view).toContain("sm:aspect-[100/98]");
    expect(view).not.toContain("100 / 128");
  });
  it("Arabic labels never get letter-spacing (it disconnects letters)", () => {
    const src = read("Hall3DView.tsx");
    expect(src).toContain('lang === "ar" ? "" : "tracking-[0.25em] uppercase"');
  });
  it("view choices stay present with pressed state + 44px targets", () => {
    const src = read("Hall3DView.tsx");
    expect(src).toContain("aria-pressed={active}");
    expect(src).toContain("min-h-[44px]");
    expect(src).not.toContain('viewMode !== "door" &&');
  });
  it("reduced motion still jumps the camera and calms the skeleton", () => {
    expect(read("CameraRig.tsx")).toContain("prefers-reduced-motion: reduce");
    expect(read("Hall3DView.tsx")).toContain("motion-reduce:animate-none");
  });
});
