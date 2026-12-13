/**
 * Retired venues are refused as a NEW choice (v2.23 gap-close).
 *
 * The frontend round removed the Summit Hall (cinema rows) and the
 * Theatre Hall (300 straight rows) from every picker, but the API
 * still accepted their ids: a crafted POST /api/events with
 * venueId "summit-hall" created a brand-new cinema event, and a
 * crafted venue-change did the same. The removal is only complete
 * with a server-side refusal on both routes that accept a NEW venue
 * choice.
 *
 * The refusal lives in the ROUTE layer only, deliberately NOT in
 * the service layer: createEvent / changeEventVenue / duplicateEvent
 * must keep building legacy events (an existing cinema event keeps
 * working, and duplicating one preserves its venue and rows — see
 * tests/layout-cinema.test.ts and tests/settings.test.ts, which assert
 * exactly that at the service layer). Only a host picking a venue
 * afresh through the API is refused.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import {
  createEvent,
  createEventWithHostSecret,
  getEvent,
} from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { duplicateEvent } from "@/features/events";
import { RETIRED_VENUE_IDS } from "@/features/seating";
import { generateRowsLayout } from "@/features/seating";
import { POST as createRoute } from "@/app/api/events/route";
import { POST as changeVenueRoute } from "@/app/api/events/[id]/venue-layout/route";
import { POST as duplicateRoute } from "@/app/api/events/[id]/duplicate/route";

await useTempDb();

function futureDate(days = 30): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

/** A venue row as a pre-retirement database would hold it (same row
 * tests/layout-cinema.test.ts seeds for the Summit Hall). */
async function insertLegacySummitHall(): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT OR IGNORE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0)`,
    )
    .run(
      "summit-hall",
      "The Summit Hall",
      "Cairo",
      128,
      "cinema",
      "",
      "Cinema rows · Main screen · Keynotes",
      JSON.stringify({
        bg: "#12151F",
        surface: "#1A1E2A",
        ink: "#F2EBD8",
        muted: "#A8AFC4",
        gold: "#D4AF37",
        goldDeep: "#B08D3C",
        burgundy: "#8E2438",
      }),
    );
}

/** The pre-retirement Theatre Hall row: hall_type "theatre", its
 * 15 straight rows stored as layout_json (the shape its generator
 * produced), layout "round" like every hall-type row. */
async function insertLegacyTheatreHall(): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT OR IGNORE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0)`,
    )
    .run(
      "theatre-hall",
      "Theatre Hall",
      "Cairo",
      300,
      "round",
      "",
      "Straight rows · 300 seats",
      JSON.stringify({
        bg: "#14100D",
        surface: "#1E1813",
        ink: "#F5EEDD",
        muted: "#B9A888",
        gold: "#D4AF37",
        goldDeep: "#B08D3C",
        burgundy: "#8E2438",
      }),
      JSON.stringify(generateRowsLayout(15, 20, 2)),
      "theatre",
    );
}

async function postCreate(venueId: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await createRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Retired Test Dinner", date: futureDate(), venueId }),
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("retired venues are refused as a new choice", () => {
  it("names exactly the retired ids (cabaret added 2026-12-13)", () => {
    expect(RETIRED_VENUE_IDS).toEqual(["summit-hall", "theatre-hall", "cabaret-hall"]);
  });

  it("refuses summit-hall at creation even when no such row exists — 400, not 404", async () => {
    // This test runs before any seeding in this file: a fresh
    // database never seeded summit-hall, so a lookup-based guard
    // would answer 404 "Venue not found" (or, on an old database
    // that still holds the row, 201). The refusal is on the id
    // itself, so it is 400 either way.
    const { status, body } = await postCreate("summit-hall");
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
  });

  it("refuses summit-hall (cinema) at creation when the row still exists", async () => {
    await insertLegacySummitHall();
    const { status, body } = await postCreate("summit-hall");
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
    // No event was created for it.
    const db = await getDb();
    const found = await db
      .prepare(`SELECT COUNT(*) AS n FROM events WHERE venue_id = ?`)
      .get("summit-hall");
    expect((found as { n: number }).n).toBe(0);
  });

  it("refuses theatre-hall at creation when the row still exists", async () => {
    await insertLegacyTheatreHall();
    const { status, body } = await postCreate("theatre-hall");
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
    const db = await getDb();
    const found = await db
      .prepare(`SELECT COUNT(*) AS n FROM events WHERE venue_id = ?`)
      .get("theatre-hall");
    expect((found as { n: number }).n).toBe(0);
  });

  it("still creates an event on a valid venue", async () => {
    const { status, body } = await postCreate("grand-hall");
    expect(status).toBe(201);
    expect(typeof body.event).toBe("object");
    const event = (await getEvent((body.event as { id: string }).id))!;
    expect(event.venueId).toBe("grand-hall");
  });

  it("refuses a venue change to a retired id, and keeps the old venue", async () => {
    await insertLegacySummitHall();
    await insertLegacyTheatreHall();
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Change Test Dinner",
      date: futureDate(),
      venueId: "grand-hall",
    });
    for (const retiredId of ["summit-hall", "theatre-hall", "cabaret-hall"]) {
      const res = await changeVenueRoute(
        new NextRequest(
          `http://localhost/api/events/${event.id}/venue-layout?host=${hostSecret}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ venueId: retiredId }),
          },
        ),
        { params: Promise.resolve({ id: event.id }) },
      );
      expect(res.status, `change to ${retiredId}`).toBe(400);
      expect(((await res.json()) as Record<string, unknown>).code).toBe("VALIDATION_FAILED");
    }
    expect((await getEvent(event.id))?.venueId).toBe("grand-hall");
  });

  it("still changes the venue to a valid hall", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Change OK Dinner",
      date: futureDate(),
      venueId: "grand-hall",
    });
    const res = await changeVenueRoute(
      new NextRequest(
        `http://localhost/api/events/${event.id}/venue-layout?host=${hostSecret}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ venueId: "gala-hall" }),
        },
      ),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(200);
    expect((await getEvent(event.id))?.venueId).toBe("gala-hall");
  });

  it("duplicating an existing cinema event still preserves its venue and rows", async () => {
    await insertLegacySummitHall();
    const source = await createEvent({
      name: `Legacy Summit ${Date.now()}`,
      date: "2027-04-10T09:00:00",
      venueId: "summit-hall",
    });
    // Service layer: the copy keeps the retired venue (a copy is not
    // a new choice).
    const { event: copy } = await duplicateEvent(source.id, {
      name: `Legacy Summit Copy ${Date.now()}`,
      date: "2028-04-10T09:00:00",
    });
    expect(copy.venueId).toBe("summit-hall");
    const tables = await listTablesWithSeats(copy.id);
    expect(tables).toHaveLength(8);
    expect(tables.every((t) => t.kind === "row")).toBe(true);
    expect(tables.reduce((n, t) => n + t.seats.length, 0)).toBe(128);
  });

  it("duplicating an existing cinema event through the route still preserves it", async () => {
    await insertLegacySummitHall();
    const { event: source, hostSecret } = await createEventWithHostSecret({
      name: `Legacy Summit Route ${Date.now()}`,
      date: "2027-04-10T09:00:00",
      venueId: "summit-hall",
    });
    const res = await duplicateRoute(
      new NextRequest(
        `http://localhost/api/events/${source.id}/duplicate?host=${hostSecret}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `Legacy Summit Route Copy ${Date.now()}`,
            date: "2028-04-10T09:00:00",
          }),
        },
      ),
      { params: Promise.resolve({ id: source.id }) },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { event: { id: string; venueId: string } };
    expect(body.event.venueId).toBe("summit-hall");
    const tables = await listTablesWithSeats(body.event.id);
    expect(tables).toHaveLength(8);
    expect(tables.reduce((n, t) => n + t.seats.length, 0)).toBe(128);
  });
});
