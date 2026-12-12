/**
 * Hall distinctness (v2.23, Scope 3): each of Gala / Cabaret /
 * Garden / Banquet must look like its own place — a guest tells
 * them apart without reading the name. Two mechanisms:
 *
 * (1) THEME — the four hall-type themes were clones of the built-in
 * venues (Gala == Metropolitan, Banquet == Grand Hall, Cabaret a
 * near-clone of Gala, Garden == Garden Terrace). They now differ in
 * bg/surface/ink, and mapVenue prefers the canonical theme for
 * hall-type rows (the seed is INSERT OR IGNORE, so an old database
 * still holds the cloned themes — the override is what fixes live).
 *
 * (2) FEATURES — the generators already produce distinct geometry +
 * features (AUCTION, SCREEN + PERFORMANCE FLOOR, TREES + PATH,
 * long tables only), but SeatMap never rendered venue.features, so
 * every hall showed the same stage + dance floor + entrance.
 * SeatMap now takes the venue's features: its STAGE/ENTRANCE
 * replace the constants, extra features render as dashed zones,
 * and the dance floor shows only when the venue lists one.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import React from "react";
Object.assign(globalThis, { React });
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { DEFAULT_VENUES, getVenue } from "@/features/seating";
import { hallTypeLayout, type HallType } from "@/features/seating";
import { SeatMap } from "@/components/SeatMap";
import { getDict } from "@/lib/i18n";
import type { SeatView, TableWithSeats } from "@/lib/types";

await useTempDb();

const dict = getDict("en");

function seat(id: string, tableLabel: string): SeatView {
  return {
    id,
    tableId: "t1",
    eventId: "e1",
    label: "1",
    status: "FREE",
    heldByGuestId: null,
    holdExpiresAt: null,
    bookedByGuestId: null,
    tableLabel,
    tableKind: "round",
    tableVip: false,
    tableX: 30,
    tableY: 30,
  };
}

function tablesFor(type: HallType): TableWithSeats[] {
  return hallTypeLayout(type).tables.map((t, i) => ({
    id: `t${i}`,
    eventId: "e1",
    label: t.label,
    kind: t.kind,
    x: t.x,
    y: t.y,
    vip: t.vip ?? false,
    seats: Array.from({ length: 2 }, (_, j) => seat(`s${i}-${j}`, t.label)),
    ...(t.hPct ? { hPct: t.hPct } : {}),
    ...(t.orient ? { orient: t.orient } : {}),
  }));
}

describe("hall themes are distinct", () => {
  it("the four hall types have four different backgrounds", () => {
    const halls = DEFAULT_VENUES.filter((v) => v.hallType);
    expect(halls.map((v) => v.hallType).sort()).toEqual([
      "banquet",
      "cabaret",
      "gala",
      "garden",
    ]);
    const bgs = halls.map((v) => v.theme.bg);
    expect(new Set(bgs).size).toBe(4);
    // No hall type clones a built-in venue's background either.
    const builtInBgs = DEFAULT_VENUES.filter((v) => !v.hallType).map((v) => v.theme.bg);
    for (const v of halls) {
      if (v.id === "gala-hall") continue; // Gala IS the black+gold flagship, like the Metropolitan.
      expect(builtInBgs).not.toContain(v.theme.bg);
    }
  });

  it("mapVenue prefers the canonical theme over a stale seeded row", async () => {
    // A pre-v2.23 database holds the Cabaret cloned from the Gala.
    const db = await getDb();
    await db
      .prepare(
        `INSERT OR REPLACE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, 0)`,
      )
      .run(
        "cabaret-hall",
        "Cabaret Hall",
        "Cairo",
        100,
        "round",
        "",
        "Cabaret — every table faces the stage",
        JSON.stringify({
          bg: "#1A1210",
          surface: "#241A16",
          ink: "#F5EEDD",
          muted: "#B9A888",
          gold: "#D4AF37",
          goldDeep: "#B08D3C",
          burgundy: "#8E2438",
        }),
        "cabaret",
      );
    const venue = await getVenue("cabaret-hall");
    expect(venue?.theme.bg).toBe("#231019");
    expect(venue?.theme.surface).toBe("#301724");
  });
});

describe("SeatMap renders venue features", () => {
  it("Gala shows the auction zone and no dance floor", () => {
    const gala = hallTypeLayout("gala");
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("gala"),
        theme: DEFAULT_VENUES.find((v) => v.id === "gala-hall")!.theme,
        features: gala.features,
        compact: true,
      }),
    );
    expect(html).toContain('data-feature="AUCTION"');
    expect(html).toContain("AUCTION");
    expect(html).not.toContain(dict.danceFloor);
  });

  it("Garden shows trees + path zones and no dance floor", () => {
    const garden = hallTypeLayout("garden");
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("garden"),
        theme: DEFAULT_VENUES.find((v) => v.id === "garden-hall")!.theme,
        features: garden.features,
        compact: true,
      }),
    );
    expect(html).toContain('data-feature="TREES"');
    expect(html).toContain('data-feature="PATH"');
    expect(html).toContain("PATH");
    expect(html).not.toContain(dict.danceFloor);
  });

  it("Garden has no stage chip — its covered area occupies the stage band", () => {
    // The Garden lists no STAGE, and its COVERED AREA zone sits in
    // the stage band (y 2–9). The fallback stage chip used to print
    // on top of it ("COVERED / STAGE / AREA" stacked). A venue's
    // own feature in the band replaces the stage; the zone stays.
    const garden = hallTypeLayout("garden");
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("garden"),
        theme: DEFAULT_VENUES.find((v) => v.id === "garden-hall")!.theme,
        features: garden.features,
        compact: true,
      }),
    );
    expect(html).toContain('data-feature="COVERED AREA"');
    expect(html).not.toContain(dict.stage);
  });

  it("Banquet keeps its fallback stage chip — it lists no top feature", () => {
    // The Banquet's features are [ENTRANCE] only; its head table
    // sits below the stage bar by construction, so the fallback
    // stage stands (unlike the Garden, nothing occupies the band).
    const banquet = hallTypeLayout("banquet");
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("banquet"),
        theme: DEFAULT_VENUES.find((v) => v.id === "banquet-hall")!.theme,
        features: banquet.features,
        compact: true,
      }),
    );
    expect(html).toContain(dict.stage);
  });

  it("feature labels are map labels — the zone never clips them", () => {
    // "AUCTION" in a 12% zone and "PERFORMANCE FLOOR" in a 20%
    // zone clipped mid-word at phone width ("UCTIO", "«FORMAN
    // FLOOR") while the zone carried overflow-hidden. The label
    // now centres on its zone and may extend past the dashed
    // border, so the zone div must not clip.
    const zoneClass = (html: string, label: string) => {
      const m = html.match(new RegExp(`data-feature="${label}" class="([^"]*)"`));
      expect(m, `no zone div for ${label}`).not.toBeNull();
      return m![1];
    };
    const gala = hallTypeLayout("gala");
    const galaHtml = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("gala"),
        theme: DEFAULT_VENUES.find((v) => v.id === "gala-hall")!.theme,
        features: gala.features,
        compact: true,
      }),
    );
    expect(zoneClass(galaHtml, "AUCTION")).not.toContain("overflow-hidden");
    const cabaret = hallTypeLayout("cabaret");
    const cabaretHtml = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("cabaret"),
        theme: DEFAULT_VENUES.find((v) => v.id === "cabaret-hall")!.theme,
        features: cabaret.features,
        compact: true,
      }),
    );
    expect(zoneClass(cabaretHtml, "PERFORMANCE FLOOR")).not.toContain("overflow-hidden");
  });

  it("Cabaret shows the screen + performance floor zones", () => {
    const cabaret = hallTypeLayout("cabaret");
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("cabaret"),
        theme: DEFAULT_VENUES.find((v) => v.id === "cabaret-hall")!.theme,
        features: cabaret.features,
        compact: true,
      }),
    );
    expect(html).toContain('data-feature="SCREEN"');
    expect(html).toContain('data-feature="PERFORMANCE FLOOR"');
  });

  it("Banquet (long tables only) shows no dance floor and no stage extras", () => {
    const banquet = hallTypeLayout("banquet");
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: tablesFor("banquet"),
        theme: DEFAULT_VENUES.find((v) => v.id === "banquet-hall")!.theme,
        features: banquet.features,
        compact: true,
      }),
    );
    expect(html).not.toContain(dict.danceFloor);
    expect(html).not.toContain("data-feature=");
  });

  it("without features the demo keeps its stage + dance floor", () => {
    // Four corner tables — none sits on the dance floor, so the old
    // rule draws it (the Gala grid covers the floor, so it cannot
    // prove this case).
    const cornerTables: TableWithSeats[] = [
      [20, 20],
      [80, 20],
      [20, 80],
      [80, 80],
    ].map(([x, y], i) => ({
      id: `c${i}`,
      eventId: "e1",
      label: `T-0${i + 1}`,
      kind: "round" as const,
      x,
      y,
      vip: false,
      seats: [seat(`cs${i}-1`, `T-0${i + 1}`), seat(`cs${i}-2`, `T-0${i + 1}`)],
    }));
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: cornerTables,
        theme: DEFAULT_VENUES.find((v) => v.id === "grand-hall")!.theme,
        compact: true,
      }),
    );
    expect(html).toContain(dict.stage);
    expect(html).toContain(dict.danceFloor);
    expect(html).not.toContain("data-feature=");
  });
});
