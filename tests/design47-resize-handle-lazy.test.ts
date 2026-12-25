/**
 * Design47 lane C — TableResizeHandle lazy cut.
 *
 * The corner resize handle is editor-only: the sole supplier of
 * onTableResize is CustomVenueEditor (itself already a dynamic
 * chunk), and SeatMapTables renders the handle only for the
 * selected non-row table. A static import therefore rode every
 * SeatMap first load — guest hall step, sample seat step, hall
 * previews — for a control guests never render, against thin
 * bundle margins (door 148.2/150, sample 148.5/150 gzip kB).
 *
 * The cut moves only the import boundary: same component, same
 * props, same render gate, same drag/keyboard maths. ssr:false
 * matches the house pattern (SamplePreview): with SSR on,
 * next/dynamic emits a preload <link> without the per-request
 * CSP nonce and strict-dynamic refuses our own chunk. The handle
 * is client-interactive only, so nothing server-rendered is lost;
 * while its chunk loads the editor's presets/slider/steppers —
 * the same applyResize path — are already on screen.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.resolve(rel), "utf8");

function srcFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return srcFiles(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe("resize handle stays out of guest/sample first load", () => {
  const tables = read("src/components/seat-map/SeatMapTables.tsx");

  it("loads TableResizeHandle as a lazy chunk, never a static import", () => {
    expect(tables).not.toContain('from "./TableResizeHandle"');
    expect(tables).toContain('dynamic(() => import("./TableResizeHandle")');
    expect(tables).toContain("ssr: false");
  });

  it("keeps the exact render gate and props (behaviour preserved)", () => {
    expect(tables).toContain(
      "onTableResize && selectedTableLabel === table.label && !isRow",
    );
    for (const prop of [
      "table={table}",
      "mapWidth={mapWidth}",
      "gold={theme.gold}",
      'label={dict.editorSizeHandle.replace("{label}", table.label)}',
      "onResize={onTableResize}",
      "onResizeEnd={onTableResizeEnd}",
    ]) {
      expect(tables).toContain(prop);
    }
  });

  it("only the editor supplies onTableResize — guests never render it", () => {
    const suppliers = srcFiles(path.resolve("src"))
      .filter((f) => read(path.relative(process.cwd(), f)).includes("onTableResize="))
      .map((f) => path.relative(process.cwd(), f))
      .sort();
    // CustomVenueEditor originates it; SeatMap only forwards it.
    expect(suppliers).toEqual([
      "src/components/CustomVenueEditor.tsx",
      "src/components/SeatMap.tsx",
    ]);
  });
});

describe("handle drag/resize behaviour is unchanged by the cut", () => {
  const handle = read("src/components/seat-map/TableResizeHandle.tsx");

  it("is the dynamic chunk's default export, named export kept", () => {
    expect(handle).toContain("export function TableResizeHandle");
    expect(handle).toContain("export default TableResizeHandle");
  });

  it("keeps pointer capture, drag maths, snap and blocked state", () => {
    expect(handle).toContain("setPointerCapture");
    expect(handle).toContain(
      "const pullPx = ((e.clientX - d.startX) + (e.clientY - d.startY)) / 2;",
    );
    expect(handle).toContain("(pullPx / Math.max(1, mapWidth)) * 220");
    expect(handle).toContain("snapTableSizePct(table.kind, pct)");
    expect(handle).toContain('background: blocked ? "#8E2438" : gold');
    expect(handle).toContain("onResizeEnd?.()");
  });

  it("keeps the 44px physical corner target and keyboard steps", () => {
    // Physical right/bottom, not inline-end: drag maths read the
    // same in Arabic RTL.
    expect(handle).toContain("right: -22, bottom: -22, width: 44, height: 44");
    expect(handle).toContain('touchAction: "none"');
    expect(handle).toContain('const step = table.kind === "long" ? 10 : 5;');
    for (const key of ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"]) {
      expect(handle).toContain(`"${key}"`);
    }
    expect(handle).toContain("aria-label={label}");
    expect(handle).toContain("data-resize-handle={table.label}");
  });
});
