/**
 * v2.6 (P1-1) — the parser understands real rooms: word numbers to
 * twenty (EN+AR), table groups (mixed sizes), head table, stage
 * position/size, screen, auction area, entrance position, the
 * contradiction flag, and the capacity-vs-guests line.
 */
import { describe, expect, it } from "vitest";
import {
  assumedFields,
  capacityNoteFor,
  hallSpecSeatTotal,
  parseVenueDescription,
} from "@/features/seating";
import { generateLayout as gen } from "@/features/seating";

describe("word numbers to twenty", () => {
  it("twelve tables of ten, in English", async () => {
    const p = parseVenueDescription("Twelve tables of ten");
    expect(p.spec.roundTables).toBe(12);
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.understood.roundTables).toBe(true);
  });

  it("twenty tables in Arabic, Egyptian dialect", async () => {
    const p = parseVenueDescription("عشرين طاولة");
    expect(p.spec.roundTables).toBe(20);
  });

  it("اتناشر طاولة (Egyptian twelve)", async () => {
    const p = parseVenueDescription("اتناشر طاولة");
    expect(p.spec.roundTables).toBe(12);
  });

  it("fifteen tables of eight in Arabic words", async () => {
    const p = parseVenueDescription("خمسة عشر طاولة كل واحدة ٨ كراسي");
    expect(p.spec.roundTables).toBe(15);
    expect(p.spec.seatsPerRound).toBe(8);
  });
});

describe("table groups (mixed sizes)", () => {
  it("six tables of 8 and four of 10 becomes two groups", async () => {
    const p = parseVenueDescription("Six tables of 8 and four tables of 10");
    expect(p.spec.tableGroups).toEqual([
      { count: 6, seats: 8 },
      { count: 4, seats: 10 },
    ]);
    expect(p.spec.roundTables).toBe(10);
    expect(hallSpecSeatTotal(p.spec)).toBe(6 * 8 + 4 * 10);
    // Two groups are not a contradiction — the flag must stay silent.
    expect(p.contradictions).toEqual([]);
    expect(p.unparsed).toBe("");
    // The generator draws the groups — 10 tables, two sizes.
    const layout = gen(p.spec);
    expect(layout.tables.filter((t) => t.kind === "round")).toHaveLength(10);
    expect(layout.tables.filter((t) => t.seats === 8)).toHaveLength(6);
    expect(layout.tables.filter((t) => t.seats === 10)).toHaveLength(4);
  });

  // v2.6.1: Arabic groups used to vanish silently — the first group
  // was dropped, the second became the (wrong) scalar spec, and a
  // "you said 6, then 4" contradiction misdescribed two groups as a
  // correction. All five Arabic phrasings must parse into groups.
  it("Arabic digit groups: 6 طاولات 8 و 4 طاولات 10", async () => {
    const p = parseVenueDescription("6 طاولات 8 و 4 طاولات 10");
    expect(p.spec.tableGroups).toEqual([
      { count: 6, seats: 8 },
      { count: 4, seats: 10 },
    ]);
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(8);
    expect(hallSpecSeatTotal(p.spec)).toBe(6 * 8 + 4 * 10);
    expect(p.contradictions).toEqual([]);
    expect(p.unparsed).toBe("");
    const layout = gen(p.spec);
    expect(layout.tables.filter((t) => t.kind === "round")).toHaveLength(10);
    expect(layout.tables.filter((t) => t.seats === 8)).toHaveLength(6);
    expect(layout.tables.filter((t) => t.seats === 10)).toHaveLength(4);
  });

  it("Arabic word groups with attached و: ست طاولات ٨ واربع طاولات ١٠", async () => {
    const p = parseVenueDescription("ست طاولات ٨ واربع طاولات ١٠");
    expect(p.spec.tableGroups).toEqual([
      { count: 6, seats: 8 },
      { count: 4, seats: 10 },
    ]);
    expect(p.spec.roundTables).toBe(10);
    expect(p.contradictions).toEqual([]);
    expect(p.unparsed).toBe("");
  });

  it("Arabic-Indic digit groups: ٦ طاولات ٨ و ٤ طاولات ١٠", async () => {
    const p = parseVenueDescription("٦ طاولات ٨ و ٤ طاولات ١٠");
    expect(p.spec.tableGroups).toEqual([
      { count: 6, seats: 8 },
      { count: 4, seats: 10 },
    ]);
    expect(p.spec.roundTables).toBe(10);
    expect(p.contradictions).toEqual([]);
    expect(p.unparsed).toBe("");
  });

  it("Egyptian dialect groups: عندي ٦ ترابيزات ٨ و ٤ ترابيزات ١٠", async () => {
    const p = parseVenueDescription("عندي ٦ ترابيزات ٨ و ٤ ترابيزات ١٠");
    expect(p.spec.tableGroups).toEqual([
      { count: 6, seats: 8 },
      { count: 4, seats: 10 },
    ]);
    expect(p.spec.roundTables).toBe(10);
    expect(p.contradictions).toEqual([]);
    expect(p.unparsed).toBe("");
  });

  it("Arabic word-number groups with seat words: ستة طاولات ثمانية مقاعد وأربعة طاولات عشرة مقاعد", async () => {
    const p = parseVenueDescription("ستة طاولات ثمانية مقاعد وأربعة طاولات عشرة مقاعد");
    expect(p.spec.tableGroups).toEqual([
      { count: 6, seats: 8 },
      { count: 4, seats: 10 },
    ]);
    expect(p.spec.roundTables).toBe(10);
    expect(p.contradictions).toEqual([]);
    expect(p.unparsed).toBe("");
  });

  it("a half-parsed group surfaces in unparsed instead of vanishing", async () => {
    const p = parseVenueDescription("6 طاولة 8 و طاولة 10");
    expect(p.spec.tableGroups).toBeUndefined();
    // The understood half still counts (6 tables of 8) …
    expect(p.spec.roundTables).toBe(6);
    expect(p.spec.seatsPerRound).toBe(8);
    // … and the half with no count is flagged, never dropped.
    expect(p.unparsed).toContain("طاولة");
  });

  it("one Arabic group still sets the seats: 10 طاولات 8", async () => {
    const p = parseVenueDescription("10 طاولات 8");
    expect(p.spec.tableGroups).toBeUndefined();
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(8);
    expect(p.unparsed).toBe("");
  });

  it("a correction is NOT two groups — the last number wins, and it is flagged", async () => {
    const p = parseVenueDescription("10 tables of 8, actually 12 tables of 10");
    expect(p.spec.tableGroups).toBeUndefined();
    expect(p.spec.roundTables).toBe(12);
    expect(p.contradictions.length).toBeGreaterThan(0);
    expect(p.contradictions[0]).toContain("10");
    expect(p.contradictions[0]).toContain("12");
  });
});

describe("room features as spec fields", () => {
  it("head table at the front draws a long table first", async () => {
    const p = parseVenueDescription("10 round tables of 10, head table of 12 at the front");
    expect(p.spec.headTable).toBe(true);
    expect(p.spec.headTableSeats).toBe(12);
    expect(p.understood.headTable).toBe(true);
    const layout = gen(p.spec);
    expect(layout.tables[0].kind).toBe("long");
    expect(layout.tables[0].displayName).toBe("Head Table");
    expect(layout.tables[0].seats).toBe(12);
  });

  it("stage position, screen, auction area, entrance position", async () => {
    const p = parseVenueDescription(
      "12 round tables of 10, a large stage on the left, a screen, an auction area, entrance on the right",
    );
    expect(p.spec.stagePosition).toBe("left");
    expect(p.spec.stageSize).toBe("large");
    expect(p.spec.screen).toBe(true);
    expect(p.spec.auctionArea).toBe(true);
    expect(p.spec.entrancePosition).toBe("right");
    expect(p.understood.stagePosition).toBe(true);
    expect(p.understood.screen).toBe(true);
    expect(p.understood.auctionArea).toBe(true);
    expect(p.understood.entrancePosition).toBe(true);
  });

  it("a bare stage mention does not change the spec", async () => {
    const p = parseVenueDescription("a cozy hall with warm lights and a large stage");
    expect(p.spec.stagePosition).toBeUndefined();
    expect(p.stageMentioned).toBe(true);
  });

  it("unsupported features are named honestly, not drawn", async () => {
    const p = parseVenueDescription("10 round tables, two rooms");
    expect(p.unsupported.length).toBeGreaterThan(0);
    expect(p.unsupported[0]).toContain("two rooms");
    const q = parseVenueDescription("8 round tables, outdoor under the trees");
    expect(q.unsupported[0]).toContain("outdoor");
  });
});

describe("capacity vs guests", () => {
  it("200 guests against 120 seats warns on the review screen", async () => {
    const p = parseVenueDescription("12 round tables of 10, 200 guests");
    expect(p.guestCount).toBe(200);
    expect(p.capacityNote).toContain("120");
    expect(p.capacityNote).toContain("200");
    expect(capacityNoteFor(p.spec, 200)).toBe(p.capacityNote);
  });

  it("a matching guest count warns about nothing", async () => {
    const p = parseVenueDescription("12 round tables of 10, 120 guests");
    expect(p.capacityNote).toBeNull();
  });

  it("assumedFields still lists only the six scalar fields", async () => {
    const p = parseVenueDescription("10 round tables of 8, 2 long tables of 20, 2 VIP tables, no dance floor");
    expect(assumedFields(p)).toEqual([]);
  });
});
