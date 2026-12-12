/**
 * Deleted-event tombstones on the Postgres path (v2.4, item 5) —
 * pg-mem through the same sync bridge production uses.
 *
 * The v2.2.1 lesson: SQLite never enforces foreign keys and accepts
 * dialect the translator may not, so a delete path that passes on
 * SQLite can fail on live Neon. The tombstone inserts use
 * `INSERT OR IGNORE` (translated to `ON CONFLICT DO NOTHING`); this
 * proves the whole delete + tombstone transaction works on the
 * Postgres dialect, and that a booked event deletes cleanly there.
 */
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import {
  createEvent,
  deleteEvent,
  getDeletedEvent,
  getDeletedEventByToken,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";

const require = createRequire(import.meta.url);

beforeAll(async () => {
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

describe("deleteEvent tombstones on the Postgres path", () => {
  it("deletes a booked event and writes both tombstones", async () => {
    const event = await createEvent({
      name: `Pg Tombstone ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Pg Guest", partySize: 1 }]);
    await holdSeat(guest.id, (await listSeats(event.id))[0].id);
    await confirmBooking(guest.id, "Meat", null);
    expect(await deleteEvent(event.id)).toBe(true);
    expect((await getDeletedEvent(event.id))?.eventName).toBe(event.name);
    expect((await getDeletedEventByToken(guest.token!))?.eventId).toBe(event.id);
    // Second delete: no event, tombstone intact.
    expect(await deleteEvent(event.id)).toBe(false);
    expect((await getDeletedEvent(event.id))?.eventName).toBe(event.name);
  });
});
