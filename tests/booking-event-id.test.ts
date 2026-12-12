/**
 * S-10 (step 1) — every new booking carries its event_id
 * (full-team round, Phase 2).
 *
 * Migration 010 added composite FKs on bookings (guest_id,
 * event_id) and (seat_id, event_id) — but booking.ts / events.ts
 * inserted bookings WITHOUT event_id, so every new row was NULL
 * and MATCH SIMPLE skipped the check entirely: only the backfilled
 * old rows were actually constrained. This test pins the writer
 * side: confirmBooking, assignSeatToGuest and changeSeatAndMeal
 * all store the guest's event_id on the booking row, so 010's FKs
 * check new bookings too.
 *
 * The two events.ts INSERT sites (map-edit rebook paths in
 * updateVenueLayout / changeEventVenue) set event_id too — same
 * round, same 000-only tolerance — pinned by the rebook tests
 * below. Migration 011 itself (the seats.booked_by / held_by
 * composite FKs, which needed the deleteEvent / resetDemoEvent
 * reorder first) is pinned in tests/cross-event-fk.test.ts (the
 * flipped 011 test there). bookings.event_id stays NULLABLE until
 * every writer sets it; a later migration can then make it NOT NULL.
 *
 * The writers also tolerate a 000-only database (no event_id
 * column yet): the migration-upgrade tests build fixtures on one
 * and run the booking service layer there. Without the tolerance
 * confirmBooking threw "table bookings has no column named
 * event_id" and broke the upgrade test + the P1-9 010-upgrade
 * test — pinned by the last describe block below.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, __setDbForTests, getDb, openDb } from "@/lib/db";
import { applyMigrations, MIGRATIONS_DIR } from "@/lib/migrations";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { createEvent } from "@/features/events";
import {
  changeEventVenue,
  listSeats,
  updateVenueLayout,
} from "@/features/seating";
import { createCustomVenue, DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import {
  assignSeatToGuest,
  changeSeatAndMeal,
  confirmBooking,
  holdSeat,
} from "@/features/seating";

await useTempDb();

async function bookingEventIds(guestId: string): Promise<(string | null)[]> {
  const db = await getDb();
  const rows = (await db
    .prepare(`SELECT event_id FROM bookings WHERE guest_id = ?`)
    .all(guestId)) as { event_id: string | null }[];
  return rows.map((r) => r.event_id);
}

describe("S-10 — new bookings carry event_id", () => {
  it("confirmBooking stores the event_id", async () => {
    const event = await makeEvent(`Confirm EventId ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Booked", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat dish", null);
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
  });

  it("assignSeatToGuest stores the event_id", async () => {
    const event = await makeEvent(`Assign EventId ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "VIP", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await assignSeatToGuest(event.id, guest.id, seat.id);
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
  });

  it("changeSeatAndMeal stores the event_id on the new booking (and on a meal-only change)", async () => {
    const event = await makeEvent(`Change EventId ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Mover", partySize: 1 }]);
    const seats = await listSeats(event.id);
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat dish", null);
    await changeSeatAndMeal(guest.id, [seats[1].id], "Vegetarian dish");
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
    // Meal-only change (no new seats): the re-inserted booking
    // keeps the event_id too.
    await changeSeatAndMeal(guest.id, [], "Meat dish");
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
  });

  it("updateVenueLayout rebook stores the event_id on the re-inserted booking", async () => {
    const layout = generateLayout(DEFAULT_HALL_SPEC).tables;
    const venue = await createCustomVenue({
      name: `Rebook Hall ${Date.now()}`,
      layout,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const event = await createEvent({
      name: `Rebook Layout ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const [guest] = await saveGuests(event.id, [{ name: "Booked", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat dish", null);
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
    // Same layout, locked map: the guest keeps their exact seat and
    // the booking is re-inserted by the map-edit path.
    await updateVenueLayout(event.id, layout, { confirmLocked: true });
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
  });

  it("changeEventVenue rebook stores the event_id on the re-inserted booking", async () => {
    const layout = generateLayout(DEFAULT_HALL_SPEC).tables;
    const venueA = await createCustomVenue({
      name: `Rebook Hall A ${Date.now()}`,
      layout,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const venueB = await createCustomVenue({
      name: `Rebook Hall B ${Date.now()}`,
      layout,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const event = await createEvent({
      name: `Rebook Venue ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venueA.id,
    });
    const [guest] = await saveGuests(event.id, [{ name: "Booked", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat dish", null);
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
    // Same layout under a different venue: the guest keeps their
    // exact seat and the booking is re-inserted by the venue-change
    // path.
    await changeEventVenue(event.id, venueB.id, { confirmLocked: true });
    expect(await bookingEventIds(guest.id)).toEqual([event.id]);
  });
});

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-booking-${name}-`));
  return path.join(dir, "test.db");
}

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-booking-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

describe("S-10 — booking writers tolerate a 000-only database", () => {
  it("confirm / assign / change all work before migration 010 (booking written the old way)", async () => {
    // The migration-upgrade tests build fixtures on a 000-only
    // database and run the booking service layer there; before
    // the tolerance fix confirmBooking threw "table bookings has
    // no column named event_id" (migrations.test.ts upgrade test
    // + P1-9 010-upgrade test both failed on it).
    const file = tempFile("booking-000-only");
    await switchDb(file);
    const only000 = tempMigrationsDir(["000-baseline.sql"]);
    const applied = await applyMigrations(await openDb(), { migrationsDir: only000 });
    expect(applied.applied).toEqual(["000"]);
    const db = await getDb();
    const cols = (await db.prepare(`PRAGMA table_info(bookings)`).all()) as { name: string }[];
    expect(cols.map((c) => c.name)).not.toContain("event_id");

    // Confirm.
    const event = await makeEvent(`Confirm 000-only ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Booked", partySize: 1 }]);
    const seats = await listSeats(event.id);
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat dish", null);
    // Assign.
    const [guest2] = await saveGuests(event.id, [{ name: "VIP", partySize: 1 }]);
    await assignSeatToGuest(event.id, guest2.id, seats[1].id);
    // Change (guest 1 moves to a third seat).
    await changeSeatAndMeal(guest.id, [seats[2].id], "Vegetarian dish");

    const count = (await db.prepare(`SELECT COUNT(*) AS n FROM bookings`).get()) as { n: number };
    expect(count.n).toBe(2); // one booking per guest
    // Restore a fully migrated database for any test that follows.
    await useTempDb();
  });
});
