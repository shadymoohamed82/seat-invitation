/**
 * Schema widening (full-team round, Phase 2 — security P1-2 /
 * expansion X6): both tableSpecSchema copies accept square + oval.
 *
 * REGRESSION: v2.28 shipped square/oval tables in the editor and
 * generator, but both route schemas still said kind: round|long, so
 * the editor save 400d (VALIDATION_FAILED) any layout with a square
 * or oval table and POST /api/events refused a square/oval custom
 * venue. The v2.28 screens harness never caught it — its --custom
 * walk ran with zero writes.
 *
 * Fail-before: with kind: z.enum(["round", "long"]) both tests below
 * fail with 400 VALIDATION_FAILED ("Expected 'round' | 'long'");
 * after the widening both pass with the tables stored. "row" stays
 * OUT on purpose — retired shape, existing halls only (see the
 * coordinator's report: the S-26 sync test's "exactly the gate
 * kinds" expectation still needs reconciling with that decision).
 *
 * Runs on SQLite (node:sqlite), same harness as
 * tests/route-events-features.test.ts.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { DEFAULT_VENUES, getVenue } from "@/features/seating";
import { createEventWithHostSecret } from "@/features/events";
import {
  listTables,
  listTablesWithSeats,
} from "@/features/seating";
import { createCustomVenue } from "@/features/seating";
import { POST as createEventRoute } from "@/app/api/events/route";
import { PATCH as updateLayoutRoute } from "@/app/api/events/[id]/venue-layout/route";
import { useTempDb } from "./setup";

await useTempDb();

const THEME = DEFAULT_VENUES[0].theme;

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

/** A drawable mixed hall: rounds + one square + one oval. */
function mixedLayout() {
  const spec = {
    ...DEFAULT_HALL_SPEC,
    roundTables: 8,
    longTables: 0,
    squareTables: 1,
    seatsPerSquare: 8,
    ovalTables: 1,
    seatsPerOval: 10,
    danceFloor: false,
  };
  return generateLayout(spec).tables;
}

describe("POST /api/events — a square + oval custom venue saves (P1-2)", () => {
  it("creates the event (201) with the square and oval tables stored", async () => {
    const layout = mixedLayout();
    expect(layout.map((t) => t.kind).sort()).toEqual(
      expect.arrayContaining(["oval", "square"]),
    );
    const res = await createEventRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
        body: JSON.stringify({
          name: "Square Oval Dinner",
          date: "2027-03-12T19:00:00",
          customVenue: { name: "Square Oval Hall", layout, theme: THEME, photo: null },
        }),
      }),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string; venueId: string } };
    const stored = await getVenue(body.event.venueId);
    expect(stored?.layoutJson?.map((t) => t.kind).sort()).toEqual(
      expect.arrayContaining(["oval", "square"]),
    );
    const tables = await listTables(body.event.id);
    expect(tables.map((t) => t.kind).sort()).toEqual(
      expect.arrayContaining(["oval", "square"]),
    );
  });

  it("square at its minimum (4 seats) and oval at its minimum (6 seats) save too", async () => {
    const spec = {
      ...DEFAULT_HALL_SPEC,
      roundTables: 8,
      longTables: 0,
      squareTables: 1,
      seatsPerSquare: 4,
      ovalTables: 1,
      seatsPerOval: 6,
      danceFloor: false,
    };
    const layout = generateLayout(spec).tables;
    const res = await createEventRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
        body: JSON.stringify({
          name: "Min Seats Dinner",
          date: "2027-03-12T19:00:00",
          customVenue: { name: "Min Seats Hall", layout, theme: THEME, photo: null },
        }),
      }),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string; venueId: string } };
    const stored = await getVenue(body.event.venueId);
    expect(stored?.layoutJson?.find((t) => t.kind === "square")?.seats).toBe(4);
    expect(stored?.layoutJson?.find((t) => t.kind === "oval")?.seats).toBe(6);
  });

  it("over-max seat counts are still refused — validateCustomLayout stays the real guard", async () => {
    // The route schema allows seats 1–20; the per-kind limits live
    // in validateCustomLayout. A 9-seat square (max 8) and an
    // 11-seat oval (max 10) must both 400 here, not slip through.
    for (const [kind, seats] of [["square", 9], ["oval", 11]] as const) {
      const res = await createEventRoute(
        new NextRequest("http://localhost/api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
          body: JSON.stringify({
            name: "Over Max Dinner",
            date: "2027-03-12T19:00:00",
            customVenue: {
              name: "Over Max Hall",
              layout: [{ label: "T-01", kind, x: 50, y: 50, vip: false, seats }],
              theme: THEME,
              photo: null,
            },
          }),
        }),
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code?: string; error?: string };
      expect(body.code).toBe("VALIDATION_FAILED");
      expect(body.error).toMatch(/must hold/);
    }
  });

  it("still refuses the retired row shape (400)", async () => {
    const layout = mixedLayout();
    const rowLayout = [
      ...layout,
      { label: "T-99", kind: "row", x: 50, y: 50, vip: false, seats: 10 },
    ];
    const res = await createEventRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
        body: JSON.stringify({
          name: "Row Dinner",
          date: "2027-03-12T19:00:00",
          customVenue: { name: "Row Hall", layout: rowLayout, theme: THEME, photo: null },
        }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("VALIDATION_FAILED");
  });
});

describe("PATCH /api/events/[id]/venue-layout — a square + oval edit saves (P1-2)", () => {
  it("saves the edited layout (200) with the square and oval tables stored", async () => {
    const venue = await createCustomVenue({
      name: "Patch Hall",
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme: THEME,
      photo: null,
    });
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Patchable ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const edited = mixedLayout();
    const res = await updateLayoutRoute(
      new NextRequest(
        `http://localhost/api/events/${event.id}/venue-layout?host=${hostSecret}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
          body: JSON.stringify({ layout: edited }),
        },
      ),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(200);
    const tables = await listTables(event.id);
    expect(tables.map((t) => t.kind).sort()).toEqual(
      expect.arrayContaining(["oval", "square"]),
    );
  });

  it("saves a min-count edit too (square 4, oval 6)", async () => {
    const venue = await createCustomVenue({
      name: "Patch Min Hall",
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme: THEME,
      photo: null,
    });
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Patchable Min ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const spec = {
      ...DEFAULT_HALL_SPEC,
      roundTables: 8,
      longTables: 0,
      squareTables: 1,
      seatsPerSquare: 4,
      ovalTables: 1,
      seatsPerOval: 6,
      danceFloor: false,
    };
    const res = await updateLayoutRoute(
      new NextRequest(
        `http://localhost/api/events/${event.id}/venue-layout?host=${hostSecret}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
          body: JSON.stringify({ layout: generateLayout(spec).tables }),
        },
      ),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(200);
    const tables = await listTablesWithSeats(event.id);
    expect(tables.find((t) => t.kind === "square")?.seats.length).toBe(4);
    expect(tables.find((t) => t.kind === "oval")?.seats.length).toBe(6);
  });
});
