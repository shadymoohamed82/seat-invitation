/**
 * DF-76 — removing an ARRIVED guest → 500, guest stays ARRIVED.
 *
 * Found live by the FDE rehearsal (2026-12-06, reproduced 3×):
 * PATCH /api/events/<id>/guests/<guestId> {action:"remove"} on a
 * checked-in guest returned 500 INTERNAL_ERROR. Cause:
 * checkin_events.guest_id REFERENCES guests(id) with NO ON DELETE
 * CASCADE (migration 000); removeGuest deleted bookings but never
 * the guest's checkin_events rows, so DELETE FROM guests hit the FK.
 *
 * Night-of case: the door checks in the wrong person, the host tries
 * to remove them — the dashboard 500s and the guest stays ARRIVED,
 * with no in-product workaround on a real event (no reset exists).
 *
 * These tests prove the fix at service + API level, on a temp DB:
 * - removing an ARRIVED guest succeeds (200, no 500), the guest is
 *   gone, ALL their checkin_events rows are gone (first scan + the
 *   second-scan row), their seat is FREE again, the tombstone still
 *   answers 410, and eventStats / the dashboard numbers stay
 *   consistent (arrived drops, the staying guest is untouched).
 * - removing a non-arrived guest still works exactly as before.
 * - sibling removal paths: a guest with a resend row + a keep-apart
 *   rule removes cleanly (those tables cascade in 010 — the audit
 *   that checkin_events was the only gap), and deleteEvent still
 *   removes a whole event with arrived guests.
 * - undo after removing an ARRIVED guest restores them INVITED with
 *   no seats and no check-in rows (they have not re-entered).
 *
 * No test data touches the live DB (temp DB via setup.ts).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb, row } from "@/lib/db";
import {
  createEventWithHostSecret,
  deleteEvent,
  eventStats,
  hasDoorCheckins,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { confirmBooking, holdSeat } from "@/features/seating";
import {
  getDeletedGuestByToken,
  getGuestById,
  listGuests,
  removeGuest,
  restoreGuest,
  saveGuests,
} from "@/features/guests";
import { newId, newOperationId } from "@/lib/tokens";
import { PATCH as guestRoute } from "@/app/api/events/[id]/guests/[guestId]/route";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";

await useTempDb();

async function confirmedGuest(eventId: string, name: string) {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Meat", null);
  return { guest, seat };
}

async function checkInGuest(eventId: string, guestId: string, method: "qr" | "manual-name" = "qr") {
  const res = await checkIn({
    operationId: newOperationId(),
    guestId,
    method,
    scannedAt: new Date().toISOString(),
    eventId,
  });
  expect(res.ok).toBe(true);
  return res;
}

async function countRows(guestId: string): Promise<number> {
  const db = await getDb();
  return (
    row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guestId),
    )?.n ?? 0
  );
}

describe("DF-76 — removing an ARRIVED guest", () => {
  it("succeeds: guest gone, every check-in row gone, seat FREE, stats consistent", async () => {
    const event = await makeEvent(`DF-76 arrived ${Date.now()}`);
    const arrived = await confirmedGuest(event.id, "Wrong Person");
    const staying = await confirmedGuest(event.id, "Staying Guest");
    // Two check-in rows: first scan + a second scan (alreadyEntered
    // writes a second row with the second attempt's method).
    await checkInGuest(event.id, arrived.guest.id, "qr");
    await checkInGuest(event.id, arrived.guest.id, "manual-name");
    await checkInGuest(event.id, staying.guest.id, "qr");
    expect((await getGuestById(arrived.guest.id))?.status).toBe("ARRIVED");
    expect(await countRows(arrived.guest.id)).toBe(2);
    expect(await countRows(staying.guest.id)).toBe(1);

    const before = await eventStats(event.id);
    expect(before.arrived).toBe(2);
    expect(before.confirmed).toBe(2);

    // The exact call the dashboard made live — and the exact failure.
    await removeGuest(arrived.guest.id);

    expect(await getGuestById(arrived.guest.id)).toBeUndefined();
    expect(await countRows(arrived.guest.id)).toBe(0);
    // The staying guest is untouched: still ARRIVED, row still there.
    expect((await getGuestById(staying.guest.id))?.status).toBe("ARRIVED");
    expect(await countRows(staying.guest.id)).toBe(1);
    expect((await listGuests(event.id)).map((g) => g.name)).toEqual(["Staying Guest"]);
    // The seat is free again and the meal count no longer counts them.
    expect((await listSeats(event.id)).find((s) => s.id === arrived.seat.id)?.status).toBe("FREE");
    const after = await eventStats(event.id);
    expect(after.arrived).toBe(1);
    expect(after.confirmed).toBe(1);
    expect(after.invited).toBe(1);
    expect(after.meals).toEqual({ Meat: 1 });
    // The removed guest's link still answers 410 (tombstone intact).
    const res = await inviteRoute(
      new NextRequest(`http://localhost/api/invite/${arrived.guest.token}`),
      { params: Promise.resolve({ token: arrived.guest.token! }) },
    );
    expect(res.status).toBe(410);
    expect((await getDeletedGuestByToken(arrived.guest.token!))?.guestName).toBe("Wrong Person");
    // The door still knows the event had a check-in (the staying one).
    expect(await hasDoorCheckins(event.id)).toBe(true);
  });

  it("works through the dashboard route: PATCH remove on an ARRIVED guest is 200, not 500", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `DF-76 route ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const { guest } = await confirmedGuest(event.id, "Route Wrong Person");
    await checkInGuest(event.id, guest.id, "qr");
    expect(await countRows(guest.id)).toBe(1);

    const res = await guestRoute(
      new NextRequest(
        `http://localhost/api/events/${event.id}/guests/${guest.id}?host=${encodeURIComponent(hostSecret)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "remove" }),
        },
      ),
      { params: Promise.resolve({ id: event.id, guestId: guest.id }) },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true });
    expect(await getGuestById(guest.id)).toBeUndefined();
    expect(await countRows(guest.id)).toBe(0);
  });

  it("removing a non-arrived guest still works as before (confirmed + invited)", async () => {
    const event = await makeEvent(`DF-76 non-arrived ${Date.now()}`);
    const confirmed = await confirmedGuest(event.id, "Confirmed Leaver");
    const [invited] = await saveGuests(event.id, [{ name: "Invited Leaver", partySize: 1 }]);
    await removeGuest(confirmed.guest.id);
    expect(await getGuestById(confirmed.guest.id)).toBeUndefined();
    expect((await listSeats(event.id)).find((s) => s.id === confirmed.seat.id)?.status).toBe("FREE");
    await removeGuest(invited.id);
    expect(await getGuestById(invited.id)).toBeUndefined();
    expect(await listGuests(event.id)).toEqual([]);
    const stats = await eventStats(event.id);
    expect(stats.invited).toBe(0);
    expect(stats.arrived).toBe(0);
    expect(stats.confirmed).toBe(0);
  });

  it("sibling rows naming the guest go too: resend record + keep-apart rule (010 cascades)", async () => {
    const event = await makeEvent(`DF-76 siblings ${Date.now()}`);
    const [leaver, keeper] = await saveGuests(event.id, [
      { name: "Leaver", partySize: 1 },
      { name: "Keeper", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(leaver.id, seat.id);
    await confirmBooking(leaver.id, "Meat", null);
    await checkInGuest(event.id, leaver.id, "qr");
    const db = await getDb();
    await db
      .prepare(`INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`)
      .run(newId(), event.id, leaver.id, "entry-code", new Date().toISOString());
    await db
      .prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`)
      .run(newId(), event.id, leaver.id, keeper.id);

    await removeGuest(leaver.id);

    expect(await getGuestById(leaver.id)).toBeUndefined();
    expect(await countRows(leaver.id)).toBe(0);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM guest_link_resends WHERE guest_id = ?`).get(leaver.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM keep_apart WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    expect((await getGuestById(keeper.id))?.name).toBe("Keeper");
  });

  it("undo after removing an ARRIVED guest restores them INVITED, with no seats and no check-in rows", async () => {
    const event = await makeEvent(`DF-76 undo ${Date.now()}`);
    const { guest, seat } = await confirmedGuest(event.id, "Undone Arrival");
    await checkInGuest(event.id, guest.id, "qr");
    await removeGuest(guest.id);
    expect(await restoreGuest(guest.id, event.id)).toBe(true);
    const restored = await getGuestById(guest.id);
    expect(restored?.status).toBe("INVITED");
    expect(restored?.token).toBe(guest.token);
    expect(await countRows(guest.id)).toBe(0);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
    expect((await eventStats(event.id)).arrived).toBe(0);
  });

  it("deleteEvent still removes a whole event with arrived guests (sibling path, unchanged)", async () => {
    const event = await makeEvent(`DF-76 delete-event ${Date.now()}`);
    const { guest } = await confirmedGuest(event.id, "Arrived At Delete");
    await checkInGuest(event.id, guest.id, "qr");
    expect(await deleteEvent(event.id)).toBe(true);
    expect(await countRows(guest.id)).toBe(0);
    expect(await getGuestById(guest.id)).toBeUndefined();
  });
});
