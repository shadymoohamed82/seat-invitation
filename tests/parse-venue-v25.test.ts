/**
 * Arabic venue descriptions (v2.5, B): "كل" as each table, "ورقص"
 * as a dance-floor mention that a later "بدون دانس فلور" cancels,
 * "chairs" understood, and assumed fields reported for the review
 * screen instead of silently defaulted.
 */
import { describe, expect, it } from "vitest";
import {
  assumedFields,
  parseVenueDescription,
} from "@/features/seating";

describe("Arabic venue descriptions, v2.5", () => {
  it("'كل طاولة ٨ كراسي' is 8 seats per table — 'كل' is not unused", async () => {
    const parsed = parseVenueDescription("١٠ طاولات كل طاولة ٨ كراسي");
    expect(parsed.spec.roundTables).toBe(10);
    expect(parsed.spec.seatsPerRound).toBe(8);
    expect(parsed.understood.seatsPerRound).toBe(true);
    expect(parsed.unparsed).not.toMatch(/كل/);
  });

  it("'ورقص' is understood as dancing — and 'بدون دانس فلور' cancels it", async () => {
    const withDance = parseVenueDescription("١٠ طاولات ورقص");
    expect(withDance.spec.danceFloor).toBe(true);
    expect(withDance.understood.danceFloor).toBe(true);
    expect(withDance.unparsed).not.toMatch(/رقص/);
    const cancelled = parseVenueDescription("١٠ طاولات ورقص وبدون دانس فلور");
    expect(cancelled.spec.danceFloor).toBe(false);
    expect(cancelled.understood.danceFloor).toBe(true);
  });

  it("'12 tables of 8 chairs' understands chairs — nothing unused", async () => {
    const parsed = parseVenueDescription("12 tables of 8 chairs");
    expect(parsed.spec.roundTables).toBe(12);
    expect(parsed.spec.seatsPerRound).toBe(8);
    expect(parsed.unparsed).toBe("");
  });

  it("'٥ طاولات و٢ طاولة طويلة' reports the assumed fields — no silent defaults", async () => {
    const parsed = parseVenueDescription("٥ طاولات و٢ طاولة طويلة");
    expect(parsed.spec.roundTables).toBe(5);
    expect(parsed.spec.longTables).toBe(2);
    expect(parsed.understood.roundTables).toBe(true);
    expect(parsed.understood.longTables).toBe(true);
    const assumed = assumedFields(parsed);
    expect(assumed).toContain("seatsPerRound");
    expect(assumed).toContain("seatsPerLong");
    expect(assumed).toContain("vipTables");
    expect(assumed).toContain("danceFloor");
    expect(assumed).not.toContain("roundTables");
    expect(assumed).not.toContain("longTables");
  });

  it("a fully described hall assumes nothing", async () => {
    const parsed = parseVenueDescription(
      "10 round tables of 8, 2 long tables of 20, 2 VIP tables, no dance floor",
    );
    expect(assumedFields(parsed)).toEqual([]);
  });
});
