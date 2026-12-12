/**
 * v2.28 — description parsing: square/oval shapes, the chairs-phrase
 * binding to the kind it follows, and the long-table mirror rule
 * (a long-table hall gets no round tables, no dance floor, no VIPs).
 */
import { describe, expect, it } from "vitest";
import { parseVenueDescription } from "@/features/seating";

describe("square and oval tables", () => {
  it("parses square tables with their seat count", () => {
    const p = parseVenueDescription("2 square tables, 8 chairs each");
    expect(p.spec.squareTables).toBe(2);
    expect(p.spec.seatsPerSquare).toBe(8);
    expect(p.unparsed).toBe("");
  });

  it("parses oval tables", () => {
    const p = parseVenueDescription("3 oval tables, 10 chairs each, 4 round tables");
    expect(p.spec.ovalTables).toBe(3);
    expect(p.spec.seatsPerOval).toBe(10);
    expect(p.spec.roundTables).toBe(4);
  });

  it("parses the Arabic forms", () => {
    const p = parseVenueDescription("3 طاولة مربعة");
    expect(p.spec.squareTables).toBe(3);
    const q = parseVenueDescription("2 طاولة بيضاوية");
    expect(q.spec.ovalTables).toBe(2);
  });
});

describe("chairs phrases bind to the kind they follow", () => {
  it("'8 long tables, 10 chairs each' binds 10 to the long tables, not the rounds", () => {
    const p = parseVenueDescription("8 long tables, 10 chairs each, stage at the far end with a screen");
    expect(p.spec.longTables).toBe(8);
    expect(p.spec.seatsPerLong).toBe(10);
    // The generic round-seats scan must not steal the same phrase.
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.unparsed).toBe("");
    expect(p.spec.screen).toBe(true);
  });

  it("a chairs phrase after a square mention binds to the square", () => {
    const p = parseVenueDescription("4 square tables, 6 chairs each");
    expect(p.spec.seatsPerSquare).toBe(6);
    expect(p.spec.seatsPerRound).toBe(10);
  });
});

describe("the long-table mirror rule", () => {
  it("more than 4 long tables and no rounds: no rounds, no dance floor, no VIPs", () => {
    const p = parseVenueDescription("8 long tables, 10 chairs each");
    expect(p.spec.longTables).toBe(8);
    expect(p.spec.roundTables).toBe(0);
    expect(p.spec.danceFloor).toBe(false);
    expect(p.spec.vipTables).toBe(0);
  });

  it("an explicit dance floor still turns it on", () => {
    const p = parseVenueDescription("8 long tables, 10 chairs each, with a dance floor");
    expect(p.spec.roundTables).toBe(0);
    expect(p.spec.danceFloor).toBe(true);
  });

  it("4 or fewer long tables keep the standard hall's rounds", () => {
    const p = parseVenueDescription("4 long tables, 10 chairs each");
    expect(p.spec.longTables).toBe(4);
    expect(p.spec.roundTables).toBe(8);
  });
});

describe("VIP clamping", () => {
  it("the default 2 VIP tables shrink to the rounds that exist", () => {
    const p = parseVenueDescription("1 round table, 10 chairs");
    expect(p.spec.roundTables).toBe(1);
    expect(p.spec.vipTables).toBe(1);
  });

  it("an explicit VIP count that exceeds the rounds is left for the review screen", () => {
    const p = parseVenueDescription("3 VIP tables, 2 round tables");
    expect(p.spec.vipTables).toBe(3);
    expect(p.spec.roundTables).toBe(2);
  });
});
