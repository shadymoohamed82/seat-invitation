/**
 * Custom venue on the Postgres path (v2.3) — pg-mem through the same
 * sync bridge production uses.
 *
 * The v2.2.1 lesson: SQLite never enforces foreign keys, so a
 * delete/cascade path that passes on SQLite can fail on live Neon.
 * The new paths here — creating an event from a custom venue (new
 * venue row + tables + seats), replacing a map (delete seats +
 * tables, re-insert), and deleting a custom-venue event that has a
 * confirmed booking + check-in — are all proven on pg-mem, which
 * DOES enforce FKs. The migrations that add layout_json / is_custom
 * are exercised here too (the pg probe path in migrateColumns).
 */
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  __setDbForTests,
  closeDb,
  createPgAdapter,
  getDb,
  row,
} from "@/lib/db";
import { createSyncPgClient } from "@/lib/pg-bridge";
import { createEvent, deleteEvent, getEvent, isVenueLayoutLocked, listSeats, listTables, updateVenueLayout } from "@/lib/events";
import { createCustomVenue, getVenue, listVenues, DEFAULT_VENUES } from "@/lib/venues";
import { generateLayout } from "@/lib/custom-venue";
import { DEFAULT_HALL_SPEC } from "@/lib/parse-venue";
import { duplicateEvent } from "@/lib/duplicate";
import { saveGuests } from "@/lib/guests";
import { confirmBooking, declineInvitation, holdSeat } from "@/lib/booking";
import { checkIn } from "@/lib/checkin";
import { newOperationId } from "@/lib/tokens";
import { POST as createEventRoute } from "@/app/api/events/route";
import type { Event } from "@/lib/types";

const require = createRequire(import.meta.url);

beforeAll(() => {
  const bridge = createSyncPgClient({
    mode: "pgmem",
    pgMemModulePath: require.resolve("pg-mem"),
  });
  __setDbForTests(createPgAdapter(bridge));
});

afterAll(() => {
  closeDb();
});

const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

function makePgCustomEvent(name: string): Event {
  const venue = createCustomVenue({ name: `${name} Hall`, layout: LAYOUT, theme: THEME });
  return createEvent({ name, date: "2027-03-12T19:00:00", venueId: venue.id });
}

describe("custom venues on the Postgres path", () => {
  it("migrates layout_json / is_custom and lists the four built-ins + custom rows", () => {
    expect(listVenues().filter((v) => !v.isCustom)).toHaveLength(9); // v2.6: 4 original + 5 hall types
    const venue = createCustomVenue({ name: "PG Hall", layout: LAYOUT, theme: THEME });
    expect(getVenue(venue.id)?.layoutJson).toEqual(LAYOUT);
    expect(getVenue(venue.id)?.isCustom).toBe(true);
  });

  it("creates a custom-venue event with the generated tables", () => {
    const event = makePgCustomEvent(`PG Custom ${Date.now()}`);
    expect(listTables(event.id)).toHaveLength(10);
    expect(listSeats(event.id)).toHaveLength(120);
  });

  it("the create route accepts a custom venue on the Postgres path", async () => {
    const req = new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `PG Route ${Date.now()}`,
        date: "2027-03-12T19:00:00",
        customVenue: { name: "PG Route Hall", layout: LAYOUT, theme: THEME },
      }),
    });
    const res = await createEventRoute(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(listSeats(data.event.id)).toHaveLength(120);
  });

  it("duplicate of a custom-venue event reuses the map on the Postgres path", () => {
    const event = makePgCustomEvent(`PG Dup ${Date.now()}`);
    const { event: copy } = duplicateEvent(event.id, {
      name: `PG Dup Copy ${Date.now()}`,
      date: "2028-03-12T19:00:00",
    });
    expect(copy.venueId).toBe(event.venueId);
    expect(listTables(copy.id).map((t) => t.label)).toEqual(
      listTables(event.id).map((t) => t.label),
    );
  });

  it("map edit replaces tables + seats while unlocked, and the venue row follows", () => {
    const event = makePgCustomEvent(`PG Edit ${Date.now()}`);
    const edited = LAYOUT.map((t) => (t.label === "T-01" ? { ...t, seats: 8 } : t));
    updateVenueLayout(event.id, edited);
    expect(listSeats(event.id)).toHaveLength(118);
    expect(getVenue(event.venueId)?.capacity).toBe(118);
  });

  it("map edit is refused once booked, and allowed again after decline", () => {
    const event = makePgCustomEvent(`PG Lock ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "PG Booker", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    expect(isVenueLayoutLocked(event.id)).toBe(true);
    // v2.5 (A12): the map is no longer frozen — editing is allowed
    // WITH a warning (confirmLocked), and refused without it.
    expect(() => updateVenueLayout(event.id, LAYOUT)).toThrow(/confirm/);
    expect(() =>
      updateVenueLayout(event.id, LAYOUT, { confirmLocked: true }),
    ).not.toThrow();
    // …and once the booking is gone (decline), the lock lifts.
    declineInvitation(guest.id);
    expect(isVenueLayoutLocked(event.id)).toBe(false);
    expect(() => updateVenueLayout(event.id, LAYOUT)).not.toThrow();
  });

  it("deletes a custom-venue event WITH a confirmed booking and a check-in (v2.2.1 lesson)", () => {
    const event = makePgCustomEvent(`PG Delete ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "PG Booked", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    const scanned = checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(scanned.ok).toBe(true);
    expect(deleteEvent(event.id)).toBe(true);
    expect(getEvent(event.id)).toBeUndefined();
    // The event's rows are gone…
    expect(
      row<{ n: number }>(
        getDb().prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    // …but the venue row itself survives — it is reusable ("Saved
    // halls"), only the event and its bookings go.
    expect(getVenue(event.venueId)?.layoutJson).toEqual(LAYOUT);
  });
});
