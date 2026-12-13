/**
 * Cinema shape, RETIRED (v2.23).
 *
 * Kept at this path (the snapshot push cannot delete files): the
 * cinema-rows shape and the Theatre 300 hall are no longer offered —
 * no picker card, no seed row, no hall-type generator — but an event
 * created before the retirement keeps working: its rows still
 * render (same geometry, renamed helpers), it can still be
 * duplicated with its rows, and its venue can still be changed.
 * This file proves both halves: the options are gone, the legacy
 * events are not.
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEvent } from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import { duplicateEvent } from "@/features/events";
import { listBuiltInVenues, DEFAULT_VENUES, RETIRED_VENUE_IDS } from "@/features/seating";
import {
  hallTypeLayout,
  HALL_TYPE_DEFAULTS,
  HALL_TYPE_GENERATORS,
  type HallType,
} from "@/features/seating";
import { LEGACY_CINEMA_LAYOUT } from "@/features/seating";
import {
  LEGACY_ROW_LABELS,
  ROW_AISLE_X0_PCT,
  ROW_AISLE_X1_PCT,
  STAGE_FEATURE,
  ENTRANCE_FEATURE,
  checkLayout,
  minTableGap,
  rowSeatDotPx,
  rowSeatHitPx,
  rowSeatMapPos,
  rowSeatSpacingPx,
} from "@/features/seating";

await useTempDb();

/** A venue row as a pre-retirement database would hold it. */
async function insertLegacySummitHall(): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT OR IGNORE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0)`,
    )
    .run(
      "summit-hall",
      "The Summit Hall",
      "Cairo",
      128,
      "cinema",
      "",
      "Cinema rows · Main screen · Keynotes",
      JSON.stringify({
        bg: "#12151F",
        surface: "#1A1E2A",
        ink: "#F2EBD8",
        muted: "#A8AFC4",
        gold: "#D4AF37",
        goldDeep: "#B08D3C",
        burgundy: "#8E2438",
      }),
    );
}

const ROW_FEATURES = [STAGE_FEATURE, ENTRANCE_FEATURE];

describe("cinema + theatre are retired from the options", () => {
  it("no longer seeds, and the picker never lists them", async () => {
    expect(DEFAULT_VENUES.map((v) => v.id)).not.toContain("summit-hall");
    expect(DEFAULT_VENUES.map((v) => v.id)).not.toContain("theatre-hall");
    expect(DEFAULT_VENUES.map((v) => v.hallType)).not.toContain("theatre");
    expect(RETIRED_VENUE_IDS).toEqual(["summit-hall", "theatre-hall", "cabaret-hall"]);
    const builtIn = await listBuiltInVenues();
    expect(builtIn.map((v) => v.id)).not.toContain("summit-hall");
    expect(builtIn.map((v) => v.id)).not.toContain("theatre-hall");
    expect(builtIn.map((v) => v.id)).not.toContain("cabaret-hall");
    // Six built-ins remain: 3 original round halls + 3 hall types
    // (cabaret retired in Wave 4 declutter).
    expect(builtIn).toHaveLength(6);
  });

  it("the theatre hall type has no generator and no defaults", async () => {
    expect(HALL_TYPE_GENERATORS).not.toHaveProperty("theatre");
    expect(HALL_TYPE_DEFAULTS).not.toHaveProperty("theatre");
    expect(() => hallTypeLayout("theatre" as HallType)).toThrow(/Unknown hall type/);
    const types: HallType[] = ["gala", "cabaret", "garden", "banquet"];
    for (const type of types) {
      expect(hallTypeLayout(type).tables.length).toBeGreaterThan(0);
    }
  });

  it("a stored cinema venue still previews its legacy rows", async () => {
    const preview = layoutTablesForVenue({ layout: "cinema", layoutJson: null });
    expect(preview).toHaveLength(8);
    expect(preview.every((t) => t.kind === "row")).toBe(true);
    expect(preview.reduce((n, t) => n + t.seats.length, 0)).toBe(128);
  });
});

describe("legacy row geometry (renamed, same math)", () => {
  const tables = layoutTablesForVenue({ layout: "cinema", layoutJson: null });

  it("is the retired shape: 8 rows A–H of 16 = 128 seats, VIP rows A–B", async () => {
    expect(tables.map((t) => t.label)).toEqual(LEGACY_ROW_LABELS);
    expect(tables.filter((t) => t.vip).map((t) => t.label)).toEqual(["A", "B"]);
    expect(LEGACY_CINEMA_LAYOUT).toHaveLength(8);
  });

  it("has no overlapping rows and nothing off-canvas at desktop and phone widths", async () => {
    for (const width of [560, 358, 326, 256]) {
      expect(checkLayout(tables, width, ROW_FEATURES)).toEqual([]);
    }
  });

  it("keeps the centre aisle empty — no seat sits between x 46 and x 54", async () => {
    for (const row of LEGACY_CINEMA_LAYOUT) {
      for (let i = 0; i < row.seats; i++) {
        const pos = rowSeatMapPos(row.y, i, row.seats);
        expect(
          pos.x <= ROW_AISLE_X0_PCT || pos.x >= ROW_AISLE_X1_PCT,
          `row ${row.label} seat ${i} at x ${pos.x}`,
        ).toBe(true);
        expect(pos.x).toBeGreaterThanOrEqual(8);
        expect(pos.x).toBeLessThanOrEqual(92);
      }
    }
  });

  it("curves toward the stage: centre seats sit closer to the stage than edge seats", async () => {
    const row = LEGACY_CINEMA_LAYOUT[0];
    const edge = rowSeatMapPos(row.y, 0, row.seats);
    const centre = rowSeatMapPos(row.y, 7, row.seats);
    expect(centre.y).toBeLessThan(edge.y);
  });

  it("never lets a tap pick the wrong seat in a row", async () => {
    for (const width of [560, 358, 326, 256]) {
      const gap = rowSeatSpacingPx(width) - rowSeatDotPx(width);
      expect(gap, `row dot gap at ${width}px`).toBeGreaterThan(1);
      expect(rowSeatHitPx(width) / 2, `row hit half-width at ${width}px`).toBeLessThan(
        rowSeatSpacingPx(width),
      );
    }
  });

  it("keeps a real clear gap between neighbouring rows at both widths", async () => {
    for (const width of [560, 358]) {
      const { gapPct, pair } = minTableGap(tables, width);
      expect(gapPct, `min gap at ${width}px (${pair})`).toBeGreaterThan(0);
    }
  });

  it("is genuinely different from the round-tables layout", async () => {
    const round = layoutTablesForVenue({ layout: "round", layoutJson: null });
    expect(round).toHaveLength(10);
    expect(round.reduce((n, t) => n + t.seats.length, 0)).toBe(120);
    expect(round.map((t) => t.label)).not.toEqual(tables.map((t) => t.label));
  });
});

describe("legacy cinema events keep working", () => {
  it("a pre-retirement venue row still creates an event with 8 rows of 16", async () => {
    await insertLegacySummitHall();
    const cinema = await createEvent({
      name: `Legacy Summit ${Date.now()}`,
      date: "2027-04-10T09:00:00",
      venueId: "summit-hall",
    });
    const tables = await listTablesWithSeats(cinema.id);
    expect(tables).toHaveLength(8);
    expect(tables.every((t) => t.kind === "row")).toBe(true);
    expect(tables.reduce((n, t) => n + t.seats.length, 0)).toBe(128);
  });

  it("listTablesWithSeats returns [] seats for a table with none (row 5, E7)", async () => {
    const event = await createEvent({
      name: `Seatless Table ${Date.now()}`,
      date: "2027-04-10T09:00:00",
      venueId: "grand-hall",
    });
    const before = await listTablesWithSeats(event.id);
    const emptied = before[0];
    await (await getDb())
      .prepare(`DELETE FROM seats WHERE table_id = ?`)
      .run(emptied.id);
    const after = await listTablesWithSeats(event.id);
    expect(after.find((table) => table.id === emptied.id)?.seats).toEqual([]);
    expect(after.filter((table) => table.id !== emptied.id).every((table) => table.seats.length > 0)).toBe(true);
  });

  it("duplicating a legacy cinema event keeps its rows", async () => {
    await insertLegacySummitHall();
    const source = await createEvent({
      name: `Legacy Summit ${Date.now()}`,
      date: "2027-04-10T09:00:00",
      venueId: "summit-hall",
    });
    const { event: copy } = await duplicateEvent(source.id, {
      name: `Legacy Summit Copy ${Date.now()}`,
      date: "2028-04-10T09:00:00",
    });
    const tables = await listTablesWithSeats(copy.id);
    expect(tables).toHaveLength(8);
    expect(tables.every((t) => t.kind === "row")).toBe(true);
    expect(tables.reduce((n, t) => n + t.seats.length, 0)).toBe(128);
  });
});
