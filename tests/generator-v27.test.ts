/**
 * v2.7 — generator APIs: curved theatre rows, dance-floor centre
 * clearing, and table displayName persistence through event creation.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  generateLayout,
  generateRowsLayout,
  generateTheatreLayout,
  validateCustomLayout,
  validateHallSpec,
} from "@/lib/custom-venue";
import { checkLayout, ENTRANCE_FEATURE, ROUND_HALL_FEATURES, type HallFeature } from "@/lib/layout";
import { DEFAULT_HALL_SPEC } from "@/lib/parse-venue";
import { createCustomVenue } from "@/lib/venues";
import { createEventWithHostSecret, listTables } from "@/lib/events";

await useTempDb();

const WIDTHS = [560, 358, 326, 256];

// Theatre rows are checked against THEATRE features (stage y1 7,
// screen, entrance — no dance floor), not the round-hall defaults:
// a cinema/theatre hall has no dance floor, so checking against it
// would flag rows that sit where the floor would be.
const THEATRE_FEATURES: HallFeature[] = [
  { label: "STAGE", x0: 20, x1: 80, y0: 2, y1: 7 },
  { label: "SCREEN", x0: 35, x1: 65, y0: 2, y1: 5 },
  ENTRANCE_FEATURE,
];

function gateFailures(
  tables: Parameters<typeof checkLayout>[0],
  features: HallFeature[] = ROUND_HALL_FEATURES,
): string[] {
  const out: string[] = [];
  for (const w of WIDTHS) out.push(...checkLayout(tables, w, features));
  return out;
}

describe("curved theatre rows", () => {
  it("curved rows pass the gate at all widths up to 12 rows", async () => {
    const tables = generateRowsLayout(12, 20, 2, { curved: true });
    expect(tables).toHaveLength(12);
    expect(tables.every((t) => t.straight === false)).toBe(true);
    expect(await gateFailures(tables, THEATRE_FEATURES)).toEqual([]);
    // The theatre generator wraps them with the same features.
    const theatre = generateTheatreLayout(12, 20, { curved: true });
    expect(validateCustomLayout(theatre.tables, theatre.features)).toEqual([]);
    expect(theatre.notes[0]).toMatch(/Curved rows/);
  });

  it("13+ curved rows are refused with a clear reason (use straight rows for 300)", async () => {
    expect(() => generateRowsLayout(13, 20, 2, { curved: true })).toThrow(
      /Curved rows fit up to 12 rows/,
    );
    expect(() => generateRowsLayout(15, 20, 2, { curved: true })).toThrow(/straight rows for 300/);
  });

  it("straight rows are unchanged: 15 rows still fit, still straight", async () => {
    const tables = generateRowsLayout(15, 20, 2);
    expect(tables).toHaveLength(15);
    expect(tables.every((t) => t.straight === true)).toBe(true);
    expect(await gateFailures(tables, THEATRE_FEATURES)).toEqual([]);
  });

  it("curved rows at the straight pitch fail the gate on phones — the wider pitch is what makes them fit", async () => {
    // The probe that justifies the 6.6% pitch: the same arc at 5.6%
    // passes at 560px and overlaps at 256–358px.
    const straight = generateRowsLayout(12, 20, 2);
    const curvedAtStraightPitch = straight.map((t) => ({ ...t, straight: false }));
    const failures = checkLayout(curvedAtStraightPitch, 256);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0]).toMatch(/overlaps/);
  });
});

describe("dance-floor centre clearing", () => {
  const base = { ...DEFAULT_HALL_SPEC, roundTables: 10, seatsPerRound: 10, longTables: 0, vipTables: 0, danceFloor: true };

  it("a 10-table hall with clearing draws 8 tables and keeps the dance floor", async () => {
    const layout = generateLayout({ ...base, danceFloorClearing: true });
    expect(layout.tables).toHaveLength(8);
    expect(layout.danceFloor).toBe(true);
    expect(layout.danceFloorFix).toBe(null);
    expect(layout.notes.join(" ")).toMatch(/2 tables were left out to clear the dance floor/);
    expect(await gateFailures(layout.tables)).toEqual([]);
    // The two missing tables are the middle column's centre cells:
    // 10 tables in 3 columns fill 4 rows, so the middle column has
    // 3 cells; the 2 nearest the floor are removed, 1 is left.
    const middle = layout.tables.filter((t) => t.x === 50);
    expect(middle).toHaveLength(1);
    expect(middle[0].y).toBeLessThan(30); // the front row survives; the centre is clear
  });

  it("without clearing, a 10-table hall loses the floor and offers the clearing as the fix", async () => {
    const layout = generateLayout(base);
    expect(layout.danceFloor).toBe(false);
    expect(layout.danceFloorFix).toEqual({ action: "reserve-centre-clearing", roundTables: 8 });
  });

  it("clearing is validated: it needs a dance floor and 9–12 round tables", async () => {
    expect(validateHallSpec({ ...base, danceFloor: false, danceFloorClearing: true })).toContain(
      "A dance-floor clearing needs a dance floor — turn the dance floor on first.",
    );
    expect(validateHallSpec({ ...base, roundTables: 8, danceFloorClearing: true }).join(" ")).toMatch(
      /9 to 12 round tables/,
    );
    expect(validateHallSpec({ ...base, roundTables: 13, danceFloorClearing: true }).join(" ")).toMatch(
      /9 to 12 round tables/,
    );
    expect(() => generateLayout({ ...base, roundTables: 8, danceFloorClearing: true })).toThrow(
      /9 to 12 round tables/,
    );
  });

  it("above 12 tables the old reduce-to-8 fix is still offered", async () => {
    const layout = generateLayout({ ...base, roundTables: 14 });
    expect(layout.danceFloor).toBe(false);
    expect(layout.danceFloorFix).toEqual({ action: "reduce-round-to-8", roundTables: 8 });
  });
});

describe("table displayName persists through creation", () => {
  it("a custom venue with named tables creates an event whose tables carry the names", async () => {
    const venue = await createCustomVenue({
      name: "Named Hall",
      layout: [
        { label: "T-01", kind: "round", x: 50, y: 20, vip: true, seats: 10, displayName: "Sponsor Table 1" },
        { label: "T-02", kind: "round", x: 50, y: 80, vip: false, seats: 10, displayName: "Head Table" },
      ],
      theme: {
        bg: "#14100D", surface: "#1E1712", ink: "#F5EEDD", muted: "#B8A88A",
        gold: "#D4AF37", goldDeep: "#9A7B1E", burgundy: "#6E1423",
      },
    });
    const { event } = await createEventWithHostSecret({
      name: `Named Tables ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const tables = await listTables(event.id);
    expect(tables.find((t) => t.label === "T-01")?.displayName).toBe("Sponsor Table 1");
    expect(tables.find((t) => t.label === "T-02")?.displayName).toBe("Head Table");
  });
});
