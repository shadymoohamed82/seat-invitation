/**
 * REC-3A — Hall Twin spatial/photo honesty.
 * Fail-first defects (probed on f887052 before any fix):
 *  - vision spec silently miscounted mixed long/square/oval sizes
 *    (76 spec seats vs 56 drawn) and dropped rows entirely (0 vs 60);
 *  - an invented centre dance-floor rect refused photos whose centre
 *    tables are real; a horizontal long table in a side column hung
 *    off the canvas and refused the whole photo;
 *  - row labels ran past Z into "[\\]^"; a lone "back" table was
 *    drawn at the front (zone row only ordered, never placed);
 *  - layout preview excluded rows (capacityBefore 8 vs real 48,
 *    identical layout reported rows as "added") and dropped
 *    accessible/displayName, so undo lost them;
 *  - undo (restoreVenueLayout) accepted duplicate labels / x=999 /
 *    overlapping tables with no validation;
 *  - updateCustomVenueLayout on a built-in silently returned the
 *    unchanged venue as if the edit saved;
 *  - corrupt layout_json produced capacity "0lots-4" and reached
 *    callers; corrupt theme JSON threw; inverted/out-of-bounds
 *    features were stored as drawn geometry.
 */
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEvent } from "@/features/events";
import {
  DEFAULT_HALL_SPEC, DEFAULT_VENUES, createCustomVenue, generateLayout,
  getVenue, listTables, previewVenueLayout, restoreVenueLayout,
  suggestLayoutFromPhoto, updateCustomVenueLayout, visionToSpec,
} from "@/features/seating";
import type { VisionLayout, VisionProvider } from "@/lib/shared/vision-provider";

const layout = (
  tables: VisionLayout["tables"],
  features: VisionLayout["features"] = [],
): VisionLayout => ({
  tables, features, couldNotShow: [], peopleVisible: false,
  provider: "fake", model: "fake-1",
});
const provider = (l: VisionLayout): VisionProvider => ({
  name: "fake", model: "fake-1", readPhoto: async () => l,
});
const suggest = (l: VisionLayout) =>
  suggestLayoutFromPhoto(provider(l), "data:image/jpeg;base64,x");

describe("vision spec honesty", () => {
  it("mixed long/square/oval sizes warn instead of silently miscounting", async () => {
    const s = await suggest(layout([
      { kind: "long", seats: 20, position: "front-left", confidence: "clear" },
      { kind: "long", seats: 8, position: "back-left", confidence: "clear" },
      { kind: "square", seats: 8, position: "front-right", confidence: "clear" },
      { kind: "square", seats: 4, position: "back-right", confidence: "clear" },
      { kind: "oval", seats: 10, position: "middle-centre", confidence: "clear" },
      { kind: "oval", seats: 6, position: "back-centre", confidence: "clear" },
    ]));
    expect(s.tables.reduce((n, t) => n + t.seats, 0)).toBe(56);
    // The spec cannot carry mixed sizes for these kinds — that loss
    // must be named to the host, never silent.
    expect(s.warnings.some((w) => w.includes("mixed") && w.includes("56"))).toBe(true);
  });

  it("rows warn: the spec has no row counts, the drawn tables are exact", async () => {
    const s = await suggest(layout([
      { kind: "row", seats: 20, position: "front-centre", confidence: "clear" },
      { kind: "row", seats: 20, position: "middle-centre", confidence: "clear" },
      { kind: "row", seats: 20, position: "back-centre", confidence: "clear" },
    ]));
    expect(s.tables.reduce((n, t) => n + t.seats, 0)).toBe(60);
    expect(s.warnings.some((w) => w.toLowerCase().includes("row"))).toBe(true);
  });

  it("head-table feature maps to the spec head table, not a silent drop or double count", async () => {
    const s = await suggest(layout([
      { kind: "long", seats: 12, position: "front-centre", confidence: "clear", vip: true, orientation: "horizontal" },
      { kind: "round", seats: 10, position: "middle-left", confidence: "clear" },
      { kind: "round", seats: 10, position: "middle-right", confidence: "clear" },
      { kind: "round", seats: 10, position: "back-left", confidence: "clear" },
      { kind: "round", seats: 10, position: "back-right", confidence: "clear" },
    ], ["head-table", "stage"]));
    expect(s.spec.headTable).toBe(true);
    expect(s.spec.headTableSeats).toBe(12);
    expect(s.spec.longTables).toBe(0);
    const head = s.tables.find((t) => t.kind === "long")!;
    expect(head.displayName).toBe("Head Table");
    expect(head.vip).toBe(true);
  });
});

describe("vision placement honesty", () => {
  it("a dance floor the placed tables cover is omitted with a warning, not a refusal", async () => {
    const s = await suggest(layout([
      { kind: "round", seats: 10, position: "front-centre", confidence: "clear" },
      { kind: "round", seats: 10, position: "middle-centre", confidence: "clear" },
      { kind: "round", seats: 10, position: "back-centre", confidence: "clear" },
      { kind: "round", seats: 10, position: "middle-left", confidence: "clear" },
      { kind: "round", seats: 10, position: "middle-right", confidence: "clear" },
    ], ["dance-floor"]));
    expect(s.tables).toHaveLength(5);
    expect(s.features.some((f) => f.label === "DANCE FLOOR")).toBe(false);
    expect(s.spec.danceFloor).toBe(false);
    expect(s.warnings.some((w) => w.toLowerCase().includes("dance floor"))).toBe(true);
  });

  it("a horizontal long table in a side column is centred to fit, not refused", async () => {
    const s = await suggest(layout([
      { kind: "long", seats: 20, position: "front-left", confidence: "clear", orientation: "horizontal" },
      { kind: "round", seats: 10, position: "middle-right", confidence: "clear" },
      { kind: "round", seats: 10, position: "back-right", confidence: "clear" },
    ]));
    const head = s.tables.find((t) => t.kind === "long")!;
    expect(head.x).toBeGreaterThan(24);
    expect(s.warnings.some((w) => w.includes(head.label))).toBe(true);
  });

  it("zone rows place tables: back lands at the back, middle in the middle", () => {
    const back = visionToSpec(layout([
      { kind: "round", seats: 10, position: "back-left", confidence: "clear" },
    ])).tables[0];
    const middle = visionToSpec(layout([
      { kind: "round", seats: 10, position: "middle-left", confidence: "clear" },
    ])).tables[0];
    const front = visionToSpec(layout([
      { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
    ])).tables[0];
    expect(front.y).toBeLessThan(38);
    expect(middle.y).toBeGreaterThan(38);
    expect(middle.y).toBeLessThan(66);
    expect(back.y).toBeGreaterThan(66);
  });

  it("row labels stay letters past Z and count rows only", () => {
    const tables: VisionLayout["tables"] = [
      { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
      ...Array.from({ length: 28 }, (_, i) => ({
        kind: "row" as const, seats: 10,
        position: (["front-centre", "middle-centre", "back-centre"] as const)[i % 3],
        confidence: "clear" as const,
      })),
    ];
    const labels = visionToSpec(layout(tables)).tables
      .filter((t) => t.kind === "row").map((t) => t.label);
    expect(labels[0]).toBe("A");
    expect(labels[25]).toBe("Z");
    expect(labels[26]).toBe("AA");
    expect(labels[27]).toBe("AB");
    expect(new Set(labels).size).toBe(28);
  });
});

await useTempDb();
const theme = DEFAULT_VENUES[0].theme;
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe("layout preview / undo honesty", () => {
  const rowLayout = [
    { label: "A", kind: "row" as const, x: 50, y: 30, vip: false, seats: 20, straight: true },
    { label: "B", kind: "row" as const, x: 50, y: 45, vip: false, seats: 20, straight: true },
    { label: "T-01", kind: "round" as const, x: 50, y: 75, vip: true, seats: 8, accessible: true, displayName: "Head Table" },
  ];

  it("preview counts rows and preserves accessible/displayName", async () => {
    const v = await createCustomVenue({ name: `Rows ${uniq()}`, layout: rowLayout, theme, photo: null });
    const ev = await createEvent({ name: `RowsEv ${uniq()}`, date: "2027-03-12T19:00:00", venueId: v.id });
    const plan = await previewVenueLayout(ev.id, rowLayout);
    expect(plan.consequences.capacityBefore).toBe(48);
    expect(plan.consequences.tablesAdded).toEqual([]);
    expect(plan.consequences.tablesRemoved).toEqual([]);
    const head = plan.currentLayout.find((t) => t.label === "T-01")!;
    expect(head.accessible).toBe(true);
    expect(head.displayName).toBe("Head Table");
    expect(plan.currentLayout.filter((t) => t.kind === "row")).toHaveLength(2);
  });

  it("undo refuses an invalid layout and writes nothing", async () => {
    const v = await createCustomVenue({ name: `Undo ${uniq()}`, layout: rowLayout, theme, photo: null });
    const ev = await createEvent({ name: `UndoEv ${uniq()}`, date: "2027-03-12T19:00:00", venueId: v.id });
    const bad = [
      { label: "T-01", kind: "round" as const, x: 50, y: 50, vip: false, seats: 10 },
      { label: "T-01", kind: "round" as const, x: 50, y: 50, vip: false, seats: 10 },
      { label: "T-02", kind: "round" as const, x: 999, y: 50, vip: false, seats: 10 },
    ];
    await expect(restoreVenueLayout(ev.id, bad, [])).rejects.toThrow(/cannot be drawn/);
    expect((await listTables(ev.id)).map((t) => t.label).sort()).toEqual(["A", "B", "T-01"]);
  });
});

describe("venue registry honesty", () => {
  it("updating a built-in hall's layout throws instead of silently keeping the old map", async () => {
    const layout6 = generateLayout({ ...DEFAULT_HALL_SPEC, roundTables: 6 }).tables;
    await expect(updateCustomVenueLayout("grand-hall", layout6))
      .rejects.toThrow(/custom hall/);
    expect((await getVenue("grand-hall"))?.capacity).toBe(120);
  });

  it("corrupt stored layout/features/theme never reach callers as geometry or a throw", async () => {
    const good = generateLayout(DEFAULT_HALL_SPEC).tables;
    const v = await createCustomVenue({ name: `Corrupt ${uniq()}`, layout: good, theme, photo: null });
    const db = await getDb();
    await db.prepare(`UPDATE venues SET layout_json = ?, features_json = ?, theme = ? WHERE id = ?`).run(
      JSON.stringify([
        { label: "X", kind: "round", x: 999, y: -5, vip: false, seats: "lots" },
        { label: "Y", kind: "round", x: 50, y: 50, vip: false, seats: -4 },
      ]),
      JSON.stringify([{ label: "STAGE", x0: 90, x1: 10, y0: 50, y1: -20 }]),
      "not-json",
      v.id,
    );
    const got = await getVenue(v.id);
    expect(got).toBeDefined();
    expect(got!.layoutJson).toBeNull();
    expect(got!.features).toBeNull();
    expect(typeof got!.capacity).toBe("number");
    expect(Number.isFinite(got!.capacity)).toBe(true);
    expect(got!.theme.bg).toBeTruthy();
  });

  it("inverted or out-of-bounds features are refused at creation", async () => {
    await expect(createCustomVenue({
      name: `Feat ${uniq()}`,
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme, photo: null,
      features: [{ label: "STAGE", x0: 90, x1: 10, y0: 50, y1: -20 }],
    })).rejects.toThrow(/cannot be drawn/);
    await expect(createCustomVenue({
      name: `Feat2 ${uniq()}`,
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme, photo: null,
      features: [{ label: "SCREEN", x0: -50, x1: 500, y0: 0, y1: 5 }],
    })).rejects.toThrow(/cannot be drawn/);
  });
});
