/**
 * Big halls (v2.5, A1) — every size Shady listed, reproduced first:
 * 20 round×8 and 30×10 were rejected (the cap was 16 tables), and the
 * mixed sizes failed with no rule (long tables needed 10–20 seats and
 * at most 2, and could not sit beside more than 8 round tables). The
 * generator now draws them, and the errors that remain state the real
 * geometric reason.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  generateLayout,
  longTablePlacement,
  validateHallSpec,
  validateCustomLayout,
} from "@/features/seating";
import { checkLayout, ENTRANCE_FEATURE, STAGE_FEATURE } from "@/features/seating";
import type { HallSpec } from "@/features/seating";
import { POST } from "@/app/api/events/route";
import { useTempDb } from "./setup";

await useTempDb();

const base = (over: Partial<HallSpec>): HallSpec => ({
  roundTables: 8,
  seatsPerRound: 10,
  longTables: 0,
  seatsPerLong: 20,
  vipTables: 0,
  danceFloor: false,
  ...over,
});

function draws(spec: HallSpec) {
  const { tables, danceFloor } = generateLayout(spec);
  // The gate checks exactly what the guest sees: the dance floor
  // feature only when the layout shows one.
  const features = danceFloor
    ? undefined
    : [STAGE_FEATURE, ENTRANCE_FEATURE];
  for (const w of [560, 358, 326, 256]) {
    expect(checkLayout(tables, w, features)).toEqual([]);
  }
  return tables;
}

describe("big round halls", () => {
  it("20 round tables × 8 seats draws (was rejected)", async () => {
    const tables = await draws(base({ roundTables: 20, seatsPerRound: 8 }));
    expect(tables).toHaveLength(20);
    expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(160);
  });

  it("30 round tables × 10 seats draws — the 300-seat cap is real", async () => {
    const tables = await draws(base({ roundTables: 30, seatsPerRound: 10 }));
    expect(tables).toHaveLength(30);
    expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(300);
    // Compact tables: drawn smaller, so five columns × six rows fit.
    expect(tables.every((t) => t.scale === 0.7)).toBe(true);
  });

  it("16 round tables × 12 still draws at full size", async () => {
    const tables = await draws(base({ roundTables: 16, seatsPerRound: 12 }));
    expect(tables.every((t) => t.scale === undefined)).toBe(true);
    expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(192);
  });

  it("31 round tables is refused with the cap, not a draw failure", async () => {
    expect(validateHallSpec(base({ roundTables: 31 }))).toEqual([
      expect.stringContaining("between 0 and 30"),
    ]);
  });

  it("301 seats is refused with the seat cap", async () => {
    expect(
      validateHallSpec(base({ roundTables: 25, seatsPerRound: 12, longTables: 1, seatsPerLong: 8 })),
    ).toEqual(expect.arrayContaining([expect.stringContaining("up to 300 seats")]));
  });
});

describe("mixed round + long tables", () => {
  it("8 round + 2 long × 8 draws (was rejected: long tables needed 10+ seats)", async () => {
    const tables = await draws(base({ roundTables: 8, longTables: 2, seatsPerLong: 8 }));
    expect(tables.filter((t) => t.kind === "long")).toHaveLength(2);
    expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(8 * 10 + 2 * 8);
  });

  it("8 round + 3 long × 10 draws — long tables stack two per side", async () => {
    const tables = await draws(base({ roundTables: 8, longTables: 3, seatsPerLong: 10 }));
    const longs = tables.filter((t) => t.kind === "long");
    expect(longs).toHaveLength(3);
    expect(new Set(longs.map((t) => t.x))).toEqual(new Set([6.5, 93.5]));
  });

  it("6 round + 3 long × 12 draws", async () => {
    const tables = await draws(base({ roundTables: 6, longTables: 3, seatsPerLong: 12 }));
    expect(tables.reduce((n, t) => n + t.seats, 0)).toBe(6 * 10 + 3 * 12);
  });

  it("10 round + 1 long draws — the long table lies along the bottom", async () => {
    const tables = await draws(base({ roundTables: 10, longTables: 1, seatsPerLong: 12 }));
    const longs = tables.filter((t) => t.kind === "long");
    expect(longs).toHaveLength(1);
    expect(longs[0].orient).toBe("h");
    expect(longs[0].y).toBe(89);
  });

  it("12 round × 8 + 2 long is refused WITH the reason", async () => {
    const problems = validateHallSpec(base({ roundTables: 12, seatsPerRound: 8, longTables: 2, seatsPerLong: 8 }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/Only one long table fits beside 9 to 16 round tables/);
    expect(longTablePlacement(12, 2)).toBe("none");
  });

  it("17+ round tables cannot take a long table — the reason says so", async () => {
    const problems = validateHallSpec(base({ roundTables: 20, longTables: 1 }));
    expect(problems[0]).toMatch(/do not fit beside 17 or more round tables/);
  });

  it("two 20-seat long tables on one side are too tall — the reason says so", async () => {
    const problems = validateHallSpec(base({ roundTables: 4, longTables: 4, seatsPerLong: 20 }));
    expect(problems[0]).toMatch(/too tall to stack/);
  });

  it("4 long × 10 seats draws (two per side)", async () => {
    const tables = await draws(base({ roundTables: 8, longTables: 4, seatsPerLong: 10 }));
    expect(tables.filter((t) => t.kind === "long")).toHaveLength(4);
  });
});

describe("dance floor resolution", () => {
  it("a dance floor that does not fit comes back with HOW to get it", async () => {
    const { danceFloor, notes, danceFloorFix } = generateLayout(
      base({ roundTables: 12, danceFloor: true }),
    );
    expect(danceFloor).toBe(false);
    expect(notes.join(" ")).toMatch(/No dance floor fits/);
    // v2.7: 9–12 tables are offered the centre clearing instead of
    // shrinking to 8 — the floor is kept. v2.28: at the wider row
    // pitch the bottom middle table clears the floor, so the
    // clearing costs 2 tables in a 12-table hall (not 3) and the
    // fix keeps 10.
    expect(danceFloorFix).toEqual({ action: "reserve-centre-clearing", roundTables: 10 });
    // And applying the fix gives a hall WITH a dance floor.
    expect(
      generateLayout(base({ roundTables: 12, danceFloor: true, danceFloorClearing: true })).danceFloor,
    ).toBe(true);
    // And with 8 round tables the same request HAS a dance floor.
    expect(generateLayout(base({ roundTables: 8, danceFloor: true })).danceFloor).toBe(true);
    // Above 12 tables the old reduce-to-8 fix is still offered.
    expect(generateLayout(base({ roundTables: 14, danceFloor: true })).danceFloorFix).toEqual({
      action: "reduce-round-to-8",
      roundTables: 8,
    });
  });

  it("turning the dance floor off keeps it off", async () => {
    expect(generateLayout(base({ roundTables: 8, danceFloor: false })).danceFloor).toBe(false);
  });

  it("a generated layout still passes the strict gate", async () => {
    const { tables } = generateLayout(
      base({ roundTables: 25, seatsPerRound: 12, danceFloor: true }),
    );
    expect(validateCustomLayout(tables)).toEqual([]);
  });
});

describe("route table cap (v2.5, A1 — the cap that blocked big halls live)", () => {
  const theme = {
    bg: "#FAF6EF",
    surface: "#FFFDF8",
    ink: "#3B2A1E",
    muted: "#6B543F",
    gold: "#C9A227",
    goldDeep: "#B08D3C",
    burgundy: "#6D1A2D",
  };
  function postCustom(layout: unknown[]) {
    const req = new NextRequest(new URL("http://localhost/api/events"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Route Cap Hall",
        date: "2027-06-20T19:00:00",
        customVenue: { name: "Route Cap Hall", layout, theme },
      }),
    });
    return POST(req);
  }

  it("a 30-table hall (30 round x 10) creates the event — 201", async () => {
    const { tables } = generateLayout(base({ roundTables: 30, seatsPerRound: 10 }));
    expect(tables).toHaveLength(30);
    const res = await postCustom(tables);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.event.name).toBe("Route Cap Hall");
  });

  it("8 round + 4 long (the max long count) creates the event — 201", async () => {
    const { tables } = generateLayout(
      base({ roundTables: 8, seatsPerRound: 8, longTables: 4, seatsPerLong: 10 }),
    );
    expect(tables).toHaveLength(12);
    const res = await postCustom(tables);
    expect(res.status).toBe(201);
  });

  it("35 tables are refused by the schema — 400, not a geometry error", async () => {
    const { tables } = generateLayout(base({ roundTables: 30, seatsPerRound: 10 }));
    const extra = Array.from({ length: 5 }, (_, i) => ({
      ...tables[0],
      label: `X-${i}`,
      x: 50,
      y: 50,
    }));
    const res = await postCustom([...tables, ...extra]);
    expect(res.status).toBe(400);
  });
});

describe("hall refusal reasons translate (v2.5, A1)", () => {
  // The creation form used to swallow the generator's specific reason
  // and show a generic "couldn't draw that hall" — the UI driver
  // caught it live. Every reason validateHallSpec can throw must have
  // an Arabic translation, so the Arabic form shows the reason too.
  const failingSpecs: Array<[string, HallSpec]> = [
    ["round range", { roundTables: 31, seatsPerRound: 8, longTables: 0, seatsPerLong: 8, vipTables: 0, danceFloor: false }],
    ["round seats", { roundTables: 8, seatsPerRound: 5, longTables: 0, seatsPerLong: 8, vipTables: 0, danceFloor: false }],
    ["long range", { roundTables: 8, seatsPerRound: 8, longTables: 9, seatsPerLong: 8, vipTables: 0, danceFloor: false }],
    ["long seats", { roundTables: 8, seatsPerRound: 8, longTables: 1, seatsPerLong: 5, vipTables: 0, danceFloor: false }],
    ["vip range", { roundTables: 8, seatsPerRound: 8, longTables: 0, seatsPerLong: 8, vipTables: 5, danceFloor: false }],
    ["dance floor flag", { roundTables: 8, seatsPerRound: 8, longTables: 0, seatsPerLong: 8, vipTables: 0, danceFloor: "yes" as unknown as boolean }],
    ["no tables", { roundTables: 0, seatsPerRound: 8, longTables: 0, seatsPerLong: 8, vipTables: 0, danceFloor: false }],
    ["vip over round", { roundTables: 1, seatsPerRound: 8, longTables: 0, seatsPerLong: 8, vipTables: 2, danceFloor: false }],
    ["over 300 seats", { roundTables: 30, seatsPerRound: 10, longTables: 1, seatsPerLong: 10, vipTables: 0, danceFloor: false }],
    ["long beside 17+", { roundTables: 17, seatsPerRound: 8, longTables: 1, seatsPerLong: 8, vipTables: 0, danceFloor: false }],
    ["two longs beside 12", { roundTables: 12, seatsPerRound: 8, longTables: 2, seatsPerLong: 8, vipTables: 0, danceFloor: false }],
    ["tall longs", { roundTables: 4, seatsPerRound: 8, longTables: 4, seatsPerLong: 20, vipTables: 0, danceFloor: false }],
  ];
  it("every reason has an Arabic translation and stays English in English", async () => {
    const { dicts, translateKnownMessage } = await import("@/lib/i18n");
    for (const [label, spec] of failingSpecs) {
      const problems = validateHallSpec(spec);
      expect(problems.length, label).toBeGreaterThan(0);
      for (const reason of problems) {
        expect(translateKnownMessage(reason, dicts.ar), `${label}: ${reason}`).not.toBe(reason);
        expect(translateKnownMessage(reason, dicts.en), `${label}: ${reason}`).toBe(reason);
      }
    }
  });
});

describe("spec features as first-class geometry (v2.24)", () => {
  it("a screen draws a SCREEN zone above a lowered stage — and the hall still passes the gate", async () => {
    const { featuresForLayout, specFeatures } = await import("@/features/seating");
    const { checkLayout } = await import("@/features/seating");
    const spec = base({ screen: true });
    const made = generateLayout(spec);
    const screen = made.features.find((f) => f.label === "SCREEN");
    expect(screen).toMatchObject({ x0: 30, x1: 70, y0: 2, y1: 5 });
    // The stage compresses below the screen (y 5–9 instead of
    // y 2–9) instead of being covered by it — SeatMap would drop
    // the stage chip if a feature sat on the stage band with no
    // STAGE feature, and the rows never move for a screen.
    const stage = made.features.find((f) => f.label === "STAGE");
    expect(stage).toMatchObject({ y0: 5, y1: 9 });
    // The same list comes back from the shared helpers — preview,
    // generator and persistence build from one function.
    expect(specFeatures(spec, made.danceFloor)).toEqual(made.features);
    expect(featuresForLayout(spec, made.tables)).toEqual(made.features);
    for (const w of [560, 358, 326, 256]) {
      expect(checkLayout(made.tables, w, made.features)).toEqual([]);
    }
  });

  it("an auction area draws an AUCTION zone at the front corner", async () => {
    const spec = base({ auctionArea: true });
    const made = generateLayout(spec);
    expect(made.features.find((f) => f.label === "AUCTION")).toMatchObject({
      x0: 86, x1: 98, y0: 2, y1: 9,
    });
    for (const w of [560, 358, 326, 256]) {
      expect(checkLayout(made.tables, w, made.features)).toEqual([]);
    }
  });

  it("a stage on the right pushes the auction area to the front left", async () => {
    const made = generateLayout(base({ stagePosition: "right", auctionArea: true }));
    expect(made.features.find((f) => f.label === "STAGE")).toMatchObject({
      x0: 42, x1: 98,
    });
    expect(made.features.find((f) => f.label === "AUCTION")).toMatchObject({
      x0: 2, x1: 14, y0: 2, y1: 9,
    });
    for (const w of [560, 358, 326, 256]) {
      expect(checkLayout(made.tables, w, made.features)).toEqual([]);
    }
  });

  it("stage left / right and entrance left / right move their boxes", async () => {
    const { stageFeatureFor, entranceFeatureFor } = await import("@/features/seating");
    expect(stageFeatureFor(base({ stagePosition: "left" }))).toMatchObject({ x0: 2, x1: 58 });
    expect(stageFeatureFor(base({ stagePosition: "right" }))).toMatchObject({ x0: 42, x1: 98 });
    expect(stageFeatureFor(base({ stagePosition: "front" }))).toMatchObject({ x0: 22, x1: 78 });
    expect(entranceFeatureFor(base({ entrancePosition: "left" }))).toMatchObject({ x0: 2, x1: 28 });
    expect(entranceFeatureFor(base({ entrancePosition: "right" }))).toMatchObject({ x0: 72, x1: 98 });
    expect(entranceFeatureFor(base({ entrancePosition: "centre" }))).toMatchObject({ x0: 37, x1: 63 });
    const made = generateLayout(
      base({ stagePosition: "left", entrancePosition: "right" }),
    );
    for (const w of [560, 358, 326, 256]) {
      expect(checkLayout(made.tables, w, made.features)).toEqual([]);
    }
  });

  it("stage/entrance 'back' is NOT drawn — the boxes stay at the front / bottom (reported, not faked)", async () => {
    // A stage at the back (by the entrance) would need the whole hall
    // mirrored — rows face the stage. This version draws one
    // orientation only, so the position falls back to the default
    // instead of drawing a stage the host did not ask for.
    const { stageFeatureFor, entranceFeatureFor } = await import("@/features/seating");
    expect(stageFeatureFor(base({ stagePosition: "back" }))).toMatchObject({ x0: 22, x1: 78 });
    expect(entranceFeatureFor(base({ entrancePosition: "back" }))).toMatchObject({ x0: 37, x1: 63 });
  });

  it("a screen hall still draws at 30 round tables — the rows never move for a screen", async () => {
    const made = generateLayout(base({ roundTables: 30, seatsPerRound: 10, screen: true }));
    expect(made.tables).toHaveLength(30);
    for (const w of [560, 358, 326, 256]) {
      expect(checkLayout(made.tables, w, made.features)).toEqual([]);
    }
  });

  it("featuresForLayout follows the finished tables — a table on the floor removes it", async () => {
    const { featuresForLayout } = await import("@/features/seating");
    const spec = base({ danceFloor: true });
    const made = generateLayout(spec);
    expect(made.danceFloor).toBe(true);
    expect(featuresForLayout(spec, made.tables).some((f) => f.label === "DANCE FLOOR")).toBe(true);
    // Move one table onto the floor: the floor leaves the list.
    const covered = made.tables.map((t, i) =>
      i === 0 ? { ...t, x: 50, y: 50 } : t,
    );
    expect(featuresForLayout(spec, covered).some((f) => f.label === "DANCE FLOOR")).toBe(false);
    // ...and the screen / auction area survive the move.
    const withScreen = base({ danceFloor: true, screen: true, auctionArea: true });
    const made2 = generateLayout(withScreen);
    const covered2 = made2.tables.map((t, i) =>
      i === 0 ? { ...t, x: 50, y: 50 } : t,
    );
    const feats = featuresForLayout(withScreen, covered2);
    expect(feats.some((f) => f.label === "DANCE FLOOR")).toBe(false);
    expect(feats.some((f) => f.label === "SCREEN")).toBe(true);
    expect(feats.some((f) => f.label === "AUCTION")).toBe(true);
  });
});
