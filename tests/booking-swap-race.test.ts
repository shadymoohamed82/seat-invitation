/**
 * S-1 — the v2.15 lock+recheck pattern applied to the four seat-swap
 * functions (changeSeatAndMeal, assignSeatToGuest, unassignSeat,
 * swapGuestSeats).
 *
 * These tests pin the guard behaviour SEQUENTIALLY on pg-mem (each
 * ordering driven step by step): a decline first must make a later
 * change/assign/swap refuse, and unassigning a confirmed guest's
 * last seat must move them back to INVITED instead of leaving
 * CONFIRMED with no seats. pg-mem does NOT enforce SELECT ... FOR
 * UPDATE, so it cannot prove the concurrent interleavings — those
 * are proven on REAL Postgres 16 by scripts/pg-race-booking.ts
 * (change-decline, double-change, swap-decline, assign-decline),
 * which FAIL before this fix (audit, Phase 1 security track:
 * 20/25, 11/15, 19/25, 18/20 corrupt finals — counts vary a
 * little run to run; swap-decline re-ran 15/25) and PASS after it.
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
  changeSeatAndMeal,
  confirmBooking,
  declineInvitation,
  holdSeat,
  swapGuestSeats,
  unassignSeat,
} from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { newId } from "@/lib/tokens";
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
    name: `Swap Race ${Date.now()}-${Math.random()}`,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}

async function confirmGuest(eventId: string, guestId: string, seatCount = 1): Promise<void> {
  const free = (await listSeats(eventId)).filter((s) => s.status === "FREE");
  for (let i = 0; i < seatCount; i++) await holdSeat(guestId, free[i].id);
  await confirmBooking(guestId, "Meat dish", null);
}

async function guestState(guestId: string, eventId: string) {
  const db = await getDb();
  const guest = row<{ status: string }>(
    await db.prepare(`SELECT status FROM guests WHERE id = ?`).get(guestId),
  );
  // Count precisely: a BOOKED seat counts for its booked_by guest,
  // a HELD seat for its held_by guest. (Before S-1, confirmBooking
  // left the stale held_by_guest_id on a BOOKED seat, so the loose
  // OR-count double-counted a swapped seat — S-1 clears the hold
  // columns when a hold is booked, so the two counts now agree;
  // the precise count keeps the test honest either way.)
  const seats = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM seats WHERE event_id = ?
           AND ((status = 'BOOKED' AND booked_by_guest_id = ?)
             OR (status = 'HELD' AND held_by_guest_id = ? AND hold_expires_at > ?))`,
      )
      .get(eventId, guestId, guestId, nowIso()),
  );
  const bookings = row<{ n: number }>(
    await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guestId),
  );
  return { status: guest?.status, seats: seats?.n ?? -1, bookings: bookings?.n ?? -1 };
}

describe("S-1 in-transaction guards (pg-mem, sequential)", () => {
  it("decline first: a later seat change refuses and books nothing", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Mover", partySize: 1 }]);
    await confirmGuest(event.id, guest.id);
    await declineInvitation(guest.id);
    const target = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await expect(
      changeSeatAndMeal(guest.id, [target.id], "Meat dish"),
    ).rejects.toMatchObject({ code: "NO_VALID_HOLD" });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("decline first: a later assign refuses with GUEST_DECLINED and books nothing", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Late VIP", partySize: 1 }]);
    await declineInvitation(guest.id);
    const seat = (await listSeats(event.id))[0]!;
    await expect(assignSeatToGuest(event.id, guest.id, seat.id)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("decline first: a later swap refuses with GUEST_DECLINED and moves nothing", async () => {
    const event = await makeEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
    ]);
    await confirmGuest(event.id, a.id);
    await confirmGuest(event.id, b.id);
    const seatA = (await listSeats(event.id)).find((s) => s.bookedByGuestId === a.id)!;
    const seatB = (await listSeats(event.id)).find((s) => s.bookedByGuestId === b.id)!;
    await declineInvitation(a.id);
    await expect(swapGuestSeats(event.id, a.id, b.id)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    // B keeps their own seat and booking; A's seat is free.
    expect((await listSeats(event.id)).find((s) => s.id === seatB.id)?.bookedByGuestId).toBe(b.id);
    expect((await listSeats(event.id)).find((s) => s.id === seatA.id)?.status).toBe("FREE");
    expect(await guestState(b.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
  });

  it("swap moves the booking rows with the seats (no orphan bookings)", async () => {
    const event = await makeEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
    ]);
    await confirmGuest(event.id, a.id);
    await confirmGuest(event.id, b.id);
    const seatA = (await listSeats(event.id)).find((s) => s.bookedByGuestId === a.id)!;
    const seatB = (await listSeats(event.id)).find((s) => s.bookedByGuestId === b.id)!;
    await swapGuestSeats(event.id, a.id, b.id);
    const db = await getDb();
    const bookingA = row<{ seat_id: string }>(
      await db.prepare(`SELECT seat_id FROM bookings WHERE guest_id = ?`).get(a.id),
    );
    const bookingB = row<{ seat_id: string }>(
      await db.prepare(`SELECT seat_id FROM bookings WHERE guest_id = ?`).get(b.id),
    );
    expect(bookingA?.seat_id).toBe(seatB.id);
    expect(bookingB?.seat_id).toBe(seatA.id);
    expect(await guestState(a.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
    expect(await guestState(b.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
  });

  it("swapping a guest with themselves is a no-op", async () => {
    const event = await makeEvent();
    const [a] = await saveGuests(event.id, [{ name: "A", partySize: 1 }]);
    await confirmGuest(event.id, a.id);
    await swapGuestSeats(event.id, a.id, a.id);
    expect(await guestState(a.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
  });

  it("unassigning a confirmed guest's last seat moves them back to INVITED", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Seated", partySize: 1 }]);
    await confirmGuest(event.id, guest.id);
    const seat = (await listSeats(event.id)).find((s) => s.bookedByGuestId === guest.id)!;
    await unassignSeat(event.id, seat.id);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 0,
      bookings: 0,
    });
  });

  it("unassigning one of two seats keeps a confirmed guest confirmed", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Pair", partySize: 2 }]);
    await confirmGuest(event.id, guest.id, 2);
    const seats = (await listSeats(event.id)).filter((s) => s.bookedByGuestId === guest.id);
    expect(seats).toHaveLength(2);
    await unassignSeat(event.id, seats[0].id);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
  });

  it("two sequential changes keep exactly 2 seats and 2 bookings (party 2)", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Mover", partySize: 2 }]);
    await confirmGuest(event.id, guest.id, 2);
    const free = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await changeSeatAndMeal(guest.id, [free[0].id, free[1].id], "Meat dish");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 2,
      bookings: 2,
    });
    const free2 = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await changeSeatAndMeal(guest.id, [free2[0].id, free2[1].id], "Vegetarian dish");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 2,
      bookings: 2,
    });
  });
});

describe("S-1 edge cases (pg-mem, sequential)", () => {
  it("a hold expiring mid-swap: a guest who only HOLDS cannot be swapped, and the hold survives", async () => {
    const event = await makeEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "Holder", partySize: 1 },
      { name: "Booked", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    await holdSeat(a.id, seats[0].id);
    await confirmGuest(event.id, b.id);
    // Swap only moves BOOKED seats: A holds but has not booked.
    await expect(swapGuestSeats(event.id, a.id, b.id)).rejects.toMatchObject({
      code: "NOT_YOUR_SEAT",
    });
    expect((await listSeats(event.id)).find((s) => s.id === seats[0].id)?.status).toBe("HELD");
    expect(await guestState(b.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
    // Even after the hold expires, the seat is still not BOOKED, so
    // the swap still refuses — and the expired hold is freed by the
    // next read sweep, not by the swap.
    const db = await getDb();
    await db
      .prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 60_000).toISOString(), seats[0].id);
    await expect(swapGuestSeats(event.id, a.id, b.id)).rejects.toMatchObject({
      code: "NOT_YOUR_SEAT",
    });
  });

  it("decline while the host assigns the same seat: assign first, decline releases it cleanly", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "VIP", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await assignSeatToGuest(event.id, guest.id, seat.id, { vip: true });
    await declineInvitation(guest.id);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("double-tap double-submit on confirm: the second confirm is idempotent, still 1 seat and 1 booking", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Double Tap", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat dish", null);
    await confirmBooking(guest.id, "Meat dish", null);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
    // The concurrent form is proven on real Postgres by the
    // pre-existing double-confirm scenario in
    // scripts/pg-race-booking.ts (two confirms racing, same final).
  });

  it("swap where one side's seat was just taken: unassign one side, the swap refuses and the other side is untouched", async () => {
    const event = await makeEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
    ]);
    await confirmGuest(event.id, a.id);
    await confirmGuest(event.id, b.id);
    const seatA = (await listSeats(event.id)).find((s) => s.bookedByGuestId === a.id)!;
    const seatB = (await listSeats(event.id)).find((s) => s.bookedByGuestId === b.id)!;
    await unassignSeat(event.id, seatA.id);
    await expect(swapGuestSeats(event.id, a.id, b.id)).rejects.toMatchObject({
      code: "NOT_YOUR_SEAT",
    });
    expect((await listSeats(event.id)).find((s) => s.id === seatB.id)?.bookedByGuestId).toBe(b.id);
    expect(await guestState(b.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
  });

  it("swap follows a moved seat: A changes seats first, the swap still moves the new seat", async () => {
    const event = await makeEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
    ]);
    await confirmGuest(event.id, a.id);
    await confirmGuest(event.id, b.id);
    const seatB = (await listSeats(event.id)).find((s) => s.bookedByGuestId === b.id)!;
    const target = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await changeSeatAndMeal(a.id, [target.id], "Meat dish");
    await swapGuestSeats(event.id, a.id, b.id);
    expect((await listSeats(event.id)).find((s) => s.id === target.id)?.bookedByGuestId).toBe(b.id);
    expect((await listSeats(event.id)).find((s) => s.id === seatB.id)?.bookedByGuestId).toBe(a.id);
    const db = await getDb();
    expect(
      row<{ seat_id: string }>(
        await db.prepare(`SELECT seat_id FROM bookings WHERE guest_id = ?`).get(a.id),
      )?.seat_id,
    ).toBe(seatB.id);
    expect(await guestState(a.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 1,
      bookings: 1,
    });
  });

  it("swap with unequal seat counts refuses and moves nothing", async () => {
    const event = await makeEvent();
    const [a, b] = await saveGuests(event.id, [
      { name: "Pair", partySize: 2 },
      { name: "Solo", partySize: 1 },
    ]);
    await confirmGuest(event.id, a.id, 2);
    await confirmGuest(event.id, b.id);
    const seatB = (await listSeats(event.id)).find((s) => s.bookedByGuestId === b.id)!;
    await expect(swapGuestSeats(event.id, a.id, b.id)).rejects.toMatchObject({
      code: "NOT_YOUR_SEAT",
    });
    expect((await listSeats(event.id)).find((s) => s.id === seatB.id)?.bookedByGuestId).toBe(b.id);
    expect(await guestState(a.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 2,
      bookings: 2,
    });
  });

  it("host double-tap on assign: the same seat assigned twice refuses the second time", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "VIP", partySize: 2 }]);
    const seat = (await listSeats(event.id))[0]!;
    await assignSeatToGuest(event.id, guest.id, seat.id);
    await expect(assignSeatToGuest(event.id, guest.id, seat.id)).rejects.toMatchObject({
      code: "SEAT_UNAVAILABLE",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 1,
      bookings: 1,
    });
  });
});

describe("S-2 assign gates (pg-mem, sequential)", () => {
  it("assign to a DECLINED guest refuses with GUEST_DECLINED and a host-facing reason", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Declined", partySize: 1 }]);
    await declineInvitation(guest.id);
    const seat = (await listSeats(event.id))[0]!;
    const caught = await assignSeatToGuest(event.id, guest.id, seat.id).catch((e) => e);
    expect(caught).toMatchObject({ code: "GUEST_DECLINED" });
    expect((caught as Error).message).toMatch(/declined/);
    expect((caught as Error).message).toMatch(/re-invite/);
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "DECLINED",
      seats: 0,
      bookings: 0,
    });
  });

  it("assign over party size refuses with PARTY_LIMIT", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    const seats = await listSeats(event.id);
    await assignSeatToGuest(event.id, guest.id, seats[0].id);
    await expect(assignSeatToGuest(event.id, guest.id, seats[1].id)).rejects.toMatchObject({
      code: "PARTY_LIMIT",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 1,
      bookings: 1,
    });
  });

  it("a party-size override needs an explicit reason: no reason or a blank reason still refuses", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    const seats = await listSeats(event.id);
    await assignSeatToGuest(event.id, guest.id, seats[0].id);
    await expect(
      assignSeatToGuest(event.id, guest.id, seats[1].id, { overridePartySize: true }),
    ).rejects.toMatchObject({ code: "PARTY_LIMIT" });
    await expect(
      assignSeatToGuest(event.id, guest.id, seats[1].id, {
        overridePartySize: true,
        overrideReason: "   ",
      }),
    ).rejects.toMatchObject({ code: "PARTY_LIMIT" });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 1,
      bookings: 1,
    });
  });

  it("a party-size override WITH a reason succeeds", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Solo", partySize: 1 }]);
    const seats = await listSeats(event.id);
    await assignSeatToGuest(event.id, guest.id, seats[0].id);
    await assignSeatToGuest(event.id, guest.id, seats[1].id, {
      overridePartySize: true,
      overrideReason: "Extra chair for the guest's carer",
    });
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "INVITED",
      seats: 2,
      bookings: 2,
    });
  });

  it("assign to a CONFIRMED guest keeps them CONFIRMED", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Pair", partySize: 2 }]);
    await confirmGuest(event.id, guest.id, 2);
    const seats = (await listSeats(event.id)).filter((s) => s.bookedByGuestId === guest.id);
    expect(seats).toHaveLength(2);
    // Free one seat (host unassign keeps them CONFIRMED — S-1), then
    // assign a fresh seat: the confirmation, meal and note stay.
    await unassignSeat(event.id, seats[0].id);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    const free = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await assignSeatToGuest(event.id, guest.id, free.id);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    expect((await getGuestById(guest.id))?.meal).toBe("Meat dish");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "CONFIRMED",
      seats: 2,
      bookings: 2,
    });
  });

  it("assign to an ARRIVED guest keeps them ARRIVED", async () => {
    const event = await makeEvent();
    const [guest] = await saveGuests(event.id, [{ name: "Pair", partySize: 2 }]);
    await confirmGuest(event.id, guest.id, 2);
    const entered = await checkIn({
      operationId: newId(),
      guestId: guest.id,
      scannedAt: new Date().toISOString(),
    });
    expect(entered.ok).toBe(true);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
    const seats = (await listSeats(event.id)).filter((s) => s.bookedByGuestId === guest.id);
    await unassignSeat(event.id, seats[0].id);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
    const free = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await assignSeatToGuest(event.id, guest.id, free.id);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
    expect(await guestState(guest.id, event.id)).toEqual({
      status: "ARRIVED",
      seats: 2,
      bookings: 2,
    });
  });
});
