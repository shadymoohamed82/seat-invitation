/**
 * Venue change + locked-map edit (v2.5, A12): booked guests keep
 * their seats where the new hall still has them; guests whose seat
 * disappears go back to INVITED. The Postgres path proves the delete
 * order (bookings before seats — the v2.2.1 lesson).
 */
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, closeDb } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { saveGuests, getGuestById } from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import {
  createEvent,
  getEvent,
} from "@/features/events";
import {
  changeEventVenue,
  listSeats,
  listTables,
  updateVenueLayout,
} from "@/features/seating";
import { createCustomVenue, DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";

await useTempDb();

async function bookFirstSeat(eventId: string, name: string, partySize = 1) {
  const [guest] = await saveGuests(eventId, [{ name, partySize }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Meat", null);
  return { guest, seat };
}

describe("changeEventVenue", () => {
  it("moves the event to a new venue and keeps booked seats that still exist", async () => {
    const event = await makeEvent(`Move ${Date.now()}`);
    const { guest, seat } = await bookFirstSeat(event.id, "Keeper");
    // Grand Hall T-01 seat 1 also exists in the Metropolitan Ballroom
    // (same round layout) — the booking survives the move.
    const { event: moved, moved: movedGuests } = await changeEventVenue(
      event.id,
      "metropolitan-ballroom",
      { confirmLocked: true },
    );
    expect(moved.venueId).toBe("metropolitan-ballroom");
    expect(movedGuests).toEqual([]);
    const kept = (await listSeats(event.id)).find(
      (s) => s.tableLabel === seat.tableLabel && s.label === seat.label,
    );
    expect(kept?.status).toBe("BOOKED");
    expect(kept?.bookedByGuestId).toBe(guest.id);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
  });

  it("guests whose seat disappears go back to INVITED and are named", async () => {
    const event = await makeEvent(`Move lose ${Date.now()}`);
    const { guest } = await bookFirstSeat(event.id, "Loser");
    // A custom hall with no T-01 table: the booked seat disappears.
    const otherHall = await createCustomVenue({
      name: `Other Hall ${Date.now()}`,
      layout: [{ label: "X-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 }],
      theme: DEFAULT_VENUES[0].theme,
    });
    const { moved: movedGuests } = await changeEventVenue(event.id, otherHall.id, {
      confirmLocked: true,
    });
    expect(movedGuests).toEqual([{ guestId: guest.id, guestName: "Loser" }]);
    const released = await getGuestById(guest.id);
    expect(released?.status).toBe("INVITED");
    // The invitation link is intact (row 5, E8): same token, so the
    // released guest picks again from the link they already hold.
    expect(released?.token).toBe(guest.token);
    expect((await listSeats(event.id)).filter((s) => s.status === "BOOKED")).toHaveLength(0);
  });

  it("refuses without confirmLocked while seats are booked", async () => {
    const event = await makeEvent(`Move refuse ${Date.now()}`);
    await bookFirstSeat(event.id, "Booked");
    await expect(changeEventVenue(event.id, "metropolitan-ballroom")).rejects.toThrow(/confirm/);
    expect((await getEvent(event.id))?.venueId).toBe("grand-hall");
  });

  it("changing to the same venue is a no-op", async () => {
    const event = await makeEvent(`Move same ${Date.now()}`);
    const { moved } = await changeEventVenue(event.id, "grand-hall");
    expect(moved).toEqual([]);
  });
});

describe("locked map edit remaps bookings", () => {
  it("a guest keeps their seat when the new map still has it, loses it when not", async () => {
    const venue = await createCustomVenue({
      name: `Remap Hall ${Date.now()}`,
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const event = await createEvent({
      name: `Remap ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const { guest, seat } = await bookFirstSeat(event.id, "Remap Guest");
    // Rebuild the same layout minus the guest's table: their seat is gone.
    const tables = await listTables(event.id);
    const seats = await listSeats(event.id);
    const newLayout = tables
      .filter((t) => t.label !== seat.tableLabel)
      .map((t) => ({
        label: t.label,
        kind: t.kind as "round" | "long",
        x: t.x,
        y: t.y,
        vip: t.vip,
        seats: seats.filter((s) => s.tableLabel === t.label).length,
      }));
    const { moved } = await updateVenueLayout(event.id, newLayout, { confirmLocked: true });
    expect(moved).toEqual([{ guestId: guest.id, guestName: "Remap Guest" }]);
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");
  });
});

describe("venue change on the Postgres path (delete order)", () => {
  const require = createRequire(import.meta.url);
  beforeAll(async () => {
    await __setDbForTests(await createPgMemAdapter());
  });
  afterAll(async () => {
    await closeDb();
  });

  it("moves a booked event without a foreign-key violation", async () => {
    const event = await makeEvent(`PG move ${Date.now()}`);
    const { guest } = await bookFirstSeat(event.id, "PG Keeper");
    const { moved } = await changeEventVenue(event.id, "metropolitan-ballroom", {
      confirmLocked: true,
    });
    expect(moved).toEqual([]);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
  });
});
