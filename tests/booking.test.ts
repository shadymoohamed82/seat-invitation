import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/lib/events";
import { saveGuests, getGuestById } from "@/lib/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  declineInvitation,
  holdSeat,
  releaseHold,
  suggestSeating,
  swapGuestSeats,
  BookingError,
} from "@/lib/booking";
import { getDb } from "@/lib/db";

useTempDb();

describe("booking engine", () => {
  let eventId: string;
  let seatId: string;
  let guestA: string;
  let guestB: string;

  beforeEach(() => {
    const event = makeEvent(`Dinner ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    seatId = listSeats(eventId)[0].id;
    const [a, b] = saveGuests(eventId, [
      { name: "Guest A", partySize: 2 },
      { name: "Guest B", partySize: 1 },
    ]);
    guestA = a.id;
    guestB = b.id;
  });

  it("holds a free seat for 5 minutes (server-timed)", () => {
    const { seat, holdExpiresAt } = holdSeat(guestA, seatId);
    expect(seat.status).toBe("HELD");
    const expiresIn = new Date(holdExpiresAt).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(4 * 60_000);
    expect(expiresIn).toBeLessThanOrEqual(5 * 60_000);
  });

  it("refuses a second hold on a held seat", () => {
    holdSeat(guestA, seatId);
    expect(() => holdSeat(guestB, seatId)).toThrow(BookingError);
  });

  it("confirms + books in one step, with meal and guest status", () => {
    holdSeat(guestA, seatId);
    const result = confirmBooking(guestA, "Vegetarian", "No nuts");
    expect(result.seats).toHaveLength(1);
    const seat = listSeats(eventId).find((s) => s.id === seatId);
    expect(seat?.status).toBe("BOOKED");
    expect(getGuestById(guestA)?.status).toBe("CONFIRMED");
    expect(getGuestById(guestA)?.meal).toBe("Vegetarian");
    const bookings = getDb()
      .prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
      .get(seatId) as { c: number };
    expect(bookings.c).toBe(1);
  });

  it("fails the whole confirmation when the hold expired", () => {
    holdSeat(guestA, seatId);
    // Expire the hold directly in the DB (simulating the 5 minutes passing).
    getDb()
      .prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), seatId);
    expect(() => confirmBooking(guestA, "Meat", null)).toThrowError(/expired/);
    const seat = listSeats(eventId).find((s) => s.id === seatId);
    expect(seat?.status).toBe("HELD"); // not booked
  });

  it("lets another guest reclaim an expired hold", () => {
    holdSeat(guestA, seatId);
    getDb()
      .prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), seatId);
    const result = holdSeat(guestB, seatId);
    expect(result.seat.status).toBe("HELD");
    expect(result.seat.heldByGuestId).toBe(guestB);
  });

  it("enforces the party-size limit", () => {
    const seats = listSeats(eventId);
    holdSeat(guestB, seats[0].id); // party of 1
    expect(() => holdSeat(guestB, seats[1].id)).toThrowError(/covers 1 seat/);
  });

  it("releases a hold and the seat becomes free again", () => {
    holdSeat(guestA, seatId);
    releaseHold(guestA, seatId);
    const seat = listSeats(eventId).find((s) => s.id === seatId);
    expect(seat?.status).toBe("FREE");
  });

  it("declining releases bookings and marks the guest declined", () => {
    holdSeat(guestA, seatId);
    confirmBooking(guestA, "Meat", null);
    declineInvitation(guestA);
    expect(getGuestById(guestA)?.status).toBe("DECLINED");
    const seat = listSeats(eventId).find((s) => s.id === seatId);
    expect(seat?.status).toBe("FREE");
  });

  it("VIP assign books the seat in advance; the guest only confirms + meal", () => {
    assignSeatToGuest(eventId, guestA, seatId);
    const seat = listSeats(eventId).find((s) => s.id === seatId);
    expect(seat?.status).toBe("BOOKED");
    expect(getGuestById(guestA)?.mode).toBe("assigned");
    // No hold needed — confirm works on the assigned seat.
    const result = confirmBooking(guestA, "Vegetarian", null);
    expect(result.seats).toHaveLength(1);
    expect(getGuestById(guestA)?.status).toBe("CONFIRMED");
    // And nobody else can take it.
    expect(() => holdSeat(guestB, seatId)).toThrow(BookingError);
  });

  it("swaps two guests' seats atomically", () => {
    const seats = listSeats(eventId);
    assignSeatToGuest(eventId, guestA, seats[0].id);
    assignSeatToGuest(eventId, guestB, seats[1].id);
    swapGuestSeats(eventId, guestA, guestB);
    const after = listSeats(eventId);
    expect(after.find((s) => s.id === seats[0].id)?.bookedByGuestId).toBe(guestB);
    expect(after.find((s) => s.id === seats[1].id)?.bookedByGuestId).toBe(guestA);
  });

  it("suggests seats on the emptiest table, keeping a party together", () => {
    const suggestions = suggestSeating(eventId);
    expect(suggestions.length).toBeGreaterThan(0);
    const first = suggestions[0];
    expect(first.seatLabels).toHaveLength(first.guestId === guestA ? 2 : 1);
    // All suggested seats share one table.
    expect(new Set(first.seatLabels).size).toBe(first.seatLabels.length);
  });

  it("the UNIQUE(seat_id) constraint blocks a second booking row even by hand", () => {
    holdSeat(guestA, seatId);
    confirmBooking(guestA, "Meat", null);
    expect(() =>
      getDb()
        .prepare(
          `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES ('x', ?, ?, 'Meat', ?)`,
        )
        .run(guestB, seatId, new Date().toISOString()),
    ).toThrow();
  });
});
