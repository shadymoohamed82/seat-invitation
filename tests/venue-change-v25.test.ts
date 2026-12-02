/**
 * Venue change + locked-map edit (v2.5, A12): booked guests keep
 * their seats where the new hall still has them; guests whose seat
 * disappears go back to INVITED. The Postgres path proves the delete
 * order (bookings before seats — the v2.2.1 lesson).
 */
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, closeDb, createPgAdapter } from "@/lib/db";
import { createSyncPgClient } from "@/lib/pg-bridge";
import { saveGuests, getGuestById } from "@/lib/guests";
import { confirmBooking, holdSeat } from "@/lib/booking";
import {
  changeEventVenue,
  createEvent,
  getEvent,
  listSeats,
  listTables,
  updateVenueLayout,
} from "@/lib/events";
import { createCustomVenue, DEFAULT_VENUES } from "@/lib/venues";
import { generateLayout } from "@/lib/custom-venue";
import { DEFAULT_HALL_SPEC } from "@/lib/parse-venue";

useTempDb();

function bookFirstSeat(eventId: string, name: string, partySize = 1) {
  const [guest] = saveGuests(eventId, [{ name, partySize }]);
  const seat = listSeats(eventId).find((s) => s.status === "FREE")!;
  holdSeat(guest.id, seat.id);
  confirmBooking(guest.id, "Meat", null);
  return { guest, seat };
}

describe("changeEventVenue", () => {
  it("moves the event to a new venue and keeps booked seats that still exist", () => {
    const event = makeEvent(`Move ${Date.now()}`);
    const { guest, seat } = bookFirstSeat(event.id, "Keeper");
    // Grand Hall T-01 seat 1 also exists in the Metropolitan Ballroom
    // (same round layout) — the booking survives the move.
    const { event: moved, moved: movedGuests } = changeEventVenue(
      event.id,
      "metropolitan-ballroom",
      { confirmLocked: true },
    );
    expect(moved.venueId).toBe("metropolitan-ballroom");
    expect(movedGuests).toEqual([]);
    const kept = listSeats(event.id).find(
      (s) => s.tableLabel === seat.tableLabel && s.label === seat.label,
    );
    expect(kept?.status).toBe("BOOKED");
    expect(kept?.bookedByGuestId).toBe(guest.id);
    expect(getGuestById(guest.id)?.status).toBe("CONFIRMED");
  });

  it("guests whose seat disappears go back to INVITED and are named", () => {
    const event = makeEvent(`Move lose ${Date.now()}`);
    const { guest } = bookFirstSeat(event.id, "Loser");
    // The Summit Hall is cinema rows A–H: no T-01 table exists there.
    const { moved: movedGuests } = changeEventVenue(event.id, "summit-hall", {
      confirmLocked: true,
    });
    expect(movedGuests).toEqual([{ guestId: guest.id, guestName: "Loser" }]);
    expect(getGuestById(guest.id)?.status).toBe("INVITED");
    expect(listSeats(event.id).filter((s) => s.status === "BOOKED")).toHaveLength(0);
  });

  it("refuses without confirmLocked while seats are booked", () => {
    const event = makeEvent(`Move refuse ${Date.now()}`);
    bookFirstSeat(event.id, "Booked");
    expect(() => changeEventVenue(event.id, "metropolitan-ballroom")).toThrow(/confirm/);
    expect(getEvent(event.id)?.venueId).toBe("grand-hall");
  });

  it("changing to the same venue is a no-op", () => {
    const event = makeEvent(`Move same ${Date.now()}`);
    const { moved } = changeEventVenue(event.id, "grand-hall");
    expect(moved).toEqual([]);
  });
});

describe("locked map edit remaps bookings", () => {
  it("a guest keeps their seat when the new map still has it, loses it when not", () => {
    const venue = createCustomVenue({
      name: `Remap Hall ${Date.now()}`,
      layout: generateLayout(DEFAULT_HALL_SPEC).tables,
      theme: DEFAULT_VENUES[0].theme,
      photo: null,
    });
    const event = createEvent({
      name: `Remap ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: venue.id,
    });
    const { guest, seat } = bookFirstSeat(event.id, "Remap Guest");
    // Rebuild the same layout minus the guest's table: their seat is gone.
    const tables = listTables(event.id);
    const seats = listSeats(event.id);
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
    const { moved } = updateVenueLayout(event.id, newLayout, { confirmLocked: true });
    expect(moved).toEqual([{ guestId: guest.id, guestName: "Remap Guest" }]);
    expect(getGuestById(guest.id)?.status).toBe("INVITED");
  });
});

describe("venue change on the Postgres path (delete order)", () => {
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

  it("moves a booked event without a foreign-key violation", () => {
    const event = makeEvent(`PG move ${Date.now()}`);
    const { guest } = bookFirstSeat(event.id, "PG Keeper");
    const { moved } = changeEventVenue(event.id, "metropolitan-ballroom", {
      confirmLocked: true,
    });
    expect(moved).toEqual([]);
    expect(getGuestById(guest.id)?.status).toBe("CONFIRMED");
  });
});
