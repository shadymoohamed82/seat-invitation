import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normaliseAllDigits } from "@/lib/shared/input-normalize";

const read = (p: string) => readFileSync(p, "utf8");

describe("efficiency37 lane D — hall/3D/seating/door ops", () => {
  it("PIN inputs accept Arabic-Indic digits (server already does)", () => {
    expect(normaliseAllDigits("١٢٣٤")).toBe("1234");
    for (const f of [
      "src/components/door/door-shell.tsx",
      "src/components/dashboard/DoorCredentialPanel.tsx",
    ]) {
      const src = read(f);
      expect(src, f).toContain("normaliseAllDigits");
      expect(src, f).not.toMatch(/e\.target\.value\.replace\(\/\\D\/g/);
    }
  });

  it("door search + guest detail are latest-wins (no stale overwrite)", () => {
    const src = read("src/components/door/use-door-guest-actions.ts");
    expect(src).toContain("searchSeqRef");
    expect(src).toContain("openSeqRef");
  });

  it("scan verdict shows before the enrich fetch resolves", () => {
    const src = read("src/components/door/use-door-submit.ts");
    const verdictAt = src.indexOf("setResult(baseResult)");
    const enrichAt = src.indexOf("await enrichResult");
    expect(verdictAt).toBeGreaterThan(-1);
    expect(enrichAt).toBeGreaterThan(verdictAt);
  });

  it("native BarcodeDetector decodes the video directly, no canvas copy", () => {
    const src = read("src/components/door/use-door-camera.ts");
    expect(src).toContain("detectorRef.current.detect(video)");
  });

  it("camera has an aiming frame and scrolls respect reduced motion", () => {
    const src = read("src/components/door/door-scan-sections.tsx");
    expect(src).toContain("data-door-viewfinder");
    expect(src).not.toContain('behavior: "smooth"');
    expect(src).not.toContain("behavior: \"smooth\"");
  });

  it("walk-in lane follows the gate lane chosen after mount", () => {
    const src = read("src/components/door/DoorRush.tsx");
    expect(src).toMatch(/useEffect\(\(\) => \{\s*setSectionId\(doorSection\)/);
  });

  it("re-tapping the active 3D view resets the camera", () => {
    expect(read("src/components/hall3d/Hall3DView.tsx")).toContain("viewResetSignal");
    expect(read("src/components/hall3d/CameraRig.tsx")).toContain("viewResetSignal");
    expect(read("src/components/hall3d/scene-shared.ts")).toContain("viewResetSignal");
  });

  it("seat-map retry is 44px and zoom readout reads Free: N like 3D", () => {
    const src = read("src/components/seat-map/SeatMapChrome.tsx");
    expect(src).toMatch(/min-h-11[^"]*underline|underline[^"]*min-h-11/);
    const readout = src.slice(src.indexOf("zoomedTable && ("));
    expect(readout.indexOf("dict.free")).toBeLessThan(
      readout.indexOf("dict.capacitySeats"),
    );
  });

  it("2D zoom transition respects reduced motion", () => {
    const src = read("src/components/SeatMap.tsx");
    expect(src).toContain('transition: reducedMotion ? "none"');
  });

  it("hall builder: stale layout cannot save, busy + 44px save", () => {
    const src = read("src/app/halls/new/HallBuilder.tsx");
    expect(src).toContain("layoutStale");
    expect(src).toContain("dict.hallLayoutStale");
    expect(src).toContain("dict.visionReading");
    expect(src).toContain("dict.pendingSavingMap");
    expect(src).toContain('className="btn-primary min-h-12 flex-1 rounded-full px-5 py-2 text-sm font-bold disabled:opacity-50 sm:flex-none"');
    expect(src).toContain("dict.hallSaveAction");
  });

  it("still-outside list caps initial DOM rows with show-all", () => {
    const src = read("src/components/door/door-guest-sections.tsx");
    expect(src).toContain("OUTSIDE_ROW_CAP");
    expect(src).toContain("dict.showAll");
  });
});

describe("efficiency37 hall/3D bold replace (gate REJECT fixes)", () => {
  it("2D seats are chairs with colour+shape state, tables are cloth with label+free", () => {
    const dot = read("src/components/seat-map/seat-dot.tsx");
    expect(dot).toContain("data-chair");
    expect(dot).toContain("seat-shape-booked");
    expect(dot).toContain("seat-shape-held");
    const tables = read("src/components/seat-map/SeatMapTables.tsx");
    expect(tables).toContain("data-table-cloth");
    expect(tables).toContain("data-table-free");
    expect(tables).toContain("facingDeg");
  });
  it("2D room architecture: stage arch/drape, dance inlay, entrance doors, aisle", () => {
    const chrome = read("src/components/seat-map/SeatMapChrome.tsx");
    for (const k of ["data-stage-arch","data-dance-inlay","data-entrance-doors","data-centre-aisle"]) expect(chrome).toContain(k);
  });
  it("2D zoom/pan/fit controls exist", () => {
    const map = read("src/components/SeatMap.tsx");
    expect(map).toContain("data-map-zoom-in");
    expect(map).toContain("data-map-fit");
    expect(map).toContain("panOffset");
  });
  it("3D authored furniture/architecture/lighting, not cylinders on a slab", () => {
    const builders = read("src/components/hall3d/SceneBuilders.tsx");
    const decor = read("src/components/hall3d/SceneDecor.tsx");
    const scene = builders + decor;
    for (const k of ["data-string-lights","StageArch","WallPanels","DanceInlay","EntranceArch","ChairLegs","CentrepieceStems"]) expect(scene).toContain(k);
    // Decor extraction stays wired into the scene, not orphaned.
    expect(builders).toContain('from "./SceneDecor"');
    expect(builders).toContain("StringLights");
  });
  it("3D viewpoints Enter/Whole hall/My table + tap-seat confirmation sheet", () => {
    const view = read("src/components/hall3d/Hall3DView.tsx");
    expect(view).toContain("dict.viewEnter");
    expect(view).toContain("dict.viewMyTable");
    expect(view).toContain("data-seat-confirm-sheet");
    expect(view).toContain("pendingSeat");
  });
  it("placement gate refuses clipping at 300 seats", async () => {
    const { placementIssues } = await import("@/lib/shared/layout-check");
    const tables = Array.from({length:30},(_,i)=>({label:`T-${String(i+1).padStart(2,"0")}`,kind:"round",x:12+(i%5)*19,y:14+Math.floor(i/5)*15,seats:10,scale:0.65}));
    expect(tables.reduce((n,t)=>n+t.seats,0)).toBe(300);
    expect(placementIssues(tables as never, 390)).toEqual([]);
    const clipped=[{label:"T-09",kind:"long",x:3,y:61,seats:12}];
    expect(placementIssues(clipped as never,390).length).toBeGreaterThan(0);
  });
  it("builder: photo uncertainty in plain words + clipping blocks save + shape presets", () => {
    const b = read("src/app/halls/new/HallBuilder.tsx");
    expect(b).toContain("dict.hallPhotoCounted");
    expect(b).toContain("placementIssues");
    expect(b).toContain("data-shape-preset");
  });
});
