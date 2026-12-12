/**
 * Step 9 polish (D-C4b) — the twin must fit its frame at 390px.
 *
 * MEASURED (not assumed): on the scratch build, the demo dashboard
 * at 390px renders a 324px-wide frame with 120 seat dots; the
 * worst dots (T-09 left, T-10 right — the LONG tables at x 6.5 /
 * 93.5, not the round columns the Lead named) sit 2.4px inside the
 * frame edge. Nothing crosses the frame — the Lead's "clipped"
 * reading is the 2.4px hair, which reads as touching at phone
 * scale. 2.4px is not a fit; the fix insets the plan by one dot
 * radius + margin (MAP_FRAME_INSET_PCT, 2.5% ≈ 8px at 324px), so
 * the worst dot clears the frame by ~9px.
 *
 * The existing layout test (tests/layout.test.ts) checks table
 * BOXES via checkLayout — the boxes fit; the dots extend past
 * them (round orbit 1.15, long overhang 10%). This file checks
 * SEAT-DOT EDGES: every dot's full circle, at 390px-phone frame
 * widths, in the light venue (grand-hall) and the dark venue
 * (metropolitan-ballroom).
 *
 * The inset is a pure render mapping (plan-% -> frame-%), so the
 * stored layout, the 3D view and the editor's coordinates are
 * untouched; overlap is preserved exactly (the mapping is affine).
 * The zoom transform and the drag deltas account for it (see
 * zoomTransform2DInset + planScale in SeatMap).
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import {
  MAP_FRAME_INSET_PCT,
  SeatMap,
  zoomTransform2DInset,
} from "@/components/SeatMap";
import { zoomTransform2D } from "@/components/hall3d/geometry";
import {
  demoLayoutTables,
  layoutTablesForVenue,
} from "@/lib/shared/venue-layout";
import { DEFAULT_VENUES } from "@/features/seating";
import {
  longSeatDotPx,
  longSeatHitPx,
  longSeatSpacingPx,
  roundSeatSpacingPx,
  seatDotPx,
  seatHitPx,
  tableFootprint,
} from "@/features/seating";
import type { TableWithSeats } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

const WIDTHS = [560, 358, 326, 256]; // desktop, phone, 390px phone, 320px phone
const GRAND_HALL = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const METRO = DEFAULT_VENUES.find((v) => v.id === "metropolitan-ballroom")!;

/** Smallest frame-% clearance of any seat-dot edge, after the inset mapping. */
function minDotMarginPct(
  tables: TableWithSeats[],
  frameWidthPx: number,
  insetPct: number,
): number {
  const k = 1 - (2 * insetPct) / 100;
  const planW = frameWidthPx * k;
  let min = Infinity;
  for (const t of tables) {
    const fp = tableFootprint(t, planW);
    const x0 = insetPct + fp.x0 * k;
    const x1 = insetPct + fp.x1 * k;
    const y0 = insetPct + fp.y0 * k;
    const y1 = insetPct + fp.y1 * k;
    min = Math.min(min, x0, 100 - x1, y0, 100 - y1);
  }
  return min;
}

/** One dot radius, in frame-% — the margin the fix must guarantee. */
function oneDotRadiusPct(frameWidthPx: number): number {
  return (Math.max(seatDotPx(frameWidthPx), longSeatDotPx(frameWidthPx)) / 2 / frameWidthPx) * 100;
}

describe("D-C4b — every seat dot fits its frame at 390px", () => {
  it("the inset constant is one dot radius + margin (2.5% ≈ 8px at 324px)", () => {
    expect(MAP_FRAME_INSET_PCT).toBe(2.5);
  });

  it("light venue (grand-hall): every dot clears the frame by >= one dot radius", () => {
    const tables = demoLayoutTables();
    for (const w of WIDTHS) {
      const margin = minDotMarginPct(tables, w, MAP_FRAME_INSET_PCT);
      expect(margin, `min dot margin at ${w}px`).toBeGreaterThanOrEqual(
        oneDotRadiusPct(w),
      );
    }
  });

  it("dark venue (metropolitan-ballroom): every dot clears the frame by >= one dot radius", () => {
    const tables = layoutTablesForVenue(METRO);
    expect(tables.length).toBeGreaterThan(0);
    for (const w of WIDTHS) {
      const margin = minDotMarginPct(tables, w, MAP_FRAME_INSET_PCT);
      expect(margin, `min dot margin at ${w}px`).toBeGreaterThanOrEqual(
        oneDotRadiusPct(w),
      );
    }
  });

  it("the margin bar is real: without the inset the worst dot sits inside one radius (the old code fails this file)", () => {
    const tables = demoLayoutTables();
    for (const w of [326, 256]) {
      const margin = minDotMarginPct(tables, w, 0);
      expect(margin, `no-inset margin at ${w}px`).toBeLessThan(oneDotRadiusPct(w));
    }
  });

  it("the render applies the inset: the plan div carries inset 2.5%", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        {
          initialLang: "en",
          initialDict: dicts.en,
          children: React.createElement(SeatMap, {
            tables: demoLayoutTables(),
            theme: GRAND_HALL.theme,
            viewOnly3D: true,
          }),
        },
      ),
    );
    expect(html).toContain("seat-map-plan");
    expect(html).toContain(`inset:${MAP_FRAME_INSET_PCT}%`);
  });

  it("the zoom transform centres the table exactly with the inset applied", () => {
    const table = demoLayoutTables().find((t) => t.label === "T-03")!;
    for (const w of [324, 560]) {
      const h = w / (100 / 128);
      const t = zoomTransform2DInset(table, w, MAP_FRAME_INSET_PCT);
      const m = t.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/);
      expect(m, `transform parses: ${t}`).not.toBeNull();
      const [, tx, ty, s] = m!;
      const i = MAP_FRAME_INSET_PCT / 100;
      const planW = w * (1 - 2 * i);
      const planH = h * (1 - 2 * i);
      const pcx = (table.x / 100) * planW;
      const pcy = (table.y / 100) * planH;
      const fx = i * w + Number(tx) + Number(s) * pcx;
      const fy = i * h + Number(ty) + Number(s) * pcy;
      expect(fx, `zoomed centre x at ${w}px`).toBeCloseTo(w / 2, 0);
      expect(fy, `zoomed centre y at ${w}px`).toBeCloseTo(h / 2, 0);
    }
  });

  it("with no inset the zoom helper is exactly zoomTransform2D (row halls are unchanged)", () => {
    const table = demoLayoutTables()[0]!;
    for (const w of [324, 560]) {
      expect(zoomTransform2DInset(table, w, 0)).toBe(zoomTransform2D(table, w));
    }
  });

  it("S-24 survives the 5% shrink: hit areas stay smaller than the true (inset) seat spacing", () => {
    for (const w of WIDTHS) {
      expect(seatHitPx(w) / 2, `round hit half at ${w}px`).toBeLessThan(
        0.95 * roundSeatSpacingPx(w),
      );
      expect(longSeatHitPx(w) / 2, `long hit half at ${w}px`).toBeLessThan(
        0.95 * longSeatSpacingPx(w),
      );
    }
  });
});
