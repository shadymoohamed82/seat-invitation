/**
 * Decline-vs-hold/confirm ordering rules (Wave 5, P0-3).
 *
 * The required outcome, stated first — a decline must WIN over a
 * concurrent hold/confirm:
 * - If the decline lands first, the hold/confirm is rejected with
 *   GUEST_DECLINED and no seat stays held or booked.
 * - If the hold/confirm lands first, the guest is CONFIRMED with
 *   booked seats, and a later decline releases them — the final state
 *   is DECLINED with no seats held/booked and no booking rows.
 * - Either way the three records always agree: guests.status,
 *   seats held/booked by the guest, and the bookings rows.
 *
 * These tests pin the rules SEQUENTIALLY on pg-mem (each ordering
 * driven step by step). The concurrent interleavings are proven on
 * REAL Postgres 16 by scripts/pg-race-booking.ts (separate processes,
 * own pg Pools) — pre-fix, hold-vs-decline left a declined guest
 * holding a seat in 3/20 rounds, and a fault-injected widening of the
 * confirm window left a VIP guest CONFIRMED with no seats and no
 * bookings in 9/30 rounds; post-fix all scenarios pass. See
 * tests/booking-party-race.test.ts for the pg-mem caveat and the
 * command to run the real-Postgres proof.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb, getDb, nowIso, row } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  declineInvitation,
  holdSeat,
} from "@/features/seating";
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
    name: `Decline Race ${Date.now()}-${Math.random()}`,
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
  // BOOKED, or HELD and unexpired.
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

/**
 * The agreement rule, checked after every sequence: a DECLINED guest
 * holds/books nothing and has no bookings; a CONFIRMED guest's booked
 * seats equal their booking rows (partySize 1 throughout this file,
 * so exactly 1 and 1).
 */
async function expectAgrees(guestId: string, eventId: string): Promise<void> {
  const state = await guestState(guestId, eventId);
  if (state.status === "DECLINED") {
    expect(state).toEqual({ status: "DECLINED", seats: 0, bookings: 0 });
  } else if (state.status === "CONFIRMED") {
    expect(state).toEqual({ status: "CONFIRMED", seats: 1, bookings: 1 });
  } else {
    expect(state.seats).toBeLessThanOrEqual(1);
    expect(state.bookings).toBe(0);
  }
}

describe("decline wins over a later hold/confirm", () => {
  it("decline first: a later hold is GUEST_DECLINED and holds nothing", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await declineInvitation(guest.id);
    await expect(holdSeat(guest.id, seats[0].id)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    await expectAgrees(guest.id, event.id);
  });

  it("decline first: a later confirm is GUEST_DECLINED and books nothing", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await declineInvitation(guest.id);
    await expect(confirmBooking(guest.id, "Meat", null)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    await expectAgrees(guest.id, event.id);
  });

  it("decline first (VIP assigned seat): a later confirm is GUEST_DECLINED and books nothing", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "VIP", partySize: 1 }]);
    await assignSeatToGuest(event.id, guest.id, seats[0].id, { vip: true });
    await declineInvitation(guest.id);
    await expect(confirmBooking(guest.id, "Meat", null)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    await expectAgrees(guest.id, event.id);
  });
});

describe("confirm wins, later decline releases", () => {
  it("confirm first, then decline: guest ends DECLINED with nothing held/booked", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat", null);
    await expectAgrees(guest.id, event.id);
    await declineInvitation(guest.id);
    await expectAgrees(guest.id, event.id);
    const freed = (await listSeats(event.id)).find((s) => s.id === seats[0].id);
    expect(freed?.status).toBe("FREE");
  });

  it("VIP confirm first, then decline: guest ends DECLINED with nothing held/booked", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [guest] = await saveGuests(event.id, [{ name: "VIP", partySize: 1 }]);
    await assignSeatToGuest(event.id, guest.id, seats[0].id, { vip: true });
    await confirmBooking(guest.id, "Meat", null);
    await expectAgrees(guest.id, event.id);
    await declineInvitation(guest.id);
    await expectAgrees(guest.id, event.id);
  });

  it("hold first, then decline, then a fresh hold by another guest succeeds on the freed seat", async () => {
    const event = await makeEvent();
    const seats = await listSeats(event.id);
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
    ]);
    await holdSeat(a.id, seats[0].id);
    await declineInvitation(a.id);
    await expectAgrees(a.id, event.id);
    await holdSeat(b.id, seats[0].id);
    expect(await guestState(b.id, event.id)).toEqual({
      status: "INVITED",
      seats: 1,
      bookings: 0,
    });
  });
});
