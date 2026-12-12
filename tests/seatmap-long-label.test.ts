/**
 * F31 (frontend round): long-table labels used to render BELOW the
 * slab (top-full) — for the outer long tables (T-09/T-10, y 61 + 21%
 * half-height) the label sat at the map's bottom edge, and when one
 * was zoomed the label fell off the frame entirely (the zoom centres
 * the table, so anything below it clips). A horizontal long table's
 * below-label also crowded the ENTRANCE strip. Labels now render
 * INSIDE the slab — vertical (writing-mode) down a vertical slab,
 * horizontal on a horizontal slab — so they can never sit outside
 * the frame, in any zoom state, at any width.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import React from "react";

// S-16: this file renders SeatMap bare (no <LanguageProvider>);
// useLang falls back to the REGISTERED English dict, and this
// side-effect import is what registers it (the server module
// registers both languages at import). Test-only: production renders
// always go through the provider in layout.tsx.
import "@/lib/i18n";
Object.assign(globalThis, { React });
import { SeatMap } from "@/components/SeatMap";
import { DEFAULT_VENUES } from "@/features/seating";
import type { SeatView, TableWithSeats } from "@/lib/types";

const GRAND = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!.theme;

function seat(id: string): SeatView {
  return {
    id,
    tableId: "t-long",
    eventId: "e1",
    label: "1",
    status: "FREE",
    heldByGuestId: null,
    holdExpiresAt: null,
    bookedByGuestId: null,
    tableLabel: "T-09",
    tableKind: "long",
    tableVip: false,
    tableX: 6.5,
    tableY: 61,
  };
}

function longTable(over: Partial<TableWithSeats>): TableWithSeats {
  return {
    id: "t-long",
    eventId: "e1",
    label: "T-09",
    kind: "long",
    x: 6.5,
    y: 61,
    vip: false,
    seats: Array.from({ length: 4 }, (_, i) => seat(`s${i}`)),
    ...over,
  };
}

describe("F31 — long-table labels live inside the slab", () => {
  it("a vertical long table's label renders inside its box, never top-full", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [longTable({})],
        theme: GRAND,
        compact: true,
      }),
    );
    expect(html).toContain("T-09");
    // No below-table label anywhere in the render.
    expect(html).not.toContain("top-full");
    // The label span carries the vertical writing mode.
    expect(html).toContain("writing-mode:vertical-rl");
  });

  it("a horizontal long table's label renders inside its box, horizontal", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [longTable({ orient: "h", y: 89, x: 50 })],
        theme: GRAND,
        compact: true,
      }),
    );
    expect(html).toContain("T-09");
    expect(html).not.toContain("top-full");
    expect(html).not.toContain("writing-mode:vertical-rl");
  });
});
