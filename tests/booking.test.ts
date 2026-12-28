import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { updateEventSettings } from "@/features/events";
import { listSeats } from "@/features/seating";
import {
  approveGuest,
  registerGeneralGuest,
  saveGuests,
  getGuestById,
} from "@/features/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  declineInvitation,
  holdSeat,
  releaseHold,
  suggestSeating,
  swapGuestSeats,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import { getDb } from "@/lib/db";

await useTempDb();

describe("booking engine", () => {
  let eventId: string;
  let seatId: string;
  let guestA: string;
  let guestB: string;

  beforeEach(async () => {
    const event = await makeEvent(`Dinner ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    seatId = (await listSeats(eventId))[0].id;
    const [a, b] = await saveGuests(eventId, [
      { name: "Guest A", partySize: 2 },
      { name: "Guest B", partySize: 1 },
    ]);
    guestA = a.id;
    guestB = b.id;
  });

  it("holds a free seat for 5 minutes (server-timed)", async () => {
    const { seat, holdExpiresAt } = await holdSeat(guestA, seatId);
    expect(seat.status).toBe("HELD");
    const expiresIn = new Date(holdExpiresAt).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(4 * 60_000);
    expect(expiresIn).toBeLessThanOrEqual(5 * 60_000);
  });

  it("refuses a second hold on a held seat", async () => {
    await holdSeat(guestA, seatId);
    await expect(holdSeat(guestB, seatId)).rejects.toThrow(BookingError);
  });

  it("confirms + books in one step, with meal and guest status", async () => {
    // v2.5 (A2): a party of 2 confirms 2 seats — one held seat is a
    // shortfall now, not a silent half-booking.
    const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await holdSeat(guestA, seats[0].id);
    await holdSeat(guestA, seats[1].id);
    const result = await confirmBooking(guestA, "Vegetarian", "No nuts");
    expect(result.seats).toHaveLength(2);
    const seat = (await listSeats(eventId)).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("BOOKED");
    expect((await getGuestById(guestA))?.status).toBe("CONFIRMED");
    expect((await getGuestById(guestA))?.meal).toBe("Vegetarian");
    const bookings = await (await getDb()).prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
      .get(seats[0].id) as { c: number };
    expect(bookings.c).toBe(1);
  });

  it("fails the whole confirmation when the hold expired", async () => {
    await holdSeat(guestA, seatId);
    // Expire the hold directly in the DB (simulating the 5 minutes passing).
    await (await getDb()).prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), seatId);
    await expect(confirmBooking(guestA, "Meat", null)).rejects.toThrowError(/expired/);
    const seat = (await listSeats(eventId)).find((s) => s.id === seatId);
    expect(seat?.status).toBe("HELD"); // not booked
  });

  it("lets another guest reclaim an expired hold", async () => {
    await holdSeat(guestA, seatId);
    await (await getDb()).prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), seatId);
    const result = await holdSeat(guestB, seatId);
    expect(result.seat.status).toBe("HELD");
    expect(result.seat.heldByGuestId).toBe(guestB);
  });

  it("enforces the party-size limit", async () => {
    const seats = await listSeats(eventId);
    await holdSeat(guestB, seats[0].id); // party of 1
    await expect(holdSeat(guestB, seats[1].id)).rejects.toThrowError(/covers 1 seat/);
  });

  it("releases a hold and the seat becomes free again", async () => {
    await holdSeat(guestA, seatId);
    await releaseHold(guestA, seatId);
    const seat = (await listSeats(eventId)).find((s) => s.id === seatId);
    expect(seat?.status).toBe("FREE");
  });

  it("declining releases bookings and marks the guest declined", async () => {
    const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await holdSeat(guestA, seats[0].id);
    await holdSeat(guestA, seats[1].id);
    await confirmBooking(guestA, "Meat", null);
    await declineInvitation(guestA);
    expect((await getGuestById(guestA))?.status).toBe("DECLINED");
    const seat = (await listSeats(eventId)).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("FREE");
  });

  it("VIP assign books the seat in advance; the guest only confirms + meal", async () => {
    // v2.5 (A2): the VIP's party is 2, so the host assigns 2 seats;
    // one assigned seat is a shortfall the guest would have to declare.
    const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await assignSeatToGuest(eventId, guestA, seats[0].id);
    await assignSeatToGuest(eventId, guestA, seats[1].id);
    const seat = (await listSeats(eventId)).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("BOOKED");
    expect((await getGuestById(guestA))?.mode).toBe("assigned");
    // No hold needed — confirm works on the assigned seats.
    const result = await confirmBooking(guestA, "Vegetarian", null);
    expect(result.seats).toHaveLength(2);
    expect((await getGuestById(guestA))?.status).toBe("CONFIRMED");
    // And nobody else can take them.
    await expect(holdSeat(guestB, seats[0].id)).rejects.toThrow(BookingError);
  });

  it("swaps two guests' seats atomically", async () => {
    const seats = await listSeats(eventId);
    await assignSeatToGuest(eventId, guestA, seats[0].id);
    await assignSeatToGuest(eventId, guestB, seats[1].id);
    await swapGuestSeats(eventId, guestA, guestB);
    const after = await listSeats(eventId);
    expect(after.find((s) => s.id === seats[0].id)?.bookedByGuestId).toBe(guestB);
    expect(after.find((s) => s.id === seats[1].id)?.bookedByGuestId).toBe(guestA);
  });

  it("suggests seats on the best-fit table, keeping a party together", async () => {
    const suggestions = await suggestSeating(eventId);
    expect(suggestions.length).toBeGreaterThan(0);
    const first = suggestions[0];
    expect(first.seatLabels).toHaveLength(first.guestId === guestA ? 2 : 1);
    // All suggested seats share one table.
    expect(new Set(first.seatLabels).size).toBe(first.seatLabels.length);
  });

  it("the UNIQUE(seat_id) constraint blocks a second booking row even by hand", async () => {
    const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await holdSeat(guestA, seats[0].id);
    await holdSeat(guestA, seats[1].id);
    await confirmBooking(guestA, "Meat", null);
    await expect((await getDb()).prepare(
          `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES ('x', ?, ?, 'Meat', ?)`,
        )
        .run(guestB, seats[0].id, new Date().toISOString()),).rejects.toThrow();
  });
});

/**
 * General-link approval gate (v1.1): a guest who arrived through the
 * general link cannot take a seat until the host approves them. Before
 * this fix the dashboard's Approve button was cosmetic — anyone from a
 * spreading link could book before the host had even seen their name.
 */
describe("general-link approval gate", () => {
  let eventId: string;
  let seatId: string;

  beforeEach(async () => {
    const event = await makeEvent(`General gate ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    await updateEventSettings(eventId, { linkMode: "general", generalOpen: true, pickMode: "approval" });
    seatId = (await listSeats(eventId))[0].id;
  });

  it("an unapproved general guest cannot hold or confirm a seat", async () => {
    const guest = await registerGeneralGuest(eventId, "Walk-in Guest");
    expect(guest.approved).toBe(false);
    await expect(holdSeat(guest.id, seatId)).rejects.toThrowError(
      expect.objectContaining({ code: "NOT_APPROVED" }),
    );
    await expect(confirmBooking(guest.id, "Meat", null)).rejects.toThrowError(
      expect.objectContaining({ code: "NOT_APPROVED" }),
    );
    expect((await listSeats(eventId)).find((s) => s.id === seatId)?.status).toBe("FREE");
  });

  it("after the host approves, the same guest can hold and confirm", async () => {
    const guest = await registerGeneralGuest(eventId, "Walk-in Guest");
    await approveGuest(guest.id);
    expect((await getGuestById(guest.id))?.approved).toBe(true);
    await holdSeat(guest.id, seatId);
    await confirmBooking(guest.id, "Meat", null);
    expect((await listSeats(eventId)).find((s) => s.id === seatId)?.status).toBe("BOOKED");
  });
});
