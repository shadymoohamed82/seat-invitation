/**
 * Shadow-map rebake leak: the hall scene is static — tables, seats
 * and chair backs (the only castShadow casters) never move; only
 * the camera does. But three.js defaults shadowMap.autoUpdate to
 * true, so every demand frame (the ~1.5 s arrival push, every
 * orbit/pinch frame) re-rendered the whole 1024x1024 depth pass
 * for shadows that cannot have changed. On the cousin's phone
 * that is a second full scene draw per frame, exactly during the
 * arrival moment the budget exists to protect.
 *
 * The fix bakes once (autoUpdate=false + needsUpdate on create)
 * and re-bakes only when a caster really changes: seat positions
 * or the my/selected scale-up. A seat-status poll (colour only)
 * must NOT rebake — colour casts no shadow.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { hall3dRenderBudget } from "@/components/hall3d/scene-shared";

const seats = [
  { id: "s1", x: -1.5, z: 2 },
  { id: "s2", x: 1.5, z: 2 },
];

describe("hall 3D shadow map bakes only when casters change", () => {
  it("caster signature exists and is stable across poll identities", async () => {
    const mod = await import("@/components/hall3d/scene-shared");
    const sig = (
      mod as { hall3dShadowCasterSignature?: unknown }
    ).hall3dShadowCasterSignature;
    expect(typeof sig).toBe("function");
    const fn = sig as (
      s: typeof seats,
      my?: Set<string>,
      sel?: Set<string>,
    ) => string;
    // A 3 s poll hands back new arrays/objects with the same
    // positions: same signature, so no rebake for a colour change.
    expect(fn(seats.map((s) => ({ ...s })))).toBe(fn(seats));
    expect(fn(seats, new Set(), new Set())).toBe(fn(seats));
  });

  it("signature changes when a caster moves or scales up", async () => {
    const mod = await import("@/components/hall3d/scene-shared");
    const fn = (
      mod as unknown as {
        hall3dShadowCasterSignature: (
          s: typeof seats,
          my?: Set<string>,
          sel?: Set<string>,
        ) => string;
      }
    ).hall3dShadowCasterSignature;
    const base = fn(seats);
    // My/selected seats render 1.35x — their shadow really changes.
    expect(fn(seats, new Set(["s1"]))).not.toBe(base);
    expect(fn(seats, undefined, new Set(["s2"]))).not.toBe(base);
    // A moved/added seat is a different caster set.
    expect(fn([{ ...seats[0], x: 0 }, seats[1]])).not.toBe(base);
    expect(fn([...seats, { id: "s3", x: 0, z: -2 }])).not.toBe(base);
  });

  it("Canvas disables per-frame shadow autoUpdate and bakes on create", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/hall3d/Hall3D.tsx"),
      "utf8",
    );
    expect(src).toContain("gl.shadowMap.autoUpdate = false");
    expect(src).toContain("gl.shadowMap.needsUpdate = true");
    // Re-bake is driven by the caster signature, not by frames,
    // camera moves, or the seat-status poll.
    expect(src).toContain("hall3dShadowCasterSignature");
  });

  it("characterisation: render budget shadow decision is unchanged", () => {
    expect(
      hall3dRenderBudget({ seatCount: 120, deviceMemory: 8, hardwareConcurrency: 8 })
        .shadows,
    ).toBe(true);
    expect(
      hall3dRenderBudget({ seatCount: 120, deviceMemory: 2, hardwareConcurrency: 8 })
        .shadows,
    ).toBe(false);
  });
});
