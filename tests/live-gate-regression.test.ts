/**
 * v2.6 live regression — the banquet hall passed every unit test and
 * failed LIVE: its head table sat on the stage bar, and the generator
 * gated itself against a feature list WITHOUT the stage while the
 * creation path re-validated the stored layout against the DEFAULT
 * features (stage included). These tests exercise the exact live
 * paths — createEventWithHostSecret for every hall-type venue, and
 * the full custom-venue path for a parser head-table hall — so a
 * generator/creation gate disagreement can never ship again.
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEventWithHostSecret } from "@/features/events";
import { createCustomVenue, ensureVenues, getVenue, __resetVenueSeedForTests } from "@/features/seating";
import { generateLayout, validateHallSpec } from "@/features/seating";
import { parseVenueDescription, type HallSpec } from "@/features/seating";
import { tableFootprint } from "@/features/seating";
import { DEFAULT_VENUES } from "@/features/seating";

await useTempDb();

describe("creation-path gate (live regression)", () => {
  it("every hall-type venue creates an event — including banquet", async () => {
    await ensureVenues();
    for (const v of DEFAULT_VENUES.filter((x) => x.hallType)) {
      const venue = await getVenue(v.id);
      expect(venue?.layoutJson?.length).toBeGreaterThan(0);
      const { event } = await createEventWithHostSecret({
        name: `Live gate ${v.id}`,
        date: "2027-05-01T19:00:00",
        venueId: v.id,
      });
      expect(event.id).toBeTruthy();
    }
  });

  it("a parser head-table hall survives the full custom path", async () => {
    const parsed = parseVenueDescription(
      "10 round tables of 10, head table of 12 at the front",
    );
    expect(parsed.spec.headTable).toBe(true);
    const layout = generateLayout(parsed.spec);
    const venue = await createCustomVenue({
      name: "Head Table Hall",
      layout: layout.tables,
      theme: {
        bg: "#FAF6EF",
        surface: "#FFFDF8",
        ink: "#3B2A1E",
        muted: "#6B543F",
        gold: "#C9A227",
        goldDeep: "#B08D3C",
        burgundy: "#6D1A2D",
      },
    });
    const { event } = await createEventWithHostSecret({
      name: "Head Table Live",
      date: "2027-05-01T19:00:00",
      venueId: venue.id,
    });
    expect(event.id).toBeTruthy();
  });

  it("a head table clears the stage bar at every rendered width", async () => {
    const layout = generateLayout({
      roundTables: 10,
      seatsPerRound: 10,
      longTables: 0,
      seatsPerLong: 10,
      vipTables: 0,
      headTable: true,
      headTableSeats: 12,
      danceFloor: false,
      stagePosition: "front",
      stageSize: "large",
      screen: false,
      auctionArea: false,
      entrancePosition: "centre",
    } as never);
    const head = layout.tables[0];
    expect(head.displayName).toBe("Head Table");
    for (const w of [560, 358, 326, 256]) {
      // Stage bar ends at y 9 — the head table's footprint must start below it.
      expect(tableFootprint(head, w).y0).toBeGreaterThan(9);
    }
  });

  it("a head table fits 20 round tables and refuses 21 with a reason", async () => {
    const base: HallSpec = {
      roundTables: 0,
      seatsPerRound: 10,
      longTables: 0,
      seatsPerLong: 10,
      vipTables: 0,
      danceFloor: false,
      tableGroups: null,
      headTable: true,
      headTableSeats: 12,
      stagePosition: "front",
      stageSize: "large",
      screen: false,
      auctionArea: false,
      entrancePosition: "centre",
    };
    await generateLayout({ ...base, roundTables: 20 });
    expect(validateHallSpec({ ...base, roundTables: 21 })).toContain(
      "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
    );
    expect(() => generateLayout({ ...base, roundTables: 21 })).toThrowError(/20 round tables at most/);
  });

  it("ensureVenues refreshes a stale hall-type row — and never touches a custom row", async () => {
    await ensureVenues();
    // Corrupt the stored banquet map the way the first v2.6 deploy
    // left it (head table at y 13, on the stage bar).
    const stale = (await getVenue("banquet-hall"))!.layoutJson!;
    const corrupted = stale.map((t) =>
      t.displayName === "Head Table" ? { ...t, y: 13 } : t,
    );
    await (await getDb()).prepare(`UPDATE venues SET layout_json = ? WHERE id = 'banquet-hall'`)
      .run(JSON.stringify(corrupted));
    // Read the RAW row: await getVenue() re-seeds first, which would
    // refresh the corruption away before we can assert it stuck.
    const rawStale = await (await getDb()).prepare(`SELECT layout_json FROM venues WHERE id = 'banquet-hall'`)
      .get() as { layout_json: string };
    expect(
      (JSON.parse(rawStale.layout_json) as Array<{ y: number }>)[0].y,
    ).toBe(13);
    // A custom venue must survive the seed untouched.
    const custom = await createCustomVenue({
      name: "Untouched Custom",
      layout: generateLayout({
        roundTables: 4,
        seatsPerRound: 8,
        longTables: 0,
        seatsPerLong: 10,
        vipTables: 0,
        danceFloor: false,
        tableGroups: null,
        headTable: false,
        stagePosition: "front",
        stageSize: "large",
        screen: false,
        auctionArea: false,
        entrancePosition: "centre",
      } as never).tables,
      theme: {
        bg: "#FAF6EF",
        surface: "#FFFDF8",
        ink: "#3B2A1E",
        muted: "#6B543F",
        gold: "#C9A227",
        goldDeep: "#B08D3C",
        burgundy: "#6D1A2D",
      },
    });
    const customBefore = JSON.stringify((await getVenue(custom.id))!.layoutJson);
    __resetVenueSeedForTests(); // fresh deploy
    await ensureVenues();
    // The stale banquet map is refreshed to the current generator.
    const refreshed = (await getVenue("banquet-hall"))!.layoutJson!;
    expect(refreshed[0].y).toBe(17);
    expect(refreshed[0].displayName).toBe("Head Table");
    // The custom row is byte-identical.
    expect(JSON.stringify((await getVenue(custom.id))!.layoutJson)).toBe(customBefore);
  });
});
