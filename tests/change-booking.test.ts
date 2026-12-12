/**
 * v2.6 (P0-3) — a confirmed guest changes their seat/meal, and a guest
 * who lost their link recovers it by name + entry code (or phone).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { setNumbersDeadline } from "@/features/events";
import { listSeats } from "@/features/seating";
import { POST as postResend } from "@/app/api/invite/resend/route";
import {
  findGuestForResend,
  listLinkResends,
  recordLinkResend,
  saveGuests,
} from "@/features/guests";
import {
  changeSeatAndMeal,
  confirmBooking,
  holdSeat,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import { getGuestById } from "@/features/guests";

await useTempDb();

async function confirmGuest(eventId: string, guestId: string, meal = "Meat dish"): Promise<void> {
  const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
  await holdSeat(guestId, seats[0].id);
  await confirmBooking(guestId, meal, null);
}

describe("guest seat/meal change", () => {
  let eventId: string;
  let guestId: string;

  beforeEach(async () => {
    const event = await makeEvent(`Change ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [g] = await saveGuests(eventId, [{ name: "Mover", partySize: 1 }]);
    guestId = g.id;
    await confirmGuest(eventId, guestId);
  });

  it("a confirmed guest moves to another table in seconds, meal included", async () => {
    const before = (await listSeats(eventId)).find((s) => s.bookedByGuestId === guestId)!;
    const target = (await listSeats(eventId)).find(
      (s) => s.status === "FREE" && s.tableId !== before.tableId,
    )!;
    const result = await changeSeatAndMeal(guestId, [target.id], "Vegetarian dish");
    expect(result.seats).toHaveLength(1);
    expect(result.seats[0].tableLabel).toBe(target.tableLabel);
    expect((await getGuestById(guestId))?.meal).toBe("Vegetarian dish");
    // The old seat is free again, the new one is booked.
    expect((await listSeats(eventId)).find((s) => s.id === before.id)?.status).toBe("FREE");
    expect((await listSeats(eventId)).find((s) => s.id === target.id)?.status).toBe("BOOKED");
  });

  it("a meal-only change keeps the seats and updates the meal", async () => {
    const before = (await listSeats(eventId)).find((s) => s.bookedByGuestId === guestId)!;
    const result = await changeSeatAndMeal(guestId, [], "Vegetarian dish");
    expect(result.seats[0].seatLabel).toBe(before.label);
    expect((await getGuestById(guestId))?.meal).toBe("Vegetarian dish");
  });

  it("a taken seat refuses, and the guest keeps their old seat", async () => {
    const [other] = await saveGuests(eventId, [{ name: "Other", partySize: 1 }]);
    const free = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await holdSeat(other.id, free[0].id);
    await confirmBooking(other.id, "Meat dish", null);
    const taken = (await listSeats(eventId)).find((s) => s.id === free[0].id)!;
    expect(taken.status).toBe("BOOKED");
    await expect(changeSeatAndMeal(guestId, [taken.id], "Meat dish")).rejects.toThrowError(
      /just taken/,
    );
    // Still seated where they were.
    expect((await listSeats(eventId)).filter((s) => s.bookedByGuestId === guestId)).toHaveLength(1);
  });

  it("after the numbers deadline the change refuses with a reason", async () => {
    await setNumbersDeadline(eventId, new Date(Date.now() - 60_000).toISOString());
    const target = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
    await expect(changeSeatAndMeal(guestId, [target.id], "Meat dish")).rejects.toThrow(BookingError);
    await expect(changeSeatAndMeal(guestId, [target.id], "Meat dish")).rejects.toThrowError(
      /numbers deadline/,
    );
    await expect(changeSeatAndMeal(guestId, [], "Vegetarian dish")).rejects.toThrowError(
      /numbers deadline/,
    );
  });

  it("an unconfirmed guest cannot change seats", async () => {
    const [fresh] = await saveGuests(eventId, [{ name: "Fresh", partySize: 1 }]);
    const target = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
    await expect(changeSeatAndMeal(fresh.id, [target.id], "Meat dish")).rejects.toThrowError(
      /confirmed guest/,
    );
  });
});

describe("resend my link", () => {
  it("name + entry code recovers the link; a wrong name does not", async () => {
    const event = await makeEvent(`Resend ${Date.now()}-${Math.random()}`);
    const [g] = await saveGuests(event.id, [{ name: "Layla Hassan", partySize: 2 }]);
    const found = await findGuestForResend({ name: "layla hassan", entryCode: g.entryCode! });
    expect(found?.id).toBe(g.id);
    expect(await findGuestForResend({ name: "Someone Else", entryCode: g.entryCode! })).toBeUndefined();
    expect(await findGuestForResend({ name: "Layla Hassan", entryCode: "XX-XXXX-XX" })).toBeUndefined();
    // Recording is host-visible.
    const path = await recordLinkResend(g, "entry-code");
    expect(path).toBe(`/invite/${g.token}`);
    const resends = await listLinkResends(event.id);
    expect(resends).toHaveLength(1);
    expect(resends[0].guestName).toBe("Layla Hassan");
    expect(resends[0].method).toBe("entry-code");
  });

  it("name + phone within one event recovers the link", async () => {
    const event = await makeEvent(`Resend Phone ${Date.now()}-${Math.random()}`);
    const [g] = await saveGuests(event.id, [
      { name: "Omar", partySize: 1, phone: "+201001234567" },
    ]);
    const found = await findGuestForResend({
      name: "Omar",
      phone: "+201001234567",
      eventId: event.id,
    });
    expect(found?.id).toBe(g.id);
    expect(
      await findGuestForResend({ name: "Omar", phone: "+201009999999", eventId: event.id }),
    ).toBeUndefined();
  });

  it("resend is on the authEvent bucket (5/min): the 6th guess from one IP is 429", async () => {
    // Wave 4: resend verifies a credential (name + entry code) and
    // returns the bearer invite link, so it belongs on authEvent
    // (5/min), not booking (20/min) — same class as host-secret /
    // recovery-code use. A dedicated TEST-NET IP keeps this bucket
    // isolated from any other test.
    const event = await makeEvent(`Resend Limit ${Date.now()}-${Math.random()}`);
    await saveGuests(event.id, [{ name: "Layla Hassan", partySize: 1 }]);
    const ip = `203.0.113.${1 + Math.floor(Math.random() * 200)}`;
    const attempt = () =>
      postResend(
        new NextRequest(new URL("http://localhost/api/invite/resend"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // The Vercel header is the trusted identity (Wave 5,
            // P2-13); x-forwarded-for alone no longer identifies a
            // caller off Vercel.
            "x-vercel-forwarded-for": ip,
            "x-forwarded-for": ip,
          },
          body: JSON.stringify({ name: "Layla Hassan", entryCode: "XX-XXXX-XX" }),
        }),
      );
    for (let i = 0; i < 5; i++) {
      const res = await attempt();
      expect(res.status).toBe(404);
    }
    const sixth = await attempt();
    expect(sixth.status).toBe(429);
    expect(sixth.headers.get("Retry-After")).toBeTruthy();
  });
});
