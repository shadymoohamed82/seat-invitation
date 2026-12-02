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
import { deleteEvent, getEvent } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import { holdSeat, confirmBooking } from "@/lib/booking";
import { checkIn } from "@/lib/checkin";
import { provisionHostSecret } from "@/lib/host-auth";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/lib/demo";
import { DELETE, GET } from "@/app/api/events/[id]/route";
import { PUT as putHostSecret } from "@/app/api/events/[id]/host-secret/route";

useTempDb();

function req(method: string, id: string, secret: string | null) {
  const url = `http://localhost/api/events/${id}${secret ? `?host=${secret}` : ""}`;
  return new NextRequest(new URL(url), { method });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("deleteEvent (library)", () => {
  it("deletes the event and its guests, bookings and check-ins", () => {
    const event = makeEvent(`Delete lib ${Date.now()}-${Math.random()}`);
    const saved = saveGuests(event.id, [{ name: "Delete Guest", partySize: 1 }]);
    const guest = saved[0];
    expect(guest.entryCode).toBeTruthy();
    const seats = row<{ id: string }>(
      getDb().prepare(`SELECT id FROM seats WHERE event_id = ? LIMIT 1`).get(event.id),
    )!;
    holdSeat(guest.id, seats.id);
    confirmBooking(guest.id, "Meat", null);
    checkIn({
      code: guest.entryCode!,
      operationId: `op-delete-${Date.now()}`,
      scannedAt: new Date().toISOString(),
      deviceLabel: "test",
    });
    expect(getEvent(event.id)).toBeTruthy();
    expect(deleteEvent(event.id)).toBe(true);
    expect(getEvent(event.id)).toBeUndefined();
    // Nothing of the event survives: guests, bookings, check-ins gone.
    const db = getDb();
    expect(
      row<{ n: number }>(
        db.prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        db.prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        db.prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
  });

  it("returns false for a missing event, and twice deletes only once", () => {
    expect(deleteEvent("no-such-event")).toBe(false);
    const event = makeEvent(`Delete twice ${Date.now()}-${Math.random()}`);
    expect(deleteEvent(event.id)).toBe(true);
    expect(deleteEvent(event.id)).toBe(false);
  });
});

describe("DELETE /api/events/[id] (route)", () => {
  it("403s without a secret, deletes with one, 410s afterwards", async () => {
    const event = makeEvent(`Delete route ${Date.now()}-${Math.random()}`);
    const noSecret = await DELETE(req("DELETE", event.id, null), params(event.id));
    expect(noSecret.status).toBe(403);
    const wrong = await DELETE(req("DELETE", event.id, "not-a-secret"), params(event.id));
    expect(wrong.status).toBe(403);
    expect(getEvent(event.id)).toBeTruthy();
    const secret = provisionHostSecret(event.id)!;
    const ok = await DELETE(req("DELETE", event.id, secret), params(event.id));
    expect(ok.status).toBe(200);
    expect(getEvent(event.id)).toBeUndefined();
    // v2.4 (item 5): a deleted event answers 410, not 404 — the
    // tombstone says the host deleted it.
    const gone = await DELETE(req("DELETE", event.id, secret), params(event.id));
    expect(gone.status).toBe(410);
  });

  it("deletes the demo event in explore mode, with no secret", async () => {
    const seeded = ensureDemoSeeded();
    expect(seeded).toBeTruthy();
    expect(getEvent(DEMO_EVENT_ID)).toBeTruthy();
    const res = await DELETE(req("DELETE", DEMO_EVENT_ID, null), params(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    expect(getEvent(DEMO_EVENT_ID)).toBeUndefined();
    // The seed heals the demo: it comes back on the next seed run.
    expect(ensureDemoSeeded()).toBeTruthy();
    expect(getEvent(DEMO_EVENT_ID)).toBeTruthy();
  });

  it("the demo dashboard API answers host:true with no secret (explore mode)", async () => {
    ensureDemoSeeded();
    const res = await GET(req("GET", DEMO_EVENT_ID, null), params(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.host).toBe(true);
    expect(data.event.id).toBe(DEMO_EVENT_ID);
  });

  it("a non-demo dashboard API still gates without a secret", async () => {
    const event = makeEvent(`Delete gate ${Date.now()}-${Math.random()}`);
    const res = await GET(req("GET", event.id, null), params(event.id));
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
    if (!getEvent(DEMO_EVENT_ID)) ensureDemoSeeded();
    const { getHostSecretHash, verifyHostSecret } = await import("@/lib/host-auth");
    const hashBefore = getHostSecretHash(DEMO_EVENT_ID);
    expect(hashBefore).toBeTruthy();
    const res = await putHostSecret(putReq(DEMO_EVENT_ID, {}), params(DEMO_EVENT_ID));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.hostSecret).toBeTruthy();
    expect(data.hostLink).toContain(DEMO_EVENT_ID);
    expect(getHostSecretHash(DEMO_EVENT_ID)).not.toBe(hashBefore);
    expect(verifyHostSecret(DEMO_EVENT_ID, data.hostSecret)).toBe(true);
  });

  it("still 403s a non-demo regenerate without its current secret", async () => {
    const event = makeEvent(`Claim gate ${Date.now()}-${Math.random()}`);
    provisionHostSecret(event.id);
    const res = await putHostSecret(putReq(event.id, {}), params(event.id));
    expect(res.status).toBe(403);
  });
});
