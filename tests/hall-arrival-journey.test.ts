/**
 * Hall arrival journey (commercial demo coherence round).
 *
 * The reel grammar Shady shared — arrival → doors → hall reveal →
 * hero seat spotlight → map/POV → ticket — folded into the EXISTING
 * hall twin, never a second layer: the 3D entry is a short camera
 * push from the door pose with a visible Skip, reduced-motion jumps
 * straight there, the guest's own seat carries a spotlight ring +
 * beam (state never colour-only: the 3D view wears the same
 * shape+text legend as the 2D map), sparse static particles stay
 * inside a named budget, and the sample's seat step is the REAL
 * SeatMap (the fake 3-table grid was a second, lesser product).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ARRIVAL_PULLBACK_MAX,
  HALL_PARTICLE_BUDGET,
  arrivalStartPose,
  hallParticlePositions,
} from "@/components/hall3d/geometry";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("arrival push math", () => {
  it("starts pulled back along the view direction, same target", () => {
    const pose = { position: [0, 1.7, 8] as [number, number, number], target: [0, 0.9, -6] as [number, number, number] };
    const start = arrivalStartPose(pose);
    expect(start.target).toEqual(pose.target);
    // Capped pull-back distance behind the pose — never a
    // multiple of the distance to the target (that flew the
    // door eye up and out through the entrance wall).
    const pull = Math.hypot(
      start.position[0] - pose.position[0],
      start.position[1] - pose.position[1],
      start.position[2] - pose.position[2],
    );
    expect(pull).toBeGreaterThan(1.2);
    expect(pull).toBeLessThanOrEqual(ARRIVAL_PULLBACK_MAX + 1e-9);
    expect(ARRIVAL_PULLBACK_MAX).toBeLessThanOrEqual(2.4);
  });

  it("particles are sparse, deterministic and inside the hall", () => {
    const a = hallParticlePositions();
    const b = hallParticlePositions();
    expect(a).toEqual(b);
    expect(a.length / 3).toBeLessThanOrEqual(HALL_PARTICLE_BUDGET);
    expect(HALL_PARTICLE_BUDGET).toBeLessThanOrEqual(160);
    for (let i = 0; i < a.length; i += 3) {
      expect(Math.abs(a[i])).toBeLessThanOrEqual(5);
      expect(a[i + 1]).toBeGreaterThan(0.3);
      expect(a[i + 1]).toBeLessThan(3.4);
      expect(Math.abs(a[i + 2])).toBeLessThanOrEqual(6.4);
    }
  });
});

describe("arrival journey surfaces", () => {
  it("3D view: skip control, shared legend, portrait canvas, my-seat readout", () => {
    const view = read("src/components/hall3d/Hall3DView.tsx");
    expect(view).toContain("dict.hallArrivalSkip");
    expect(view).toContain("SeatMapLegend");
    expect(view).toContain("aspect-[3/4]");
    expect(view).toContain("data-hall-my-seat");
    // Skip is a real 44px tap target, never hover-only.
    expect(view).toMatch(/hallArrivalSkip[\s\S]{0,400}min-h-\[44px\]|min-h-\[44px\][\s\S]{0,400}hallArrivalSkip/);
  });

  it("camera rig honours reduced motion and skip on the entry push", () => {
    const rig = read("src/components/hall3d/CameraRig.tsx");
    expect(rig).toContain("arrivalStartPose");
    expect(rig).toContain("prefersReducedMotion");
    expect(rig).toContain("skipEntrySignal");
    expect(rig).toContain("onEntryPushChange");
    // Portrait canvas is width-bound: without a tighter distance
    // the hall floats small between empty bands (screenshot proof).
    expect(rig).toContain("portraitScale");
  });

  it("scene: hero seat spotlight + one static particle draw, no new library", () => {
    const scene = read("src/components/hall3d/Hall3D.tsx");
    expect(scene).toContain("data-hero-seat");
    expect(scene).toContain("hallParticlePositions");
    expect(scene).toContain("frameloop=\"demand\"");
    const pkg = JSON.parse(read("package.json"));
    expect(Object.keys(pkg.dependencies).sort()).not.toContain("gsap");
  });

  it("sample seat step is the real SeatMap, fake grid deleted", () => {
    const sample = read("src/components/templates/SampleSeatStep.tsx");
    expect(sample).not.toContain("SAMPLE_TABLES");
    expect(sample).toContain("SeatMap");
    expect(sample).toContain("demoLayoutTables");
    // The guest map's 3D entry is the parent hero button — the
    // sample carries the same hero, or 3D is unreachable there.
    expect(sample).toContain("open3DSignal");
    expect(sample).toContain("dict.view3D");
    // Next button names the actual next step (seat samples said "The reply").
    expect(read("src/components/templates/SamplePreview.tsx")).toContain("STEP_LABEL[steps[at + 1]]");
  });

  it("skip copy exists in both languages, language-pure", () => {
    const en = read("src/lib/i18n/en.ts");
    const ar = read("src/lib/i18n/ar.ts");
    expect(en).toMatch(/hallArrivalSkip: "[A-Za-z ]+"/);
    expect(ar).toMatch(/hallArrivalSkip: "[\u0600-\u06FF ]+"/);
    expect(en).toMatch(/hallYourSeat: "[^"]*\{table\}[^"]*"/);
    expect(ar).toMatch(/hallYourSeat: "[^"]*\{table\}[^"]*"/);
  });
});
