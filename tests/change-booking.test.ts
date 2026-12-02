/**
 * v2.6 (P0-3) — a confirmed guest changes their seat/meal, and a guest
 * who lost their link recovers it by name + entry code (or phone).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats, setNumbersDeadline } from "@/lib/events";
import {
  findGuestForResend,
  listLinkResends,
  recordLinkResend,
  saveGuests,
} from "@/lib/guests";
import {
  BookingError,
  changeSeatAndMeal,
  confirmBooking,
  holdSeat,
} from "@/lib/booking";
import { getGuestById } from "@/lib/guests";

useTempDb();

function confirmGuest(eventId: string, guestId: string, meal = "Meat"): void {
  const seats = listSeats(eventId).filter((s) => s.status === "FREE");
  holdSeat(guestId, seats[0].id);
  confirmBooking(guestId, meal, null);
}

describe("guest seat/meal change", () => {
  let eventId: string;
  let guestId: string;

  beforeEach(() => {
    const event = makeEvent(`Change ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [g] = saveGuests(eventId, [{ name: "Mover", partySize: 1 }]);
    guestId = g.id;
    confirmGuest(eventId, guestId);
  });

  it("a confirmed guest moves to another table in seconds, meal included", () => {
    const before = listSeats(eventId).find((s) => s.bookedByGuestId === guestId)!;
    const target = listSeats(eventId).find(
      (s) => s.status === "FREE" && s.tableId !== before.tableId,
    )!;
    const result = changeSeatAndMeal(guestId, [target.id], "Vegetarian");
    expect(result.seats).toHaveLength(1);
    expect(result.seats[0].tableLabel).toBe(target.tableLabel);
    expect(getGuestById(guestId)?.meal).toBe("Vegetarian");
    // The old seat is free again, the new one is booked.
    expect(listSeats(eventId).find((s) => s.id === before.id)?.status).toBe("FREE");
    expect(listSeats(eventId).find((s) => s.id === target.id)?.status).toBe("BOOKED");
  });

  it("a meal-only change keeps the seats and updates the meal", () => {
    const before = listSeats(eventId).find((s) => s.bookedByGuestId === guestId)!;
    const result = changeSeatAndMeal(guestId, [], "Vegetarian");
    expect(result.seats[0].seatLabel).toBe(before.label);
    expect(getGuestById(guestId)?.meal).toBe("Vegetarian");
  });

  it("a taken seat refuses, and the guest keeps their old seat", () => {
    const [other] = saveGuests(eventId, [{ name: "Other", partySize: 1 }]);
    const free = listSeats(eventId).filter((s) => s.status === "FREE");
    holdSeat(other.id, free[0].id);
    confirmBooking(other.id, "Meat", null);
    const taken = listSeats(eventId).find((s) => s.id === free[0].id)!;
    expect(taken.status).toBe("BOOKED");
    expect(() => changeSeatAndMeal(guestId, [taken.id], "Meat")).toThrowError(
      /just taken/,
    );
    // Still seated where they were.
    expect(listSeats(eventId).filter((s) => s.bookedByGuestId === guestId)).toHaveLength(1);
  });

  it("after the numbers deadline the change refuses with a reason", () => {
    setNumbersDeadline(eventId, new Date(Date.now() - 60_000).toISOString());
    const target = listSeats(eventId).find((s) => s.status === "FREE")!;
    expect(() => changeSeatAndMeal(guestId, [target.id], "Meat")).toThrow(BookingError);
    expect(() => changeSeatAndMeal(guestId, [target.id], "Meat")).toThrowError(
      /numbers deadline/,
    );
    expect(() => changeSeatAndMeal(guestId, [], "Vegetarian")).toThrowError(
      /numbers deadline/,
    );
  });

  it("an unconfirmed guest cannot change seats", () => {
    const [fresh] = saveGuests(eventId, [{ name: "Fresh", partySize: 1 }]);
    const target = listSeats(eventId).find((s) => s.status === "FREE")!;
    expect(() => changeSeatAndMeal(fresh.id, [target.id], "Meat")).toThrowError(
      /confirmed guest/,
    );
  });
});

describe("resend my link", () => {
  it("name + entry code recovers the link; a wrong name does not", () => {
    const event = makeEvent(`Resend ${Date.now()}-${Math.random()}`);
    const [g] = saveGuests(event.id, [{ name: "Layla Hassan", partySize: 2 }]);
    const found = findGuestForResend({ name: "layla hassan", entryCode: g.entryCode! });
    expect(found?.id).toBe(g.id);
    expect(findGuestForResend({ name: "Someone Else", entryCode: g.entryCode! })).toBeUndefined();
    expect(findGuestForResend({ name: "Layla Hassan", entryCode: "XX-XXXX-XX" })).toBeUndefined();
    // Recording is host-visible.
    const path = recordLinkResend(g, "entry-code");
    expect(path).toBe(`/invite/${g.token}`);
    const resends = listLinkResends(event.id);
    expect(resends).toHaveLength(1);
    expect(resends[0].guestName).toBe("Layla Hassan");
    expect(resends[0].method).toBe("entry-code");
  });

  it("name + phone within one event recovers the link", () => {
    const event = makeEvent(`Resend Phone ${Date.now()}-${Math.random()}`);
    const [g] = saveGuests(event.id, [
      { name: "Omar", partySize: 1, phone: "+201001234567" },
    ]);
    const found = findGuestForResend({
      name: "Omar",
      phone: "+201001234567",
      eventId: event.id,
    });
    expect(found?.id).toBe(g.id);
    expect(
      findGuestForResend({ name: "Omar", phone: "+201009999999", eventId: event.id }),
    ).toBeUndefined();
  });
});
