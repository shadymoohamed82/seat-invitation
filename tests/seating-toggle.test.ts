/**
 * Phase 3, M5 — the seating on/off toggle (Shady's locked decision 3).
 *
 * Every transition gets a test proving it:
 * - OFF with bookings → REFUSED (409 SEATING_HAS_BOOKINGS), nothing changes.
 * - OFF without bookings → allowed; tables/seats deleted; a second OFF is a no-op.
 * - ON again → tables/seats rebuilt from the venue's layout (same
 *   labels as before); confirmed guests with no seats go back to
 *   INVITED and are named; ARRIVED guests keep their status.
 * - ON on a no-hall event → REFUSED (409 SEATING_NEEDS_HALL).
 * - The route enforces the same rules with host auth (403 without a
 *   host secret, 404 for an unknown event, 400 for a bad body).
 *
 * Behaviour follows the DATA (hasSeating: venue AND tables) — there
 * is no flag to disagree with the rows.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import {
  createEvent,
  createEventWithHostSecret,
  getEvent,
} from "@/features/events";
import {
  listSeats,
  listTables,
  listTablesWithSeats,
  setEventSeating,
  SEATING_HAS_BOOKINGS_MESSAGE,
  SEATING_NEEDS_HALL_MESSAGE,
} from "@/features/seating";
import { hasSeating } from "@/lib/types";
import { saveGuests, getGuestById } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { POST as postToggle } from "@/app/api/events/[id]/seating-toggle/route";

await useTempDb();

async function makeSeatlessEvent(name: string) {
  return createEvent({ name, date: "2027-03-12T19:00:00", venueId: null });
}

function toggleReq(id: string, body: Record<string, unknown>, hostSecret?: string) {
  const url = hostSecret
    ? `http://localhost/api/events/${id}/seating-toggle?host=${encodeURIComponent(hostSecret)}`
    : `http://localhost/api/events/${id}/seating-toggle`;
  return postToggle(
    new NextRequest(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

async function seatedEventWithBooking(name: string) {
  const event = await makeEvent(name);
  const [guest] = await saveGuests(event.id, [{ name: "Booked Guest", partySize: 1 }]);
  await holdSeat(guest.id, (await listSeats(event.id))[0].id);
  await confirmBooking(guest.id, "Meat", null);
  return { event, guest };
}

describe("setEventSeating — OFF", () => {
  it("refuses OFF while a booking exists, and nothing changes", async () => {
    const { event } = await seatedEventWithBooking(`Refused ${Date.now()}`);
    const before = await listTables(event.id);
    await expect(setEventSeating(event.id, false)).rejects.toThrow(
      SEATING_HAS_BOOKINGS_MESSAGE,
    );
    // Nothing moved: tables, seats and the booking are all intact.
    expect(await listTables(event.id)).toEqual(before);
    expect(hasSeating((await getEvent(event.id))!, await listTables(event.id))).toBe(true);
  });

  it("allows OFF with no bookings: tables/seats deleted, second OFF is a no-op", async () => {
    const event = await makeEvent(`Off ${Date.now()}`);
    expect((await listTables(event.id)).length).toBeGreaterThan(0);
    const off = await setEventSeating(event.id, false);
    expect(off.seating).toBe(false);
    expect(off.changed).toBe(true);
    expect(await listTables(event.id)).toEqual([]);
    expect(await listSeats(event.id)).toEqual([]);
    expect(hasSeating((await getEvent(event.id))!, await listTables(event.id))).toBe(false);
    const again = await setEventSeating(event.id, false);
    expect(again.changed).toBe(false);
    expect(again.seating).toBe(false);
  });
});

describe("setEventSeating — ON again", () => {
  it("rebuilds the same layout from the venue", async () => {
    const event = await makeEvent(`Rebuild ${Date.now()}`);
    const original = (await listTables(event.id)).map((t) => t.label).sort();
    expect(original.length).toBeGreaterThan(0);
    await setEventSeating(event.id, false);
    expect(await listTables(event.id)).toEqual([]);
    const on = await setEventSeating(event.id, true);
    expect(on.seating).toBe(true);
    expect(on.changed).toBe(true);
    expect((await listTables(event.id)).map((t) => t.label).sort()).toEqual(original);
    expect((await listSeats(event.id)).length).toBeGreaterThan(0);
    expect((await listSeats(event.id)).every((s) => s.status === "FREE")).toBe(true);
  });

  it("confirmed seatless guests go back to INVITED (named); ARRIVED guests stay ARRIVED", async () => {
    const event = await makeEvent(`Unseat ${Date.now()}`);
    await setEventSeating(event.id, false);
    const [a, b] = await saveGuests(event.id, [
      { name: "A Confirm", partySize: 1 },
      { name: "B Arrived", partySize: 1 },
    ]);
    await confirmBooking(a.id, "Meat", null);
    await confirmBooking(b.id, "Meat", null);
    await checkIn({
      code: (await getGuestById(b.id))!.entryCode!,
      operationId: `op-toggle-b-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    expect((await getGuestById(a.id))?.status).toBe("CONFIRMED");
    expect((await getGuestById(b.id))?.status).toBe("ARRIVED");
    const on = await setEventSeating(event.id, true);
    expect(on.unseated).toEqual([{ guestId: a.id, guestName: "A Confirm" }]);
    expect((await getGuestById(a.id))?.status).toBe("INVITED");
    // The meal choice survives the round-trip on the guest row.
    expect((await getGuestById(a.id))?.meal).toBe("Meat");
    expect((await getGuestById(b.id))?.status).toBe("ARRIVED");
  });

  it("refuses ON for a no-hall event", async () => {
    const event = await makeSeatlessEvent(`No Hall ${Date.now()}`);
    await expect(setEventSeating(event.id, true)).rejects.toThrow(
      SEATING_NEEDS_HALL_MESSAGE,
    );
    expect(await listTables(event.id)).toEqual([]);
  });

  it("OFF keeps the hall: general admission in this hall — venue preview, attendance confirm, door with no table", async () => {
    const event = await makeEvent(`General Admission ${Date.now()}`);
    await setEventSeating(event.id, false);
    const updated = (await getEvent(event.id))!;
    // The hall stays on the event (venue_id untouched); only the
    // tables/seats are gone — the invitation still shows the venue
    // as a preview, and hasSeating is false for every reader.
    expect(updated.venueId).toBe("grand-hall");
    expect(await listTables(event.id)).toEqual([]);
    expect(hasSeating(updated, await listTables(event.id))).toBe(false);
    const [guest] = await saveGuests(event.id, [{ name: "Walk-in Guest", partySize: 2 }]);
    await confirmBooking(guest.id, "Meat", null);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    const result = await checkIn({
      code: (await getGuestById(guest.id))!.entryCode!,
      operationId: `op-general-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected check-in to succeed");
    expect(result.tableLabel).toBeNull();
    expect(result.seatLabel).toBeNull();
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
  });
});

describe("POST /api/events/[id]/seating-toggle — route", () => {
  it("OFF with bookings → 409 SEATING_HAS_BOOKINGS; OFF clean → 200 seating false", async () => {
    const { event: booked, hostSecret: bookedSecret } =
      await createEventWithHostSecret({
        name: `Route Refused ${Date.now()}`,
        date: "2027-03-12T19:00:00",
        venueId: "grand-hall",
      });
    const [guest] = await saveGuests(booked.id, [{ name: "Booked Guest", partySize: 1 }]);
    await holdSeat(guest.id, (await listSeats(booked.id))[0].id);
    await confirmBooking(guest.id, "Meat", null);
    const { event: clean, hostSecret } = await createEventWithHostSecret({
      name: `Route Clean ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const refused = await toggleReq(booked.id, { seating: false }, bookedSecret);
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe("SEATING_HAS_BOOKINGS");
    // The refused event still has its tables.
    expect((await listTables(booked.id)).length).toBeGreaterThan(0);
    const ok = await toggleReq(clean.id, { seating: false }, hostSecret);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.seating).toBe(false);
    expect(body.changed).toBe(true);
    expect(await listTables(clean.id)).toEqual([]);
  });

  it("ON for a no-hall event → 409 SEATING_NEEDS_HALL", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Route No Hall ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
    });
    const res = await toggleReq(event.id, { seating: true }, hostSecret);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("SEATING_NEEDS_HALL");
  });

  it("no host secret → 403; unknown event → 404; bad body → 400", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Route Auth ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect((await toggleReq(event.id, { seating: false })).status).toBe(403);
    const missing = await toggleReq("no-such-event", { seating: false }, hostSecret);
    expect(missing.status).toBe(404);
    const bad = await toggleReq(event.id, { seating: "off" }, hostSecret);
    expect(bad.status).toBe(400);
    // The failed calls changed nothing.
    expect((await listTablesWithSeats(event.id)).length).toBeGreaterThan(0);
  });
});
