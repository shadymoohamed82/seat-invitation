/**
 * v2.28 — vision: the photo hall (eight long tables, the bug Shady
 * reported), the degenerate 1-table clamp, and the new kinds.
 * A fake provider stands in for Gemini — no key is connected here —
 * returning exactly the layout the photo shows.
 */
import { describe, expect, it } from "vitest";
import { suggestLayoutFromPhoto, visionToSpec } from "@/features/seating";
import type { VisionLayout, VisionProvider } from "@/lib/shared/vision-provider";
import { parseVisionLayout } from "@/lib/shared/vision-gemini";

// Shady's photo, as Gemini would read it: eight long tables in two
// columns × four rows, ~8 chairs each, stage + screen at the far end.
const photoLayout: VisionLayout = {
  tables: [
    { kind: "long", seats: 8, position: "front-left", confidence: "clear" },
    { kind: "long", seats: 8, position: "front-right", confidence: "clear" },
    { kind: "long", seats: 8, position: "middle-left", confidence: "clear" },
    { kind: "long", seats: 8, position: "middle-right", confidence: "clear" },
    { kind: "long", seats: 8, position: "back-left", confidence: "clear" },
    { kind: "long", seats: 8, position: "back-right", confidence: "clear" },
    { kind: "long", seats: 8, position: "middle-left", confidence: "partial", note: "partly behind a chair" },
    { kind: "long", seats: 8, position: "middle-right", confidence: "partial" },
  ],
  features: ["stage", "screen"],
  couldNotShow: ["seat counts on the far tables"],
  peopleVisible: false,
  provider: "fake",
  model: "fake-1",
};
const photoProvider: VisionProvider = {
  name: "fake",
  model: "fake-1",
  readPhoto: async () => photoLayout,
};

describe("the photo hall (v2.28, item 3)", () => {
  it("eight long tables come back as eight long tables — not one", async () => {
    const suggestion = await suggestLayoutFromPhoto(
      photoProvider,
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(8);
    expect(suggestion.tables.every((t) => t.kind === "long")).toBe(true);
    expect(suggestion.tables.every((t) => t.seats === 8)).toBe(true);
    // Two columns with a centre aisle, four rows front to back.
    // (The vision placer stacks by x-zone — 24/76 — where the
    // generator's long grid uses 30/70; both are two columns with
    // an aisle, and both pass the gate.)
    expect([...new Set(suggestion.tables.map((t) => t.x))].sort()).toEqual([24, 76]);
    const leftYs = suggestion.tables.filter((t) => t.x === 24).map((t) => t.y);
    expect(leftYs).toHaveLength(4);
    expect([...leftYs].sort((a, b) => a - b)).toEqual(leftYs);
    // The spec the review screen gets is the same hall.
    expect(suggestion.spec.longTables).toBe(8);
    expect(suggestion.spec.seatsPerLong).toBe(8);
    expect(suggestion.spec.roundTables).toBe(0);
    // The screen is in the suggestion's features list (the spec
    // literal only carries table counts + dance floor).
    expect(suggestion.features.some((f) => f.label === "SCREEN")).toBe(true);
  });

  it("the degenerate 1-table hall is clamped to the 8-seat floor and flagged, not drawn as 1×4", async () => {
    const oneTable: VisionProvider = {
      name: "fake",
      model: "fake-1",
      readPhoto: async () => ({
        ...photoLayout,
        tables: [
          { kind: "long" as const, seats: 4, position: "middle-centre" as const, confidence: "clear" as const },
        ],
      }),
    };
    const suggestion = await suggestLayoutFromPhoto(
      oneTable,
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(1);
    expect(suggestion.tables[0].seats).toBe(8);
    expect(suggestion.warnings.some((w) => w.includes("Only one table"))).toBe(true);
    expect(suggestion.warnings.some((w) => w.includes("showed 4 chairs"))).toBe(true);
  });

  it("clamping rounds odd long counts down and lifts small rounds up", () => {
    const { tables } = visionToSpec({
      ...photoLayout,
      tables: [
        { kind: "long", seats: 11, position: "front-left", confidence: "clear" },
        { kind: "round", seats: 3, position: "front-right", confidence: "clear" },
        { kind: "oval", seats: 12, position: "middle-left", confidence: "clear" },
        { kind: "square", seats: 9, position: "middle-right", confidence: "clear" },
      ],
    });
    const byKind = new Map(tables.map((t) => [t.kind, t.seats]));
    expect(byKind.get("long")).toBe(10);
    expect(byKind.get("round")).toBe(6);
    expect(byKind.get("oval")).toBe(10);
    expect(byKind.get("square")).toBe(8);
  });

  it("a horizontal long table keeps its orientation", () => {
    const { tables } = visionToSpec({
      ...photoLayout,
      tables: [
        {
          kind: "long",
          seats: 10,
          position: "back-centre",
          confidence: "clear",
          orientation: "horizontal",
        },
      ],
    });
    expect(tables[0].orient).toBe("h");
  });
});

describe("parseVisionLayout accepts the new kinds (v2.28)", () => {
  it("square/oval kinds and long orientation survive the parse", () => {
    const parsed = parseVisionLayout(
      {
        tables: [
          { kind: "square", seats: 6, position: "front-left", confidence: "clear" },
          { kind: "oval", seats: 10, position: "front-right", confidence: "clear" },
          { kind: "long", seats: 10, position: "back-centre", confidence: "clear", orientation: "horizontal" },
          { kind: "long", seats: 8, position: "middle-left", confidence: "clear", orientation: "sideways" },
        ],
        features: ["stage"],
        couldNotShow: [],
        peopleVisible: false,
      },
    );
    expect(parsed.tables.map((t) => t.kind)).toEqual(["square", "oval", "long", "long"]);
    expect(parsed.tables[2].orientation).toBe("horizontal");
    // An unknown orientation falls back to vertical (no field).
    expect(parsed.tables[3].orientation).toBeUndefined();
  });
});
