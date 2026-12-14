/**
 * TWIN/VISION PROOF harness (market-readiness gaps, AUDIT-2251 3.4/3.6).
 *
 * DETERMINISTIC + SYNTHETIC. Every fixture here is own-generated in
 * code (specs, fake-provider vision layouts) and labelled synthetic.
 * This file proves the twin draws what was REQUESTED and that Reset
 * (tablesToSpec -> generateLayout) redraws the same hall — counts,
 * seats, positions, zones, features. It does NOT prove fidelity to
 * any real photograph: no real photo is read here, the vision
 * provider is a fake returning hand-written layouts, and real-photo
 * accuracy still owes Shady's own hall photo (see
 * docs/twin-vision-proof.md). Never cite this file as real-photo
 * proof.
 */
import { describe, expect, it } from "vitest";
import {
  generateLayout,
  tablesToSpec,
  validateCustomLayout,
} from "@/lib/shared/layout-generation";
import {
  parseVenueDescription,
  assumedFields,
  type HallSpec,
} from "@/lib/shared/venue-parsing";
import {
  clampVisionSeats,
  suggestLayoutFromPhoto,
  visionToSpec,
} from "@/features/seating";
import { parseVisionLayout } from "@/lib/shared/vision-gemini";
import type { TableSpec } from "@/lib/types";
import type { VisionLayout, VisionProvider } from "@/lib/shared/vision-provider";

const SYNTHETIC_BASE: HallSpec = {
  roundTables: 8, seatsPerRound: 10, longTables: 0, seatsPerLong: 20,
  vipTables: 0, danceFloor: true, squareTables: 0, seatsPerSquare: 8,
  ovalTables: 0, seatsPerOval: 10,
};
const spec = (over: Partial<HallSpec>): HallSpec => ({ ...SYNTHETIC_BASE, ...over });

/** Full drawn identity of a table — what Reset must preserve. */
const sig = (tables: TableSpec[]): string[] =>
  tables.map((t) =>
    [t.label, t.kind, t.x.toFixed(2), t.y.toFixed(2), t.seats, t.vip,
     t.orient ?? "", t.displayName ?? ""].join(":"),
  );
const seatTotal = (tables: TableSpec[]): number =>
  tables.reduce((n, t) => n + t.seats, 0);

/**
 * The round-trip invariant: spec -> twin -> tablesToSpec (+ stored
 * features) -> twin is the SAME hall, table for table and feature
 * for feature. This is the requested-spec proof the old
 * drawn-only round-trip test did not make.
 */
function expectRoundTrip(requested: HallSpec): void {
  const made = generateLayout(requested);
  const back = tablesToSpec(made.tables, made.features);
  const redrawn = generateLayout(back);
  expect(sig(redrawn.tables)).toEqual(sig(made.tables));
  expect(redrawn.features).toEqual(made.features);
  expect(seatTotal(redrawn.tables)).toBe(seatTotal(made.tables));
  expect(validateCustomLayout(made.tables, made.features)).toEqual([]);
}

describe("synthetic spec matrix — twin draws what was requested, Reset redraws it", () => {
  it("round halls 1..30: requested count/seats drawn, positions unique + in bounds, round-trip exact", () => {
    for (let roundTables = 1; roundTables <= 30; roundTables++) {
      const made = generateLayout(spec({ roundTables }));
      expect(made.tables).toHaveLength(roundTables);
      expect(seatTotal(made.tables)).toBe(roundTables * 10);
      const spots = new Set(made.tables.map((t) => `${t.x},${t.y}`));
      expect(spots.size).toBe(roundTables);
      for (const t of made.tables) {
        expect(t.x).toBeGreaterThan(0); expect(t.x).toBeLessThan(100);
        expect(t.y).toBeGreaterThan(9); expect(t.y).toBeLessThan(94);
      }
      // Reading order: labels front-to-back, left-to-right.
      const sorted = [...made.tables].sort((a, b) => a.y - b.y || a.x - b.x);
      expect(made.tables.map((t) => t.label)).toEqual(sorted.map((t) => t.label));
      expectRoundTrip(spec({ roundTables }));
    }
  });

  it("long-table grid 1..8 and round+long mixes round-trip exact", () => {
    for (let longTables = 1; longTables <= 8; longTables++) {
      expectRoundTrip(spec({ roundTables: 0, longTables, seatsPerLong: 8 }));
    }
    for (let longTables = 0; longTables <= 4; longTables++) {
      expectRoundTrip(spec({ roundTables: 8, longTables, seatsPerLong: 14 }));
    }
    // One horizontal long along the bottom beside 9..16 rounds.
    for (const roundTables of [9, 12, 16]) {
      expectRoundTrip(spec({ roundTables, longTables: 1, seatsPerLong: 16 }));
    }
  });

  it("square / oval / mixed-kind halls round-trip exact", () => {
    expectRoundTrip(spec({ roundTables: 0, squareTables: 6, seatsPerSquare: 6 }));
    expectRoundTrip(spec({ roundTables: 0, ovalTables: 6, seatsPerOval: 8 }));
    expectRoundTrip(spec({ roundTables: 4, squareTables: 4 }));
    expectRoundTrip(spec({ roundTables: 3, squareTables: 3, ovalTables: 3 }));
  });

  it("dance-floor clearing 9..12: drawn count is requested minus cleared, floor survives Reset", () => {
    for (const roundTables of [9, 10, 11, 12]) {
      const made = generateLayout(
        spec({ roundTables, danceFloorClearing: true }),
      );
      expect(made.danceFloor).toBe(true);
      expect(made.tables.length).toBeLessThan(roundTables);
      expectRoundTrip(spec({ roundTables, danceFloorClearing: true }));
    }
  });

  it("a declined dance floor stays declined on Reset (requested, not inferred from a clear centre)", () => {
    const made = generateLayout(spec({ roundTables: 8, danceFloor: false }));
    expect(made.danceFloor).toBe(false);
    expect(made.features.some((f) => f.label === "DANCE FLOOR")).toBe(false);
    const back = tablesToSpec(made.tables, made.features);
    expect(back.danceFloor).toBe(false);
    expect(generateLayout(back).features).toEqual(made.features);
  });

  it("stage/screen/auction/entrance choices survive Reset via stored features", () => {
    expectRoundTrip(spec({
      stagePosition: "left", screen: true, auctionArea: true,
      entrancePosition: "left",
    }));
    expectRoundTrip(spec({
      stagePosition: "right", screen: true, auctionArea: true,
      entrancePosition: "right",
    }));
  });

  it("mixed round sizes (tableGroups) keep every seat on Reset — 88, not 80", () => {
    const requested = spec({
      roundTables: 10,
      tableGroups: [{ count: 6, seats: 8 }, { count: 4, seats: 10 }],
    });
    const made = generateLayout(requested);
    expect(seatTotal(made.tables)).toBe(88);
    const back = tablesToSpec(made.tables, made.features);
    expect(back.tableGroups).toEqual([
      { count: 6, seats: 8 }, { count: 4, seats: 10 },
    ]);
    expectRoundTrip(requested);
    // Interleaved sizes from a hand edit also survive, in order.
    const edited = made.tables.map((t, i) =>
      i === 1 ? { ...t, seats: 12 } : t);
    const backEdited = tablesToSpec(edited, made.features);
    expect(seatTotal(generateLayout(backEdited).tables)).toBe(92);
  });

  it("head table stays a head table on Reset (front, horizontal, named, VIP)", () => {
    const requested = spec({
      roundTables: 6, headTable: true, headTableSeats: 12,
    });
    const made = generateLayout(requested);
    expect(made.tables[0]).toMatchObject({
      kind: "long", orient: "h", displayName: "Head Table", vip: true,
    });
    const back = tablesToSpec(made.tables, made.features);
    expect(back.headTable).toBe(true);
    expect(back.headTableSeats).toBe(12);
    expect(back.longTables).toBe(0);
    expectRoundTrip(requested);
    // Head table + side longs + VIP rounds together.
    expectRoundTrip(spec({
      roundTables: 6, longTables: 2, seatsPerLong: 12, vipTables: 2,
      headTable: true, headTableSeats: 14,
    }));
  });

  it("VIP rounds are the first rounds in reading order and survive Reset", () => {
    const made = generateLayout(spec({ roundTables: 12, vipTables: 3 }));
    expect(made.tables.filter((t) => t.vip).map((t) => t.label))
      .toEqual(["T-01", "T-02", "T-03"]);
    expectRoundTrip(spec({ roundTables: 12, vipTables: 3 }));
  });

  it("known loss, pinned honestly: mixed long/square sizes homogenise on Reset (no group field exists)", () => {
    // The spec has tableGroups for rounds only. A hand-edited hall
    // with two long sizes redraws at the first size — documented in
    // docs/twin-vision-proof.md, not hidden.
    const made = generateLayout(
      spec({ roundTables: 0, longTables: 4, seatsPerLong: 8 }));
    const edited = made.tables.map((t, i) =>
      i === 3 ? { ...t, seats: 12 } : t);
    const redrawn = generateLayout(tablesToSpec(edited, made.features));
    expect(seatTotal(edited)).toBe(36);
    expect(seatTotal(redrawn.tables)).toBe(32);
  });
});

/** SYNTHETIC vision layout — hand-written, no photo, no model. */
const SYNTHETIC_VISION: VisionLayout = {
  tables: [
    { kind: "long", seats: 8, position: "back-left", confidence: "clear" },
    { kind: "long", seats: 8, position: "front-left", confidence: "clear" },
    { kind: "long", seats: 4, position: "front-right", confidence: "partial" },
    { kind: "round", seats: 14, position: "middle-centre", confidence: "guessed" },
    { kind: "long", seats: 8, position: "back-right", confidence: "clear" },
  ],
  features: ["stage", "screen"],
  couldNotShow: ["the far corner"],
  peopleVisible: true,
  provider: "synthetic-fake",
  model: "synthetic-fake-1",
};
const fakeProvider = (layout: VisionLayout): VisionProvider => ({
  name: "synthetic-fake", model: "synthetic-fake-1",
  readPhoto: async () => layout,
});

describe("synthetic vision layouts — clamp + assumption honesty (no real photo)", () => {
  it("zone order is honoured inside a column: front lands before back", () => {
    const { tables } = visionToSpec(SYNTHETIC_VISION);
    const left = tables.filter((t) => t.x === 24);
    expect(left).toHaveLength(2);
    expect(left[0].y).toBeLessThan(left[1].y);
    // Labels run in reading order whatever order the model listed.
    const sorted = [...tables].sort((a, b) => a.y - b.y || a.x - b.x);
    expect(tables.map((t) => t.label)).toEqual(sorted.map((t) => t.label));
  });

  it("every clamped seat count is reported — never silently changed", () => {
    const { adjustments } = visionToSpec(SYNTHETIC_VISION);
    // 4-seat long -> 8 and 14-seat round -> 12, both named.
    expect(adjustments.some((a) => a.includes("showed 4 chairs"))).toBe(true);
    expect(adjustments.some((a) => a.includes("showed 14 chairs"))).toBe(true);
    for (const [kind, seats] of [
      ["round", 5], ["round", 13], ["long", 9], ["long", 22],
      ["square", 12], ["oval", 12], ["row", 3],
    ] as const) {
      const r = clampVisionSeats(kind, seats);
      expect(r.changedFrom).toBe(seats);
      expect(r.seats).not.toBe(seats);
    }
    // In-range counts pass untouched and unreported.
    expect(clampVisionSeats("round", 10)).toEqual({ seats: 10, changedFrom: null });
  });

  it("confidence, could-not-show and people warnings all reach the host; spec counts equal drawn tables", async () => {
    const s = await suggestLayoutFromPhoto(
      fakeProvider(SYNTHETIC_VISION), "data:image/jpeg;base64,/9j/4AAQ");
    expect(s.warnings.some((w) => w.includes("partly hidden"))).toBe(true);
    expect(s.warnings.some((w) => w.includes("guessed from the pattern"))).toBe(true);
    expect(s.warnings.some((w) => w.includes("could not show: the far corner"))).toBe(true);
    expect(s.warnings.some((w) => w.includes("people in it"))).toBe(true);
    expect(s.spec.longTables).toBe(s.tables.filter((t) => t.kind === "long").length);
    expect(s.spec.roundTables).toBe(s.tables.filter((t) => t.kind === "round").length);
    expect(s.sources).toHaveLength(s.tables.length);
    expect(s.sources.every((x) => x.source === "from your photo")).toBe(true);
  });

  it("parseVisionLayout never upgrades uncertainty: missing/invalid fields downgrade to guessed, with a note", () => {
    const parsed = parseVisionLayout({
      tables: [
        { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
        { kind: "round", seats: 10, position: "front-right" }, // no confidence
        { kind: "banana", seats: "many", position: "ceiling", confidence: "surely" },
      ],
      features: ["stage"], couldNotShow: [], peopleVisible: false,
    });
    expect(parsed.tables[0].confidence).toBe("clear");
    expect(parsed.tables[1].confidence).toBe("guessed");
    expect(parsed.tables[2].confidence).toBe("guessed");
    expect(parsed.tables[2].note).toBeTruthy();
  });

  it("description parsing marks every unnamed field assumed, named fields understood (EN + AR)", () => {
    const empty = parseVenueDescription("a hall");
    expect(assumedFields(empty)).toEqual([
      "roundTables", "seatsPerRound", "longTables",
      "seatsPerLong", "vipTables", "danceFloor",
    ]);
    const en = parseVenueDescription("12 round tables, no dance floor");
    expect(en.spec.roundTables).toBe(12);
    expect(en.spec.danceFloor).toBe(false);
    expect(assumedFields(en)).not.toContain("roundTables");
    expect(assumedFields(en)).not.toContain("danceFloor");
    const ar = parseVenueDescription("12 طاولة مستديرة");
    expect(ar.spec.roundTables).toBe(12);
    expect(assumedFields(ar)).not.toContain("roundTables");
  });
});
