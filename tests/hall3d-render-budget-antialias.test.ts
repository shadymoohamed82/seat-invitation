/**
 * Render-budget leak: hall3dRenderBudget degraded dpr + shadows
 * for a low-end phone / very large hall, but Hall3D hard-coded
 * `antialias: true` in the Canvas gl props — so MSAA (a
 * multisample colour+depth framebuffer, the fill-rate cost the
 * budget exists to cut) stayed on exactly on the devices the
 * budget was protecting. The budget must govern antialias too;
 * normal devices keep it (characterisation, no visual change).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { hall3dRenderBudget } from "@/components/hall3d/scene-shared";

describe("hall 3D render budget governs antialias", () => {
  it("low-end device drops MSAA with dpr and shadows", () => {
    expect(
      hall3dRenderBudget({ seatCount: 120, deviceMemory: 2, hardwareConcurrency: 8 }),
    ).toEqual({ dpr: [1, 1], shadows: false, antialias: false });
    expect(
      hall3dRenderBudget({ seatCount: 120, hardwareConcurrency: 2 }).antialias,
    ).toBe(false);
  });

  it("very large hall drops MSAA even on a strong device", () => {
    expect(
      hall3dRenderBudget({ seatCount: 900, deviceMemory: 8, hardwareConcurrency: 8 }),
    ).toEqual({ dpr: [1, 1], shadows: false, antialias: false });
  });

  it("characterisation: normal device/hall quality is unchanged", () => {
    expect(
      hall3dRenderBudget({ seatCount: 120, deviceMemory: 8, hardwareConcurrency: 8 }),
    ).toEqual({ dpr: [1, 1.5], shadows: true, antialias: true });
    // Unknown signals (Safari hides deviceMemory) keep full quality:
    // degrade on evidence, never on a guess.
    expect(hall3dRenderBudget({ seatCount: 120 }).antialias).toBe(true);
  });

  it("Canvas consumes budget.antialias, never hard-codes MSAA on", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/hall3d/Hall3D.tsx"),
      "utf8",
    );
    expect(src).toContain("antialias: budget.antialias");
    expect(src).not.toContain("antialias: true");
  });
});
