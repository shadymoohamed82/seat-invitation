import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats, updateEventSettings } from "@/lib/events";
import {
  approveGuest,
  registerGeneralGuest,
  saveGuests,
  getGuestById,
} from "@/lib/guests";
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
    // v2.5 (A2): a party of 2 confirms 2 seats — one held seat is a
    // shortfall now, not a silent half-booking.
    const seats = listSeats(eventId).filter((s) => s.status === "FREE");
    holdSeat(guestA, seats[0].id);
    holdSeat(guestA, seats[1].id);
    const result = confirmBooking(guestA, "Vegetarian", "No nuts");
    expect(result.seats).toHaveLength(2);
    const seat = listSeats(eventId).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("BOOKED");
    expect(getGuestById(guestA)?.status).toBe("CONFIRMED");
    expect(getGuestById(guestA)?.meal).toBe("Vegetarian");
    const bookings = getDb()
      .prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
      .get(seats[0].id) as { c: number };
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
    const seats = listSeats(eventId).filter((s) => s.status === "FREE");
    holdSeat(guestA, seats[0].id);
    holdSeat(guestA, seats[1].id);
    confirmBooking(guestA, "Meat", null);
    declineInvitation(guestA);
    expect(getGuestById(guestA)?.status).toBe("DECLINED");
    const seat = listSeats(eventId).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("FREE");
  });

  it("VIP assign books the seat in advance; the guest only confirms + meal", () => {
    // v2.5 (A2): the VIP's party is 2, so the host assigns 2 seats;
    // one assigned seat is a shortfall the guest would have to declare.
    const seats = listSeats(eventId).filter((s) => s.status === "FREE");
    assignSeatToGuest(eventId, guestA, seats[0].id);
    assignSeatToGuest(eventId, guestA, seats[1].id);
    const seat = listSeats(eventId).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("BOOKED");
    expect(getGuestById(guestA)?.mode).toBe("assigned");
    // No hold needed — confirm works on the assigned seats.
    const result = confirmBooking(guestA, "Vegetarian", null);
    expect(result.seats).toHaveLength(2);
    expect(getGuestById(guestA)?.status).toBe("CONFIRMED");
    // And nobody else can take them.
    expect(() => holdSeat(guestB, seats[0].id)).toThrow(BookingError);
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

  it("suggests seats on the best-fit table, keeping a party together", () => {
    const suggestions = suggestSeating(eventId);
    expect(suggestions.length).toBeGreaterThan(0);
    const first = suggestions[0];
    expect(first.seatLabels).toHaveLength(first.guestId === guestA ? 2 : 1);
    // All suggested seats share one table.
    expect(new Set(first.seatLabels).size).toBe(first.seatLabels.length);
  });

  it("the UNIQUE(seat_id) constraint blocks a second booking row even by hand", () => {
    const seats = listSeats(eventId).filter((s) => s.status === "FREE");
    holdSeat(guestA, seats[0].id);
    holdSeat(guestA, seats[1].id);
    confirmBooking(guestA, "Meat", null);
    expect(() =>
      getDb()
        .prepare(
          `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES ('x', ?, ?, 'Meat', ?)`,
        )
        .run(guestB, seats[0].id, new Date().toISOString()),
    ).toThrow();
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

  beforeEach(() => {
    const event = makeEvent(`General gate ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    updateEventSettings(eventId, { linkMode: "general", generalOpen: true });
    seatId = listSeats(eventId)[0].id;
  });

  it("an unapproved general guest cannot hold or confirm a seat", () => {
    const guest = registerGeneralGuest(eventId, "Walk-in Guest");
    expect(guest.approved).toBe(false);
    expect(() => holdSeat(guest.id, seatId)).toThrowError(
      expect.objectContaining({ code: "NOT_APPROVED" }),
    );
    expect(() => confirmBooking(guest.id, "Meat", null)).toThrowError(
      expect.objectContaining({ code: "NOT_APPROVED" }),
    );
    expect(listSeats(eventId).find((s) => s.id === seatId)?.status).toBe("FREE");
  });

  it("after the host approves, the same guest can hold and confirm", () => {
    const guest = registerGeneralGuest(eventId, "Walk-in Guest");
    approveGuest(guest.id);
    expect(getGuestById(guest.id)?.approved).toBe(true);
    holdSeat(guest.id, seatId);
    confirmBooking(guest.id, "Meat", null);
    expect(listSeats(eventId).find((s) => s.id === seatId)?.status).toBe("BOOKED");
  });
});
