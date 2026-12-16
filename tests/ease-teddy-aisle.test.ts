/**
 * Ease round (Shady 2026-12-16): tables must not look stuck
 * together in the 3D twin, and the AI support wears the little
 * teddy's identity (nameless) with first-visit words so a
 * confused entrant is never lost.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TABLE_CLOTH_INSET,
  clothGapWorld,
  seatWorldPositions,
  tableRenderSize,
  tableWorldSize,
} from "@/components/hall3d/geometry";
import type { TableWithSeats } from "@/lib/types";

const round = (x: number, y: number): TableWithSeats =>
  ({
    id: `t-${x}-${y}`,
    label: "1",
    kind: "round",
    x,
    y,
    vip: false,
    seats: Array.from({ length: 8 }, (_, i) => ({
      id: `s${i}`,
      status: "FREE",
    })),
  }) as unknown as TableWithSeats;

describe("3D aisle breathing room", () => {
  it("cloth renders inside the plan box; seat centres never move", () => {
    const t = round(25, 40);
    const plan = tableWorldSize(t);
    const render = tableRenderSize(t);
    expect(render.w).toBeCloseTo(plan.w * TABLE_CLOTH_INSET);
    expect(render.w).toBeLessThan(plan.w);
    // Seat identity with the 2D map is untouched by the inset.
    const seats = seatWorldPositions(t);
    expect(seats).toHaveLength(8);
    const centreX = (25 - 50) * 0.1;
    expect(Math.max(...seats.map((s) => s.x)) - centreX).toBeGreaterThan(render.w / 2);
  });

  it("standard 4-column hall: cloth gap grows past the old 1.00", () => {
    // Centres 25% apart = 2.5 world units; box 1.5 wide.
    const gap = clothGapWorld(2.5, round(25, 40));
    expect(gap).toBeGreaterThan(1.15);
    expect(gap).toBeCloseTo(2.5 - 1.5 * TABLE_CLOTH_INSET);
  });

  it("row bands keep their span, only depth insets", () => {
    const row = { ...round(50, 40), kind: "row" } as TableWithSeats;
    expect(tableRenderSize(row).w).toBe(tableWorldSize(row).w);
    expect(tableRenderSize(row).d).toBeLessThan(tableWorldSize(row).d);
  });
});

describe("teddy AI support", () => {
  const icon = readFileSync("src/features/ai-assistant/icon.tsx", "utf8");
  const en = readFileSync("src/lib/i18n/en.ts", "utf8");
  const ar = readFileSync("src/lib/i18n/ar.ts", "utf8");

  it("teddy face replaces the robot mark; bear stays nameless", () => {
    expect(icon).toContain("TeddyMark");
    expect(icon).not.toContain("RobotMark");
    expect(icon).toContain("ai-teddy-hint-seen");
    expect(en).toContain('aiPanelHint: "Lost? Ask me"');
    expect(ar).toContain('aiPanelHint: "تايه؟ اسألني"');
  });
});
