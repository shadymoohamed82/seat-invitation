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
import { __setDbForTests, closeDb, createPgAdapter } from "@/lib/db";
import { createSyncPgClient } from "@/lib/pg-bridge";
import { createEvent, deleteEvent, getDeletedEvent, getDeletedEventByToken, listSeats } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import { holdSeat, confirmBooking } from "@/lib/booking";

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

describe("deleteEvent tombstones on the Postgres path", () => {
  it("deletes a booked event and writes both tombstones", () => {
    const event = createEvent({
      name: `Pg Tombstone ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = saveGuests(event.id, [{ name: "Pg Guest", partySize: 1 }]);
    holdSeat(guest.id, listSeats(event.id)[0].id);
    confirmBooking(guest.id, "Meat", null);
    expect(deleteEvent(event.id)).toBe(true);
    expect(getDeletedEvent(event.id)?.eventName).toBe(event.name);
    expect(getDeletedEventByToken(guest.token!)?.eventId).toBe(event.id);
    // Second delete: no event, tombstone intact.
    expect(deleteEvent(event.id)).toBe(false);
    expect(getDeletedEvent(event.id)?.eventName).toBe(event.name);
  });
});
