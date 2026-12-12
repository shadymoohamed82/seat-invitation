/**
 * Venue-description parser tests (v2.3, §1.2) — every pattern in the
 * plan, in EN and AR, plus the honesty rules: defaults are marked
 * assumed, unparsed text comes back, the 500-char cap, contradictions
 * (last wins), and "200 guests" alone invents no tables.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_HALL_SPEC,
  parseVenueDescription,
} from "@/features/seating";
import { validateHallSpec } from "@/features/seating";

describe("English patterns", () => {
  it("parses '10 round tables of 10'", async () => {
    const p = parseVenueDescription("10 round tables of 10");
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.understood.roundTables).toBe(true);
    expect(p.understood.seatsPerRound).toBe(true);
    expect(p.unparsed).toBe("");
  });

  it("parses '10 round tables' — seats stay the assumed default, no long tables assumed", async () => {
    const p = parseVenueDescription("10 round tables");
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.understood.seatsPerRound).toBe(false);
    expect(p.spec.longTables).toBe(0);
    expect(p.understood.longTables).toBe(false);
  });

  it("parses '12 tables, 10 seats each'", async () => {
    const p = parseVenueDescription("12 tables, 10 seats each");
    expect(p.spec.roundTables).toBe(12);
    expect(p.spec.seatsPerRound).toBe(10);
  });

  it("parses '10 tables of 8'", async () => {
    const p = parseVenueDescription("10 tables of 8");
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(8);
  });

  it("parses '12 tables 10 chairs' — the bare number is per-table seats", async () => {
    const p = parseVenueDescription("12 tables 10 chairs");
    expect(p.spec.roundTables).toBe(12);
    expect(p.spec.seatsPerRound).toBe(10);
  });

  it("parses '2 long tables of 20'", async () => {
    const p = parseVenueDescription("2 long tables of 20");
    expect(p.spec.longTables).toBe(2);
    expect(p.spec.seatsPerLong).toBe(20);
    expect(p.understood.longTables).toBe(true);
    expect(p.understood.seatsPerLong).toBe(true);
  });

  it("parses '1 long table' — seats stay the assumed default", async () => {
    const p = parseVenueDescription("1 long table");
    expect(p.spec.longTables).toBe(1);
    expect(p.spec.seatsPerLong).toBe(20);
    expect(p.understood.seatsPerLong).toBe(false);
  });

  it("parses 'a long table' as one long table", async () => {
    const p = parseVenueDescription("a long table on the side");
    expect(p.spec.longTables).toBe(1);
  });

  it("parses VIP counts: '2 VIP tables', 'first two tables VIP', 'first table VIP'", async () => {
    expect(parseVenueDescription("10 tables, 2 VIP tables").spec.vipTables).toBe(2);
    expect(parseVenueDescription("first two tables VIP").spec.vipTables).toBe(2);
    expect(parseVenueDescription("first table VIP").spec.vipTables).toBe(1);
    expect(parseVenueDescription("10 tables, 2 tables VIP").spec.vipTables).toBe(2);
  });

  it("a VIP count is not a table total", async () => {
    const p = parseVenueDescription("2 tables VIP");
    expect(p.spec.vipTables).toBe(2);
    // Total round tables were never named — the default stands, assumed.
    expect(p.spec.roundTables).toBe(DEFAULT_HALL_SPEC.roundTables);
    expect(p.understood.roundTables).toBe(false);
  });

  it("parses 'no dance floor'", async () => {
    const p = parseVenueDescription("10 tables, no dance floor");
    expect(p.spec.danceFloor).toBe(false);
    expect(p.understood.danceFloor).toBe(true);
    expect(parseVenueDescription("10 tables, without a dance floor").spec.danceFloor).toBe(false);
  });

  it("recognises the stage as a word, without acting on it", async () => {
    const p = parseVenueDescription("10 tables, stage at the far end");
    expect(p.stageMentioned).toBe(true);
    expect(p.spec.danceFloor).toBe(true);
  });

  it("'200 guests' alone invents nothing", async () => {
    const p = parseVenueDescription("200 guests");
    expect(p.guestCount).toBe(200);
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
    expect(Object.values(p.understood).every((v) => v === false)).toBe(true);
  });

  it("a guest count rides along with a real spec", async () => {
    const p = parseVenueDescription("10 round tables of 10 for 200 guests");
    expect(p.guestCount).toBe(200);
    expect(p.spec.roundTables).toBe(10);
  });

  it("rows of chairs parse as nothing — the words come back as unparsed, never a suggestion", async () => {
    const p = parseVenueDescription("rows of chairs for 100 people");
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
    expect(p.unparsed).toContain("rows");
    expect(parseVenueDescription("cinema rows").unparsed).toContain("cinema");
  });

  it("contradictions: the last number for a field wins", async () => {
    const p = parseVenueDescription("10 tables, no wait, 12 tables");
    expect(p.spec.roundTables).toBe(12);
    const q = parseVenueDescription("10 tables of 8, actually 12 tables of 10");
    expect(q.spec.roundTables).toBe(12);
    expect(q.spec.seatsPerRound).toBe(10);
  });

  it("mixed EN/AR text still parses (host-entered data, not UI copy)", async () => {
    const p = parseVenueDescription("10 ترابيزات مدورة of 10 chairs");
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(10);
  });
});

describe("Arabic patterns (incl. Egyptian dialect)", () => {
  it("parses '10 ترابيزات مدورة كل واحدة 10 كراسي'", async () => {
    const p = parseVenueDescription("10 ترابيزات مدورة كل واحدة 10 كراسي");
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.understood.roundTables).toBe(true);
    expect(p.understood.seatsPerRound).toBe(true);
    expect(p.unparsed).toBe("");
  });

  it("Arabic-Indic digits parse exactly like Western digits", async () => {
    const p = parseVenueDescription("١٠ ترابيزات مدورة كل واحدة ١٠ كراسي");
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.unparsed).toBe("");
  });

  it("parses '10 ترابيزات مدورة' — seats assumed", async () => {
    const p = parseVenueDescription("10 ترابيزات مدورة");
    expect(p.spec.roundTables).toBe(10);
    expect(p.understood.seatsPerRound).toBe(false);
  });

  it("parses dialect variants: طاولة / طربيزة / ترابيزة", async () => {
    expect(parseVenueDescription("12 طاولة 10 كراسي").spec.roundTables).toBe(12);
    expect(parseVenueDescription("12 طاولة 10 كراسي").spec.seatsPerRound).toBe(10);
    expect(parseVenueDescription("10 طرابيز مدورة").spec.roundTables).toBe(10);
    expect(parseVenueDescription("10 ترابيزة مدورة").spec.roundTables).toBe(10);
    expect(parseVenueDescription("10 طاولة دائرية").spec.roundTables).toBe(10);
    expect(parseVenueDescription("10 طاولة مستديرة").spec.roundTables).toBe(10);
  });

  it("parses 'ترابيزة طويلة' as one long table", async () => {
    const p = parseVenueDescription("ترابيزة طويلة");
    expect(p.spec.longTables).toBe(1);
    expect(parseVenueDescription("2 ترابيزة طويلة 20 كرسي").spec.longTables).toBe(2);
    expect(parseVenueDescription("2 ترابيزة طويلة 20 كرسي").spec.seatsPerLong).toBe(20);
  });

  it("parses VIP: 'أول ترابيزة VIP' and 'ترابيزتين للضيوف المهمين'", async () => {
    expect(parseVenueDescription("أول ترابيزة VIP").spec.vipTables).toBe(1);
    const p = parseVenueDescription("ترابيزتين للضيوف المهمين");
    expect(p.spec.vipTables).toBe(2);
    // The dual is a VIP count, not a table total.
    expect(p.spec.roundTables).toBe(DEFAULT_HALL_SPEC.roundTables);
    expect(p.understood.roundTables).toBe(false);
    expect(parseVenueDescription("2 طاولة لكبار الضيوف").spec.vipTables).toBe(2);
  });

  it("parses 'من غير ساحة رقص'", async () => {
    const p = parseVenueDescription("10 ترابيزات، من غير ساحة رقص");
    expect(p.spec.danceFloor).toBe(false);
    expect(p.understood.danceFloor).toBe(true);
    expect(parseVenueDescription("10 ترابيزات بدون ساحة رقص").spec.danceFloor).toBe(false);
  });

  it("parses 'المسرح في الآخر' as a stage mention", async () => {
    expect(parseVenueDescription("المسرح في الآخر").stageMentioned).toBe(true);
  });

  it("'200 ضيف' alone invents nothing", async () => {
    const p = parseVenueDescription("200 ضيف");
    expect(p.guestCount).toBe(200);
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
  });

  it("'صفوف كراسي' parses as nothing — the rows come back as unparsed", async () => {
    const p = parseVenueDescription("صفوف كراسي");
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
    expect(p.unparsed).toContain("صفوف");
  });
});

describe("honesty rules", () => {
  it("unknown text → default spec, everything assumed, text returned as unparsed", async () => {
    const p = parseVenueDescription("a cozy hall with warm lights and a big stage");
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
    expect(Object.values(p.understood).every((v) => v === false)).toBe(true);
    expect(p.unparsed).toContain("cozy");
    expect(p.unparsed).toContain("warm");
    expect(p.stageMentioned).toBe(true);
  });

  it("empty text → default spec, nothing unparsed", async () => {
    const p = parseVenueDescription("");
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
    expect(p.unparsed).toBe("");
    expect(p.guestCount).toBeNull();
  });

  it("the 500-character cap is enforced with a clear message", async () => {
    expect(() => parseVenueDescription("x".repeat(501))).toThrow(/500/);
    await parseVenueDescription("x".repeat(500));
  });

  it("partially understood text keeps only the unused part", async () => {
    const p = parseVenueDescription("10 round tables with warm lights");
    expect(p.spec.roundTables).toBe(10);
    expect(p.unparsed).toContain("warm");
    expect(p.unparsed).not.toContain("10");
  });

  it("REGRESSION: naming round tables does not drag in the default long tables", async () => {
    // A host who asked for 10 round tables got the standard hall's
    // 2 long tables assumed in — which the generator refuses beside
    // more than 8 round tables. The draw failed in the browser.
    const p = parseVenueDescription(
      "10 round tables of 10, 2 VIP tables at the front, dance floor in the middle",
    );
    expect(p.spec.roundTables).toBe(10);
    expect(p.spec.seatsPerRound).toBe(10);
    expect(p.spec.longTables).toBe(0);
    expect(p.understood.longTables).toBe(false);
    expect(p.spec.vipTables).toBe(2);
    expect(p.spec.danceFloor).toBe(true);
    expect(p.understood.danceFloor).toBe(true);
    expect(p.unparsed).toBe("");
    // And the drawn spec is actually drawable.
    expect(validateHallSpec(p.spec)).toEqual([]);
  });

  it("REGRESSION: '12 round tables' alone draws — no long tables assumed", async () => {
    const p = parseVenueDescription("12 round tables");
    expect(p.spec).toMatchObject({ roundTables: 12, longTables: 0 });
    expect(validateHallSpec(p.spec)).toEqual([]);
  });

  it("saying nothing about tables keeps the full standard default", async () => {
    const p = parseVenueDescription("a big hall for our dinner");
    expect(p.spec).toEqual(DEFAULT_HALL_SPEC);
  });
});

describe("dance floor mentions", () => {
  it("a positive mention is understood (EN + AR)", async () => {
    expect(parseVenueDescription("10 round tables and a dance floor").spec.danceFloor).toBe(true);
    expect(parseVenueDescription("10 round tables and a dance floor").understood.danceFloor).toBe(true);
    expect(parseVenueDescription("١٠ طاولات مدورة وساحة رقص").spec.danceFloor).toBe(true);
    expect(parseVenueDescription("١٠ طاولات مدورة وساحة رقص").understood.danceFloor).toBe(true);
    expect(parseVenueDescription("10 round tables and a dance floor").unparsed).not.toContain("dance");
  });

  it("'no dance floor' / 'without' / 'بدون' are understood as no dance floor", async () => {
    for (const text of [
      "10 round tables, no dance floor",
      "10 round tables without a dance floor",
      "١٠ طاولات مدورة بدون ساحة رقص",
      "١٠ طاولات مدورة من غير ساحة رقص",
    ]) {
      const p = parseVenueDescription(text);
      expect(p.spec.danceFloor).toBe(false);
      expect(p.understood.danceFloor).toBe(true);
    }
  });

  it("contradictions: the last mention wins", async () => {
    const p = parseVenueDescription("a dance floor, actually no dance floor");
    expect(p.spec.danceFloor).toBe(false);
    const q = parseVenueDescription("no dance floor, actually we want a dance floor");
    expect(q.spec.danceFloor).toBe(true);
  });
});

describe("feature zones — 'area' after a zone noun is part of the phrase", () => {
  it("'auction area' draws the auction zone and leaves nothing unparsed", async () => {
    const p = parseVenueDescription("10 round tables of 10, auction area");
    expect(p.spec.auctionArea).toBe(true);
    expect(p.understood.auctionArea).toBe(true);
    expect(p.unparsed).toBe("");
  });

  it("'screen area' and 'dance floor area' leave nothing unparsed either", async () => {
    const s = parseVenueDescription("10 round tables of 10, screen area");
    expect(s.spec.screen).toBe(true);
    expect(s.unparsed).toBe("");
    const d = parseVenueDescription("10 round tables of 10, dance floor area");
    expect(d.spec.danceFloor).toBe(true);
    expect(d.unparsed).toBe("");
  });

  it("Arabic 'منطقة مزاد' leaves nothing unparsed", async () => {
    const p = parseVenueDescription("١٠ طاولات مدورة، منطقة مزاد");
    expect(p.spec.auctionArea).toBe(true);
    expect(p.unparsed).toBe("");
  });

  it("'no dance floor area' is understood as no dance floor, nothing unparsed", async () => {
    const p = parseVenueDescription("10 round tables, no dance floor area");
    expect(p.spec.danceFloor).toBe(false);
    expect(p.unparsed).toBe("");
  });

  it("an 'area' the parser did NOT use still surfaces — 'a kids area'", async () => {
    const p = parseVenueDescription("10 round tables of 10, a kids area");
    expect(p.unparsed).toContain("kids");
    expect(p.unparsed).toContain("area");
  });
});
