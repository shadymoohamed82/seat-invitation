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
import { listSeats } from "@/features/seating";
import { saveGuests, getGuestById } from "@/features/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  holdSeat,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";

await useTempDb();

describe("party size", () => {
  let eventId: string;
  let seatIds: string[];

  beforeEach(async () => {
    const event = await makeEvent(`Party ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    seatIds = (await listSeats(eventId)).map((s) => s.id);
  });

  it("a 2-seat guest holds 2 seats and confirms both", async () => {
    const [guest] = await saveGuests(eventId, [{ name: "Two Seat", partySize: 2 }]);
    await holdSeat(guest.id, seatIds[0]);
    await holdSeat(guest.id, seatIds[1]);
    const result = await confirmBooking(guest.id, "Meat", null);
    expect(result.seats).toHaveLength(2);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    const booked = (await listSeats(eventId)).filter(
      (s) => s.status === "BOOKED" && s.bookedByGuestId === guest.id,
    );
    expect(booked).toHaveLength(2);
  });

  it("a second guest cannot take seats the 2-seat guest booked", async () => {
    const [two, one] = await saveGuests(eventId, [
      { name: "Two Seat", partySize: 2 },
      { name: "One Seat", partySize: 1 },
    ]);
    await holdSeat(two.id, seatIds[0]);
    await holdSeat(two.id, seatIds[1]);
    await confirmBooking(two.id, "Meat", null);
    await expect(holdSeat(one.id, seatIds[0])).rejects.toThrow(BookingError);
    await expect(holdSeat(one.id, seatIds[1])).rejects.toThrow(BookingError);
  });

  it("holding past the party size is rejected (PARTY_LIMIT)", async () => {
    const [guest] = await saveGuests(eventId, [{ name: "Two Seat", partySize: 2 }]);
    await holdSeat(guest.id, seatIds[0]);
    await holdSeat(guest.id, seatIds[1]);
    await expect(holdSeat(guest.id, seatIds[2])).rejects.toThrowError(
      expect.objectContaining({ code: "PARTY_LIMIT" }),
    );
  });

  it("a 1-seat guest's flow is unchanged: one hold, one booking", async () => {
    const [guest] = await saveGuests(eventId, [{ name: "One Seat", partySize: 1 }]);
    await holdSeat(guest.id, seatIds[0]);
    await expect(holdSeat(guest.id, seatIds[1])).rejects.toThrowError(
      expect.objectContaining({ code: "PARTY_LIMIT" }),
    );
    const result = await confirmBooking(guest.id, "Vegetarian", null);
    expect(result.seats).toHaveLength(1);
  });

  it("a VIP's reserved seat counts toward the party size", async () => {
    const [guest] = await saveGuests(eventId, [{ name: "VIP Two", partySize: 2 }]);
    // Host reserves one seat in advance; the guest may hold exactly
    // one more — not two.
    await assignSeatToGuest(eventId, guest.id, seatIds[0]);
    await holdSeat(guest.id, seatIds[1]);
    await expect(holdSeat(guest.id, seatIds[2])).rejects.toThrowError(
      expect.objectContaining({ code: "PARTY_LIMIT" }),
    );
    // Confirm books the held seat and confirms the reserved one.
    const result = await confirmBooking(guest.id, "Meat", null);
    expect(result.seats).toHaveLength(2);
  });
});
