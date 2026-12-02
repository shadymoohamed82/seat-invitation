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
import { createEventWithHostSecret } from "@/lib/events";
import { createCustomVenue, ensureVenues, getVenue } from "@/lib/venues";
import { generateLayout, validateHallSpec } from "@/lib/custom-venue";
import { parseVenueDescription } from "@/lib/parse-venue";
import { tableFootprint } from "@/lib/layout";
import { DEFAULT_VENUES } from "@/lib/venues";

useTempDb();

describe("creation-path gate (live regression)", () => {
  it("every hall-type venue creates an event — including banquet", () => {
    ensureVenues();
    for (const v of DEFAULT_VENUES.filter((x) => x.hallType)) {
      const venue = getVenue(v.id);
      expect(venue?.layoutJson?.length).toBeGreaterThan(0);
      const { event } = createEventWithHostSecret({
        name: `Live gate ${v.id}`,
        date: "2027-05-01T19:00:00",
        venueId: v.id,
      });
      expect(event.id).toBeTruthy();
    }
  });

  it("a parser head-table hall survives the full custom path", () => {
    const parsed = parseVenueDescription(
      "10 round tables of 10, head table of 12 at the front",
    );
    expect(parsed.spec.headTable).toBe(true);
    const layout = generateLayout(parsed.spec);
    const venue = createCustomVenue({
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
    const { event } = createEventWithHostSecret({
      name: "Head Table Live",
      date: "2027-05-01T19:00:00",
      venueId: venue.id,
    });
    expect(event.id).toBeTruthy();
  });

  it("a head table clears the stage bar at every rendered width", () => {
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

  it("a head table fits 20 round tables and refuses 21 with a reason", () => {
    const base = {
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
    } as never;
    expect(() => generateLayout({ ...base, roundTables: 20 })).not.toThrow();
    expect(validateHallSpec({ ...base, roundTables: 21 })).toContain(
      "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
    );
    expect(() => generateLayout({ ...base, roundTables: 21 })).toThrowError(/20 round tables at most/);
  });
});
