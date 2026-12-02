/**
 * Party size in booking (v2.4, item 1 — Shady's P0).
 *
 * The backend already held N seats and confirmed them all in one
 * transaction; the GUEST UI jumped to the confirm step after the
 * FIRST hold, so a 2-seat guest was asked for 1 seat and booked 1.
 * These tests pin the engine side of the contract the fixed UI
 * relies on: hold N, confirm books N, the cap is enforced, a VIP's
 * reserved seats count toward the party, and a 1-seat guest is
 * unchanged.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/lib/events";
import { saveGuests, getGuestById } from "@/lib/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  holdSeat,
  BookingError,
} from "@/lib/booking";

useTempDb();

describe("party size", () => {
  let eventId: string;
  let seatIds: string[];

  beforeEach(() => {
    const event = makeEvent(`Party ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    seatIds = listSeats(eventId).map((s) => s.id);
  });

  it("a 2-seat guest holds 2 seats and confirms both", () => {
    const [guest] = saveGuests(eventId, [{ name: "Two Seat", partySize: 2 }]);
    holdSeat(guest.id, seatIds[0]);
    holdSeat(guest.id, seatIds[1]);
    const result = confirmBooking(guest.id, "Meat", null);
    expect(result.seats).toHaveLength(2);
    expect(getGuestById(guest.id)?.status).toBe("CONFIRMED");
    const booked = listSeats(eventId).filter(
      (s) => s.status === "BOOKED" && s.bookedByGuestId === guest.id,
    );
    expect(booked).toHaveLength(2);
  });

  it("a second guest cannot take seats the 2-seat guest booked", () => {
    const [two, one] = saveGuests(eventId, [
      { name: "Two Seat", partySize: 2 },
      { name: "One Seat", partySize: 1 },
    ]);
    holdSeat(two.id, seatIds[0]);
    holdSeat(two.id, seatIds[1]);
    confirmBooking(two.id, "Meat", null);
    expect(() => holdSeat(one.id, seatIds[0])).toThrow(BookingError);
    expect(() => holdSeat(one.id, seatIds[1])).toThrow(BookingError);
  });

  it("holding past the party size is rejected (PARTY_LIMIT)", () => {
    const [guest] = saveGuests(eventId, [{ name: "Two Seat", partySize: 2 }]);
    holdSeat(guest.id, seatIds[0]);
    holdSeat(guest.id, seatIds[1]);
    expect(() => holdSeat(guest.id, seatIds[2])).toThrowError(
      expect.objectContaining({ code: "PARTY_LIMIT" }),
    );
  });

  it("a 1-seat guest's flow is unchanged: one hold, one booking", () => {
    const [guest] = saveGuests(eventId, [{ name: "One Seat", partySize: 1 }]);
    holdSeat(guest.id, seatIds[0]);
    expect(() => holdSeat(guest.id, seatIds[1])).toThrowError(
      expect.objectContaining({ code: "PARTY_LIMIT" }),
    );
    const result = confirmBooking(guest.id, "Vegetarian", null);
    expect(result.seats).toHaveLength(1);
  });

  it("a VIP's reserved seat counts toward the party size", () => {
    const [guest] = saveGuests(eventId, [{ name: "VIP Two", partySize: 2 }]);
    // Host reserves one seat in advance; the guest may hold exactly
    // one more — not two.
    assignSeatToGuest(eventId, guest.id, seatIds[0]);
    holdSeat(guest.id, seatIds[1]);
    expect(() => holdSeat(guest.id, seatIds[2])).toThrowError(
      expect.objectContaining({ code: "PARTY_LIMIT" }),
    );
    // Confirm books the held seat and confirms the reserved one.
    const result = confirmBooking(guest.id, "Meat", null);
    expect(result.seats).toHaveLength(2);
  });
});
