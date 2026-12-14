/**
 * Delete-event tests (v2.2).
 *
 * The rule: deleting an event removes the event and everything in it
 * — guests, bookings, check-ins — in one transaction, and is a host
 * action: without a valid host secret the route answers 403. The demo
 * event is deletable in explore mode (isHostRequest returns true for
 * it); the seed re-creates it when missing. These tests invoke the
 * route handlers directly with real NextRequest objects, so they prove
 * the HTTP behaviour (403 / 404 / 200), not just the library function.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { getDb, row } from "@/lib/db";
import { deleteEvent, getEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { provisionHostSecret } from "@/lib/host-auth";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/features/events";
import { DELETE, GET } from "@/app/api/events/[id]/route";
import { PUT as putHostSecret } from "@/app/api/events/[id]/host-secret/route";

await useTempDb();

function req(method: string, id: string, secret: string | null) {
  const url = `http://localhost/api/events/${id}${secret ? `?host=${secret}` : ""}`;
  return new NextRequest(new URL(url), { method });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("deleteEvent (library)", () => {
  it("deletes the event and its guests, bookings and check-ins", async () => {
    const event = await makeEvent(`Delete lib ${Date.now()}-${Math.random()}`);
    const saved = await saveGuests(event.id, [{ name: "Delete Guest", partySize: 1 }]);
    const guest = saved[0];
    expect(guest.entryCode).toBeTruthy();
    const seats = row<{ id: string }>(
      await (await getDb()).prepare(`SELECT id FROM seats WHERE event_id = ? LIMIT 1`).get(event.id),
    )!;
    await holdSeat(guest.id, seats.id);
    await confirmBooking(guest.id, "Meat", null);
    await checkIn({
      code: guest.entryCode!,
      operationId: `op-delete-${Date.now()}`,
      scannedAt: new Date().toISOString(),
      deviceLabel: "test",
    });
    expect(await getEvent(event.id)).toBeTruthy();
    expect(await deleteEvent(event.id)).toBe(true);
    expect(await getEvent(event.id)).toBeUndefined();
    // Nothing of the event survives: guests, bookings, check-ins gone.
    const db = await getDb();
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
  });

  it("a forced failure mid-delete rolls everything back — no half-deleted event", async () => {
    // Plan E9 pin (row 5 slice 5E): tombstones, check-ins, seat
    // release, guests and the event row are ONE transaction. A
    // trigger aborts the guests delete (after the tombstone write
    // and the seat release have run) — the event, its guest and
    // NO tombstone must survive, and the delete must succeed once
    // the failure is gone.
    const event = await makeEvent(`Delete rollback ${Date.now()}-${Math.random()}`);
    const saved = await saveGuests(event.id, [{ name: "Rollback Guest", partySize: 1 }]);
    const db = await getDb();
    await db.exec(
      `CREATE TRIGGER e9_fail_guest_delete BEFORE DELETE ON guests
       WHEN OLD.event_id = '${event.id}'
       BEGIN SELECT RAISE(ABORT, 'injected delete failure'); END;`,
    );
    try {
      await expect(deleteEvent(event.id)).rejects.toThrow();
    } finally {
      await db.exec(`DROP TRIGGER IF EXISTS e9_fail_guest_delete`);
    }
    expect(await getEvent(event.id)).toBeTruthy();
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(1);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM deleted_events WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await db
          .prepare(`SELECT COUNT(*) AS n FROM deleted_event_invites WHERE event_id = ?`)
          .get(event.id),
      )?.n,
    ).toBe(0);
    expect(saved[0].token).toBeTruthy();
    // With the failure gone the same delete lands whole.
    expect(await deleteEvent(event.id)).toBe(true);
    expect(await getEvent(event.id)).toBeUndefined();
  });

  it("returns false for a missing event, and twice deletes only once", async () => {
    expect(await deleteEvent("no-such-event")).toBe(false);
    const event = await makeEvent(`Delete twice ${Date.now()}-${Math.random()}`);
    expect(await deleteEvent(event.id)).toBe(true);
    expect(await deleteEvent(event.id)).toBe(false);
  });
});

describe("DELETE /api/events/[id] (route)", () => {
  it("403s without a secret, deletes with one, 410s afterwards", async () => {
    const event = await makeEvent(`Delete route ${Date.now()}-${Math.random()}`);
    const noSecret = await DELETE(await req("DELETE", event.id, null), params(event.id));
    expect(noSecret.status).toBe(403);
    const wrong = await DELETE(await req("DELETE", event.id, "not-a-secret"), params(event.id));
    expect(wrong.status).toBe(403);
    expect(await getEvent(event.id)).toBeTruthy();
    const secret = (await provisionHostSecret(event.id))!;
    const ok = await DELETE(await req("DELETE", event.id, secret), params(event.id));
    expect(ok.status).toBe(200);
    expect(await getEvent(event.id)).toBeUndefined();
    // v2.4 (item 5): a deleted event answers 410, not 404 — the
    // tombstone says the host deleted it.
    const gone = await DELETE(await req("DELETE", event.id, secret), params(event.id));
    expect(gone.status).toBe(410);
  });

  it("deletes the demo event in explore mode, with no secret", async () => {
    const seeded = await ensureDemoSeeded();
    expect(seeded).toBeTruthy();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
    const res = await DELETE(await req("DELETE", DEMO_EVENT_ID, null), params(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    expect(await getEvent(DEMO_EVENT_ID)).toBeUndefined();
    // The seed heals the demo: it comes back on the next seed run.
    expect(await ensureDemoSeeded()).toBeTruthy();
    expect(await getEvent(DEMO_EVENT_ID)).toBeTruthy();
  });

  it("the demo dashboard API answers host:true with no secret (explore mode)", async () => {
    await ensureDemoSeeded();
    const res = await GET(await req("GET", DEMO_EVENT_ID, null), params(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.host).toBe(true);
    expect(data.event.id).toBe(DEMO_EVENT_ID);
  });

  it("a non-demo dashboard API still gates without a secret", async () => {
    const event = await makeEvent(`Delete gate ${Date.now()}-${Math.random()}`);
    const res = await GET(await req("GET", event.id, null), params(event.id));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.host).toBe(false);
    expect(data.guests).toEqual([]);
    expect(data.stats).toBeNull();
  });
});

describe("PUT /api/events/[id]/host-secret — demo claim (v2.2)", () => {
  function putReq(id: string, body: unknown) {
    return new NextRequest(new URL(`http://localhost/api/events/${id}/host-secret`), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("regenerates the demo secret with no current secret, and the new one verifies", async () => {
    // The demo may already exist (an earlier test in this file seeds
    // it) — seed only if it is missing, and compare hashes, not the
    // discarded original secret.
    if (!await getEvent(DEMO_EVENT_ID)) await ensureDemoSeeded();
    const { getHostSecretHash, verifyHostSecret } = await import("@/lib/host-auth");
    const hashBefore = await getHostSecretHash(DEMO_EVENT_ID);
    expect(hashBefore).toBeTruthy();
    const res = await putHostSecret(await putReq(DEMO_EVENT_ID, {}), params(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.hostSecret).toBeTruthy();
    expect(data.hostLink).toContain(DEMO_EVENT_ID);
    expect(await getHostSecretHash(DEMO_EVENT_ID)).not.toBe(hashBefore);
    expect(await verifyHostSecret(DEMO_EVENT_ID, data.hostSecret)).toBe(true);
  });

  it("still 403s a non-demo regenerate without its current secret", async () => {
    const event = await makeEvent(`Claim gate ${Date.now()}-${Math.random()}`);
    await provisionHostSecret(event.id);
    const res = await putHostSecret(await putReq(event.id, {}), params(event.id));
    expect(res.status).toBe(403);
  });
});
