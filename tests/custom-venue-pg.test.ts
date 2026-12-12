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
  getDb,
  row,
} from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import {
  createEvent,
  deleteEvent,
  getEvent,
} from "@/features/events";
import {
  isVenueLayoutLocked,
  listSeats,
  listTables,
  updateVenueLayout,
} from "@/features/seating";
import { createCustomVenue, getVenue, listVenues, DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { duplicateEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { confirmBooking, declineInvitation, holdSeat } from "@/features/seating";
import { checkIn } from "@/lib/checkin";
import { newOperationId } from "@/lib/tokens";
import { POST as createEventRoute } from "@/app/api/events/route";
import type { Event } from "@/lib/types";

const require = createRequire(import.meta.url);

beforeAll(async () => {
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

async function makePgCustomEvent(name: string): Promise<Event> {
  const venue = await createCustomVenue({ name: `${name} Hall`, layout: LAYOUT, theme: THEME });
  return createEvent({ name, date: "2027-03-12T19:00:00", venueId: venue.id });
}

describe("custom venues on the Postgres path", () => {
  it("migrates layout_json / is_custom and lists the four built-ins + custom rows", async () => {
    expect((await listVenues()).filter((v) => !v.isCustom)).toHaveLength(7); // v2.6: 4 original + 5 hall types; v2.23: Summit + Theatre retired
    const venue = await createCustomVenue({ name: "PG Hall", layout: LAYOUT, theme: THEME });
    expect((await getVenue(venue.id))?.layoutJson).toEqual(LAYOUT);
    expect((await getVenue(venue.id))?.isCustom).toBe(true);
  });

  it("creates a custom-venue event with the generated tables", async () => {
    const event = await makePgCustomEvent(`PG Custom ${Date.now()}`);
    expect(await listTables(event.id)).toHaveLength(10);
    expect(await listSeats(event.id)).toHaveLength(120);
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
    expect(await listSeats(data.event.id)).toHaveLength(120);
  });

  it("duplicate of a custom-venue event reuses the map on the Postgres path", async () => {
    const event = await makePgCustomEvent(`PG Dup ${Date.now()}`);
    const { event: copy } = await duplicateEvent(event.id, {
      name: `PG Dup Copy ${Date.now()}`,
      date: "2028-03-12T19:00:00",
    });
    expect(copy.venueId).toBe(event.venueId);
    expect((await listTables(copy.id)).map((t) => t.label)).toEqual(
      (await listTables(event.id)).map((t) => t.label),
    );
  });

  it("map edit replaces tables + seats while unlocked, and the venue row follows", async () => {
    const event = await makePgCustomEvent(`PG Edit ${Date.now()}`);
    const edited = LAYOUT.map((t) => (t.label === "T-01" ? { ...t, seats: 8 } : t));
    await updateVenueLayout(event.id, edited);
    expect(await listSeats(event.id)).toHaveLength(118);
    expect((await getVenue(event.venueId))?.capacity).toBe(118);
  });

  it("map edit is refused once booked, and allowed again after decline", async () => {
    const event = await makePgCustomEvent(`PG Lock ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "PG Booker", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    expect(await isVenueLayoutLocked(event.id)).toBe(true);
    // v2.5 (A12): the map is no longer frozen — editing is allowed
    // WITH a warning (confirmLocked), and refused without it.
    await expect(updateVenueLayout(event.id, LAYOUT)).rejects.toThrow(/confirm/);
    await updateVenueLayout(event.id, LAYOUT, { confirmLocked: true });
    // …and once the booking is gone (decline), the lock lifts.
    await declineInvitation(guest.id);
    expect(await isVenueLayoutLocked(event.id)).toBe(false);
    await updateVenueLayout(event.id, LAYOUT);
  });

  it("deletes a custom-venue event WITH a confirmed booking and a check-in (v2.2.1 lesson)", async () => {
    const event = await makePgCustomEvent(`PG Delete ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "PG Booked", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const scanned = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(scanned.ok).toBe(true);
    expect(await deleteEvent(event.id)).toBe(true);
    expect(await getEvent(event.id)).toBeUndefined();
    // The event's rows are gone…
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    // …but the venue row itself survives — it is reusable ("Saved
    // halls"), only the event and its bookings go.
    expect((await getVenue(event.venueId))?.layoutJson).toEqual(LAYOUT);
  });
});
