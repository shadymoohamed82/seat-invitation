/**
 * Design40 HALL/DOOR — canvas presentation, seat truth, door verdicts.
 * Local lane proof: geometry numbers + source pins for the state
 * discipline (one vivid primary per state, full-ground verdict,
 * visible type-code). Booking/door semantics are untouched — the
 * existing seating/door suites remain their proof.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { zoomTransform2DInset } from "@/components/seat-map/night-path";
import { ROUND_TABLE_H_PCT, ROUND_TABLE_W_PCT } from "@/lib/shared/hall-geometry";
import { dicts } from "@/lib/i18n";
import type { TableWithSeats } from "@/lib/types";

const read = (p: string) => readFileSync(p, "utf8");
const seatMap = read("src/components/SeatMap.tsx");
const tables = read("src/components/seat-map/SeatMapTables.tsx");
const chrome = read("src/components/seat-map/SeatMapChrome.tsx");
const dot = read("src/components/seat-map/seat-dot.tsx");
const view3d = read("src/components/hall3d/Hall3DView.tsx");
const scan = read("src/components/door/door-scan-sections.tsx");
const shell = read("src/components/door/door-shell.tsx");
const rush = read("src/components/door/DoorRush.tsx");

describe("Design40 hall canvas", () => {
  it("canvas owns >=62dvh on a 390x844 phone, embedded unchanged", () => {
    // Narrowest full-journey frame: 390 viewport minus page padding.
    const frameW = 350;
    const canvasH = frameW * 1.52;
    expect(canvasH / 844).toBeGreaterThanOrEqual(0.62);
    expect(seatMap).toContain('aspectRatio: canvas ? "100 / 152" : "100 / 128"');
    expect(seatMap).toContain('presentation = "embedded"');
    expect(view3d).toContain("h-[62dvh]");
    expect(view3d).toContain("sm:h-[68dvh]");
    expect(seatMap).toContain("47dvh"); // 2D width cap: 62-72dvh tall everywhere
    // Delete-first: no lane CSS module, utilities replace it.
    expect(() => read("src/components/seat-map/hall-door.module.css")).toThrow();
  });

  it("vertical stretch keeps round tables round (px width == px height)", () => {
    const frameW = 350;
    const canvasH = frameW * 1.52;
    const stretchY = 1.52 / 1.28;
    const wPx = (ROUND_TABLE_W_PCT / 100) * frameW;
    const hPx = ((ROUND_TABLE_H_PCT / stretchY) / 100) * canvasH;
    expect(Math.abs(wPx - hPx)).toBeLessThan(0.01);
    expect(tables).toContain("/ stretchY");
    expect(chrome).toContain("/ stretchY");
  });

  it("zoom transform centres on the taller canvas", () => {
    const table = { x: 50, y: 50 } as TableWithSeats;
    const embedded = zoomTransform2DInset(table, 350, 2.5);
    const canvas = zoomTransform2DInset(table, 350, 2.5, 1.52);
    expect(canvas).not.toBe(embedded);
    // Centre table: ty = H/2 - insetY - s*(H*0.95/2), H = 350*1.52.
    const H = 350 * 1.52;
    const ty = H / 2 - 0.025 * H - 2.2 * ((H * 0.95) / 2);
    expect(canvas).toContain(`translate(`);
    expect(canvas).toContain(`${ty.toFixed(1)}px`);
  });

  it("canvas only on full-journey surfaces, never thumbnails", () => {
    for (const f of [
      "src/components/invite/HallStep.tsx",
      "src/app/halls/new/HallBuilder.tsx",
      "src/components/CustomVenueEditor.tsx",
    ]) expect(read(f)).toContain('presentation="canvas"');
    for (const f of [
      "src/components/TemplatePreview.tsx",
      "src/components/HallIdentityCard.tsx",
    ]) expect(read(f)).not.toContain('presentation="canvas"');
  });

  it("seat state is colour + shape + label, with an honesty line", () => {
    expect(dot).toContain("seat-shape-booked");
    expect(dot).toContain("seat-shape-held");
    expect(dot).toContain("seat-shape-free");
    expect(chrome).toContain("data-hall-honesty");
    expect(chrome).toContain("dict.seatStateHeld");
    expect(chrome).toContain("dict.vipReserved");
    expect(dicts.en.hallCanvasHonesty).toContain("stylized model");
    expect(dicts.ar.hallCanvasHonesty).toContain("نموذج");
    expect(dicts.en.doorOtherWays.length).toBeGreaterThan(0);
    expect(dicts.ar.doorOtherWays.length).toBeGreaterThan(0);
  });
});

describe("Design40 door", () => {
  it("verdict owns the page ground, per state", () => {
    expect(shell).toContain("data-door-ground");
    for (const kind of ["entered", "already-entered", "queued", "not-admitted"])
      expect(shell).toContain(`"${kind}"`);
    expect(shell).toContain("min-h-dvh");
  });

  it("type-code is a visible 56px button, never a buried details", () => {
    expect(scan).toContain("data-door-type-code");
    expect(scan).not.toContain("<details");
    expect(scan).toContain("aria-expanded={typeCodeOpen}");
    expect(scan).toContain("min-h-14 w-full items-center justify-center rounded-full border-2");
  });

  it("camera is portrait like the phone in the door hand", () => {
    expect(scan).toContain("aspect-[3/4]");
    expect(scan).toContain("max-h-[68dvh]");
    expect(scan).not.toContain("sm:aspect-video");
  });

  it("one shared 2D/3D switch, chunk on intent, builder canvas-first", () => {
    expect(chrome).toContain("export function HallModeSwitch");
    expect(view3d).toContain("<HallModeSwitch");
    expect(chrome).toContain('onPointerEnter={() => { void import("../hall3d/Hall3D"); }}');
    expect(chrome).toContain("data-legend-shape=\"free\"");
    const builder = read("src/app/halls/new/HallBuilder.tsx");
    expect(builder.indexOf("dict.hallShapePresets")).toBeLessThan(builder.indexOf("dict.hallNameLabel"));
    expect(builder).toContain("onDraw(w)"); // preset tap draws, no second tap
    expect(read("src/components/hall-twin/PhotoTwinCompare.tsx")).toContain("dict.hallCanvasHonesty");
  });

  it("offline line never claims zero scans will sync", () => {
    expect(rush).toContain("queued > 0");
    expect(rush).toContain("scans will be kept on this phone");
    expect(shell).toContain("calc((100vw-36rem)/2)"); // verdict ground full-bleed
  });

  it("one vivid primary per state: scan yields to type-code/detail", () => {
    expect(scan).toContain("selected || typeCodeOpen");
    // Segmented/lane/walk-in actives are neutral, never vivid.
    expect(rush).not.toContain("btn-primary");
    expect(view3d).not.toContain('background: "var(--vivid)"');
  });

  it("express lane is separated from exceptions", () => {
    expect(shell).toContain("data-door-exceptions");
    expect(shell).toContain("dict.doorOtherWays");
    // QR order: scan -> type-code -> verdict -> exceptions -> search.
    const order = ["{scanBlock}", "{typeCodeBlock}", "{resultBlock}", "data-door-exceptions", "{searchBlock}"]
      .map((k) => shell.lastIndexOf(k));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
