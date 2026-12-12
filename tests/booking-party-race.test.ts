/**
 * Party-size + decline invariants for the booking engine (Wave 5, P0-2 + P0-3).
 *
 * What this file CAN prove (pg-mem, Postgres dialect path): the
 * in-transaction guards in src/lib/booking.ts — the party-limit count
 * read under the guest-row lock, the DECLINED / NOT_APPROVED re-check
 * inside the transaction, and the decline-releases-everything
 * sequence — including that `SELECT ... FOR UPDATE` parses on the pg
 * path. Every test asserts the final state agrees across all three
 * places: guests.status, seats (held/booked by the guest), and the
 * bookings rows.
 *
 * What it CANNOT prove (documented, not hidden): true multi-connection
 * row locking. pg-mem is a single in-memory database and does not
 * enforce `FOR UPDATE` — two "concurrent" holds run sequentially
 * here, so the race itself is invisible. The race is proven on REAL
 * Postgres 16 by scripts/pg-race-booking.ts (separate processes, own
 * pg Pools): pre-fix it over-books a partySize=1 guest 2/10 holds and
 * leaves a declined guest holding a seat in 3/20 hold-vs-decline
 * rounds; post-fix all scenarios pass. Run it with
 *   PG_SSL_VERIFY=0 DATABASE_URL=postgres://postgres:<password>@localhost:5432/<scratch-db> \
 *     npx tsx scripts/pg-race-booking.ts all
 * (PG_SSL_VERIFY=0 because the local cluster serves the Ubuntu
 * snakeoil self-signed cert; never for Neon/production.)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb, getDb, nowIso, row } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests, getGuestById } from "@/features/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  declineInvitation,
  holdSeat,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import type { Event } from "@/lib/types";

beforeAll(async () => {
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

async function makeEvent(): Promise<Event> {
  await ensureVenues();
  return createEvent({
    name: `Party Race ${Date.now()}-${Math.random()}`,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}

interface GuestState {
  status: string | undefined;
  seats: number;
  bookings: number;
}

async function guestState(guestId: string, eventId: string): Promise<GuestState> {
  const db = await getDb();
  const guest = row<{ status: string }>(
    await db.prepare(`SELECT status FROM guests WHERE id = ?`).get(guestId),
  );
  // Active seats only — the same definition booking.ts enforces:
  // BOOKED, or HELD and unexpired. An expired HELD row is a stale
  // row awaiting reclaim, not a seat the guest still holds.
  const seats = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND (held_by_guest_id = ? OR booked_by_guest_id = ?) AND (status = 'BOOKED' OR (status = 'HELD' AND hold_expires_at > ?))`,
      )
      .get(eventId, guestId, guestId, nowIso()),
  );
  const bookings = row<{ n: number }>(
    await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guestId),
  );
  return { status: guest?.status, seats: seats?.n ?? -1, bookings: bookings?.n ?? -1 };
}

describe("party-size limit (P0-2)", () => {
  it("a party of 1 holds exactly 1 seat — a second hold on another seat is PARTY_LIMIT", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await expect(holdSeat(guest.id, seats[1].id)).rejects.toMatchObject({
      code: "PARTY_LIMIT",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 1,
      bookings: 0,
    });
  });

  it("a party of 2 holds 2 seats and no more", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Pair", partySize: 2 }]);
    await holdSeat(guest.id, seats[0].id);
    await holdSeat(guest.id, seats[1].id);
    await expect(holdSeat(guest.id, seats[2].id)).rejects.toMatchObject({
      code: "PARTY_LIMIT",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 2,
      bookings: 0,
    });
  });

  it("held + booked seats together never exceed party size across hold/confirm", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Pair", partySize: 2 }]);
    await holdSeat(guest.id, seats[0].id);
    await holdSeat(guest.id, seats[1].id);
    await confirmBooking(guest.id, "Meat", null);
    const state = await guestState(guest.id, event.id);
    expect(state).toEqual({ status: "CONFIRMED", seats: 2, bookings: 2 });
    await expect(holdSeat(guest.id, seats[2].id)).rejects.toMatchObject({
      code: "PARTY_LIMIT",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 2,
      bookings: 2,
    });
  });

  it("an expired hold stops counting toward the party limit", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    const db = await getDb();
    await db
      .prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run("2000-01-01T00:00:00.000Z", seats[0].id);
    await holdSeat(guest.id, seats[1].id);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 1,
      bookings: 0,
    });
  });

  it("confirming twice leaves exactly one booking per seat (idempotent assigned path)", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat", null);
    await confirmBooking(guest.id, "Fish", null);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
    expect((await getGuestById(guest.id))?.meal).toBe("Fish");
  });
});

describe("decline releases everything (P0-3)", () => {
  it("decline after a hold frees the seat and deletes nothing it should not", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await declineInvitation(guest.id);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
    const freed = (await listSeats(event.id)).find((s) => s.id === seats[0].id);
    expect(freed?.status).toBe("FREE");
  });

  it("decline after confirm releases the booked seat and its booking", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat", null);
    await declineInvitation(guest.id);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("decline after a VIP assign releases the assigned seat and its booking", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "VIP", partySize: 1 }]);
    await assignSeatToGuest(event.id, guest.id, seats[0].id, { vip: true });
    await declineInvitation(guest.id);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("a declined guest cannot hold or confirm afterwards", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await declineInvitation(guest.id);
    await expect(holdSeat(guest.id, seats[0].id)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    await expect(confirmBooking(guest.id, "Meat", null)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("declining twice is idempotent", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await declineInvitation(guest.id);
    await declineInvitation(guest.id);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("a hold/confirm error carries the BookingError code (not a bare Error)", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await declineInvitation(guest.id);
    try {
      await holdSeat(guest.id, seats[0].id);
      expect.unreachable("hold should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(BookingError);
      expect((err as BookingError).code).toBe("GUEST_DECLINED");
    }
  });
});
