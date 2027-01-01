/**
 * REC-3D Phase 3 — My Halls reusable + hall UI/3D lazy EN/AR 390.
 * Fail-first defects:
 *  - an archived hall silently accepted new setups/versions, yet
 *    one-tap creation then answered 404 "Hall not found" for a hall
 *    the owner can still read — edits must refuse clearly (400
 *    "cannot"), restore stays possible via updateHall;
 *  - 3D focused-table readout read "Table A · 3 seats · Available"
 *    where 3 is FREE seats only — a 10-seat table with 3 free read
 *    as a 3-seat table (dishonest capacity);
 *  - one-tap sheet + hall builder fields/secondary buttons were
 *    ~36-40px targets (<44px) at 390.
 * Characterisation: cross-owner pin/conflicts/version are null/[],
 * 3D scene (three/R3F) is reachable only via dynamic import(),
 * hall-view-only passes no seat-click handler.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createAccount } from "@/lib/host-accounts";
import { generateLayout } from "@/lib/shared/layout-generation";
import { DEFAULT_HALL_SPEC } from "@/lib/shared/venue-parsing";
import {
  addHallSetup, addSetupVersion, createHall, hallConflicts,
  resolvePinnedSetup, updateHall,
} from "@/features/halls";
import { useTempDb } from "./setup";

const read = (p: string) => readFileSync(p, "utf8");
const layout = generateLayout({ ...DEFAULT_HALL_SPEC, roundTables: 4, longTables: 0, vipTables: 1 }).tables;
const theme = {
  bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
  gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
};
async function owner() {
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  return account.id;
}
beforeEach(async () => { await useTempDb(); });

describe("REC-3D archived hall: no silent edits into a 404", () => {
  it("refuses new setup/version on archived hall, restore re-enables", async () => {
    const me = await owner();
    const hall = await createHall(me, { name: "Nile", layout, theme });
    await updateHall(me, hall.id, { archived: true });
    await expect(addHallSetup(me, hall.id, { name: "Standing", layout, theme }))
      .rejects.toThrow(/cannot/);
    await expect(addSetupVersion(me, hall.id, hall.setups[0].id, { layout, theme }))
      .rejects.toThrow(/cannot/);
    expect(await resolvePinnedSetup(me, hall.id)).toBeNull();
    await updateHall(me, hall.id, { archived: false });
    const v2 = await addSetupVersion(me, hall.id, hall.setups[0].id, { layout, theme });
    expect(v2?.versionNo).toBe(2);
    expect((await resolvePinnedSetup(me, hall.id))?.versionNo).toBe(2);
  });

  it("cross-owner: pin, conflicts, version, setup all refuse as missing", async () => {
    const me = await owner(); const other = await owner();
    const hall = await createHall(me, { name: "Nile", layout, theme });
    expect(await resolvePinnedSetup(other, hall.id)).toBeNull();
    expect(await hallConflicts(other, hall.id, "2027-01-01T19:00:00")).toEqual([]);
    expect(await addSetupVersion(other, hall.id, hall.setups[0].id, { layout, theme })).toBeNull();
    expect(await addHallSetup(other, hall.id, { name: "X", layout, theme })).toBeNull();
    // Owner still resolves the latest version of the default setup.
    await addHallSetup(me, hall.id, { name: "Standing", layout, theme });
    const pinned = await resolvePinnedSetup(me, hall.id);
    expect(pinned?.setupId).toBe(hall.setups[0].id);
  });
});

describe("REC-3D hall UI honesty + targets", () => {
  it("3D readout names free seats as available, never as table size", () => {
    const view = read("src/components/hall3d/Hall3DView.tsx");
    const readout = view.slice(view.indexOf("focusedTable &&"), view.indexOf("myTableLabel &&"));
    expect(readout.indexOf("dict.free")).toBeLessThan(readout.indexOf("capacitySeats"));
    expect(readout).toContain("freeSeatCount(focusedTable)");
  });

  it("one-tap sheet + builder controls are 44px targets", () => {
    const oneTap = read("src/app/home/HallOneTap.tsx");
    expect(oneTap).not.toContain('className="mt-1 w-full rounded-xl border bg-transparent px-3 py-2"');
    expect(oneTap).toContain("min-h-11");
    expect(oneTap).not.toContain('className="rounded-full border px-4 py-2 text-sm font-semibold"');
    const builder = read("src/app/halls/new/HallBuilder.tsx");
    expect(builder).toContain('const field = "mt-1 min-h-12 w-full rounded-xl border bg-transparent px-3 py-2 text-base"');
    expect(builder).not.toContain('className="rounded-full border px-4 py-2 text-sm font-semibold"');
    expect(builder).not.toContain('className="rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"');
  });
});

describe("REC-3D 3D stays lazy + view-only has no seat picking", () => {
  it("three/R3F only inside scene files; wrapper dynamic-imports it", () => {
    const sceneFiles = new Set([
      "src/components/hall3d/Hall3D.tsx",
      "src/components/hall3d/CameraRig.tsx",
      "src/components/hall3d/SceneBuilders.tsx",
      "src/components/hall3d/SceneDecor.tsx",
    ]);
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
    for (const file of walk("src").filter((f) => /\.tsx?$/.test(f))) {
      if (sceneFiles.has(file)) continue;
      // Type-only imports are erased; runtime imports are the bundle.
      const src = read(file).split("\n")
        .filter((l) => !/^\s*import\s+type\b/.test(l)).join("\n");
      expect(src, file).not.toMatch(/from\s+["']three["']|from\s+["']@react-three\//);
      expect(src, file).not.toMatch(/from\s+["'][^"']*hall3d\/Hall3D["']|from\s+["']\.\/Hall3D["']/);
    }
    const view = read("src/components/hall3d/Hall3DView.tsx");
    expect(view).toContain('import("./Hall3D")');
    expect(view).toContain("THREE_D_LOAD_TIMEOUT_MS = 15_000");
  });

  it("hall-view-only passes no seat-click handler into 3D", () => {
    const seatMap = read("src/components/SeatMap.tsx");
    expect(seatMap).toContain("onSeatClick={viewOnly3D ? undefined : onSeatClick}");
    expect(seatMap).toContain('useState<"2d" | "3d">("2d")');
  });
});
