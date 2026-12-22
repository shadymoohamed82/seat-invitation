/**
 * Close-round security A — door credential + host-secret provisioning.
 *
 * Root causes pinned here:
 * 1. Door APIs treated the event id as the credential whenever the
 *    host had not set a PIN: anyone holding a public/general link
 *    (which carries the event id) could list guests, manual-check-in,
 *    walk-in, sync and read still-outside. Fix: an independent
 *    256-bit door credential (hash at rest, host-rotated/revoked) is
 *    mandatory on every door API for real events; the PIN, when set,
 *    is an additional factor. QR entry by guest entry code stays a
 *    separate credential (POST /api/checkin).
 * 2. POST /api/events/[id]/host-secret provisioned a host secret to
 *    ANY unauthenticated caller who knew the event id (OpenAPI
 *    already claimed host-only). Fix: owner account session, or the
 *    legacy recovery code, or demo explore — nothing else.
 * 3. provision/regenerate were read-then-write: two concurrent calls
 *    both "won" and the loser's returned secret silently did not
 *    work. Fix: CAS conditional UPDATE, rows=1, loser rejected.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { createEventWithHostSecret, updateEventSettings } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { listSeats, holdSeat, confirmBooking } from "@/features/seating";
import {
  provisionHostSecret, regenerateHostSecret, verifyHostSecret,
} from "@/lib/host-auth";
import { provisionRecoveryCode } from "@/lib/host-recovery";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import {
  rotateDoorCredential, revokeDoorCredential, verifyDoorCredential,
  DOOR_CREDENTIAL_HEADER,
} from "@/lib/door-credential";
import { GET as doorGuests } from "@/app/api/checkin/guests/route";
import { GET as stillOutside } from "@/app/api/checkin/still-outside/route";
import { GET as doorEvents } from "@/app/api/checkin/events/route";
import { POST as manual } from "@/app/api/checkin/manual/route";
import { POST as walkin } from "@/app/api/checkin/walkin/route";
import { POST as sync } from "@/app/api/checkin/sync/route";
import { POST as scan } from "@/app/api/checkin/route";
import { POST as postHostSecret, PUT as putHostSecret } from "@/app/api/events/[id]/host-secret/route";
import { POST as postDoorCred, DELETE as deleteDoorCred } from "@/app/api/events/[id]/door-credential/route";
import { newOperationId } from "@/lib/tokens";

await useTempDb();
let ip = 1;
const headers = (extra: Record<string, string> = {}) => ({
  "x-vercel-forwarded-for": `203.0.113.${(ip++ % 250) + 1}`,
  ...extra,
});
const get = (route: (r: NextRequest) => Promise<Response>, url: string, cred?: string, pin?: string) =>
  route(new NextRequest(url, {
    headers: headers({
      ...(cred ? { [DOOR_CREDENTIAL_HEADER]: cred } : {}),
      ...(pin ? { "x-door-pin": pin } : {}),
    }),
  }));
const post = (route: (r: NextRequest) => Promise<Response>, url: string, body: unknown, cred?: string) =>
  route(new NextRequest(url, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json", ...(cred ? { [DOOR_CREDENTIAL_HEADER]: cred } : {}) }),
    body: JSON.stringify(body),
  }));
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const now = () => new Date().toISOString();

async function confirmedGuest(eventId: string, name: string) {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Meat", null);
  return guest;
}

describe("door credential mandatory (no-PIN event)", () => {
  it("public-link guest (event id only) cannot list/manual/walkin/sync/still-outside/events; valid credential works; revoked rejected", async () => {
    const event = await makeEvent(`SecA door ${Date.now()}-${Math.random()}`);
    const guest = await confirmedGuest(event.id, "Door Guest");
    const guest2 = await confirmedGuest(event.id, "Second Guest");

    // No credential provisioned yet: fail closed everywhere.
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`)).status).toBe(403);
    expect((await get(stillOutside, `http://localhost/api/checkin/still-outside?event=${event.id}`)).status).toBe(403);
    const evRes = await get(doorEvents, `http://localhost/api/checkin/events?event=${event.id}`);
    expect(((await evRes.json()).events as unknown[]).length).toBe(0);
    expect((await post(manual, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(), eventId: event.id, guestId: guest.id, scannedAt: now(),
    })).status).toBe(403);
    expect((await post(walkin, "http://localhost/api/checkin/walkin", {
      operationId: newOperationId(), eventId: event.id, name: "Walk In", partySize: 1, scannedAt: now(),
    })).status).toBe(403);
    expect((await post(sync, "http://localhost/api/checkin/sync", {
      events: [{ operationId: newOperationId(), eventId: event.id, guestId: guest.id, method: "manual-name", scannedAt: now() }],
    })).status).toBe(403);

    const cred = (await rotateDoorCredential(event.id))!;
    expect(cred.length).toBeGreaterThanOrEqual(43);
    expect(await verifyDoorCredential(event.id, cred)).toBe(true);
    expect(await verifyDoorCredential(event.id, event.id)).toBe(false);

    // Wrong credential rejected; valid works on every surface.
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, "wrong")).status).toBe(403);
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, cred)).status).toBe(200);
    expect((await get(stillOutside, `http://localhost/api/checkin/still-outside?event=${event.id}`, cred)).status).toBe(200);
    const evOk = await get(doorEvents, `http://localhost/api/checkin/events?event=${event.id}`, cred);
    expect(((await evOk.json()).events as { id: string }[]).map((e) => e.id)).toEqual([event.id]);
    expect((await post(manual, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(), eventId: event.id, guestId: guest.id, scannedAt: now(),
    }, cred)).status).toBe(200);
    expect((await post(walkin, "http://localhost/api/checkin/walkin", {
      operationId: newOperationId(), eventId: event.id, name: "Walk In", partySize: 1, scannedAt: now(),
    }, cred)).status).toBe(200);
    expect((await post(sync, "http://localhost/api/checkin/sync", {
      events: [{ operationId: newOperationId(), eventId: event.id, guestId: guest2.id, method: "manual-name", scannedAt: now(), doorCredential: cred }],
    })).status).toBe(200);

    // Revoke: the same credential is now rejected everywhere.
    await revokeDoorCredential(event.id);
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, cred)).status).toBe(403);
    expect((await post(manual, "http://localhost/api/checkin/manual", {
      operationId: newOperationId(), eventId: event.id, guestId: guest.id, scannedAt: now(),
    }, cred)).status).toBe(403);

    // Rotate: old stays dead, new works.
    const cred2 = (await rotateDoorCredential(event.id))!;
    expect(cred2).not.toBe(cred);
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, cred)).status).toBe(403);
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, cred2)).status).toBe(200);
  });

  it("PIN event: credential AND PIN both required", async () => {
    const event = await makeEvent(`SecA pin ${Date.now()}-${Math.random()}`);
    await updateEventSettings(event.id, { doorPin: "4321" });
    const cred = (await rotateDoorCredential(event.id))!;
    // PIN alone (old behaviour) no longer opens the door.
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}&pin=4321`)).status).toBe(403);
    // Credential alone: PIN still required.
    const noPin = await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, cred);
    expect(noPin.status).toBe(403);
    expect((await noPin.json()).code).toBe("WRONG_PIN");
    // Both: open.
    expect((await get(doorGuests, `http://localhost/api/checkin/guests?event=${event.id}`, cred, "4321")).status).toBe(200);
  });

  it("QR guest entry is separate: entry code checks in without door credential", async () => {
    const event = await makeEvent(`SecA qr ${Date.now()}-${Math.random()}`);
    const guest = await confirmedGuest(event.id, "Qr Guest");
    const res = await post(scan, "http://localhost/api/checkin", {
      operationId: newOperationId(), code: guest.entryCode, eventId: event.id, scannedAt: now(), method: "qr",
    });
    expect(res.status).toBe(200);
  });

  it("host-only provisioning endpoint: nobody/deputy refused, host secret rotates + revokes", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `SecA prov ${Date.now()}`, date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    const anon = await postDoorCred(new NextRequest(`http://localhost/api/events/${event.id}/door-credential`, {
      method: "POST", headers: headers(),
    }), params(event.id));
    expect(anon.status).toBe(403);
    const ok = await postDoorCred(new NextRequest(`http://localhost/api/events/${event.id}/door-credential?host=${hostSecret}`, {
      method: "POST", headers: headers(),
    }), params(event.id));
    expect(ok.status).toBe(201);
    const data = await ok.json();
    expect(data.doorCredential).toBeTruthy();
    expect(data.doorLink).toContain("#door=");
    expect(await verifyDoorCredential(event.id, data.doorCredential)).toBe(true);
    const del = await deleteDoorCred(new NextRequest(`http://localhost/api/events/${event.id}/door-credential?host=${hostSecret}`, {
      method: "DELETE", headers: headers(),
    }), params(event.id));
    expect(del.status).toBe(200);
    expect(await verifyDoorCredential(event.id, data.doorCredential)).toBe(false);
  });
});

describe("host-secret provisioning requires proof of ownership", () => {
  it("unauthenticated POST on a secret-less event is refused and provisions nothing", async () => {
    const event = await makeEvent(`SecA legacy ${Date.now()}-${Math.random()}`);
    const res = await postHostSecret(new NextRequest(`http://localhost/api/events/${event.id}/host-secret`, {
      method: "POST", headers: headers({ "Content-Type": "application/json" }), body: "{}",
    }), params(event.id));
    expect(res.status).toBe(403);
    // Nothing was provisioned: a second unauthenticated try still 403, not 409.
    const again = await postHostSecret(new NextRequest(`http://localhost/api/events/${event.id}/host-secret`, {
      method: "POST", headers: headers({ "Content-Type": "application/json" }), body: "{}",
    }), params(event.id));
    expect(again.status).toBe(403);
  });

  it("legacy recovery code proves ownership; wrong code refused", async () => {
    const event = await makeEvent(`SecA rec ${Date.now()}-${Math.random()}`);
    const code = await provisionRecoveryCode(event.id);
    const wrong = await postHostSecret(new NextRequest(`http://localhost/api/events/${event.id}/host-secret`, {
      method: "POST", headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ recoveryCode: "AAAA-BBBB-CCCC" }),
    }), params(event.id));
    expect(wrong.status).toBe(403);
    const ok = await postHostSecret(new NextRequest(`http://localhost/api/events/${event.id}/host-secret`, {
      method: "POST", headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ recoveryCode: code }),
    }), params(event.id));
    expect(ok.status).toBe(201);
    const data = await ok.json();
    expect(await verifyHostSecret(event.id, data.hostSecret)).toBe(true);
  });

  it("account-owned event: owner session provisions, stranger session refused", async () => {
    const event = await makeEvent(`SecA owned ${Date.now()}-${Math.random()}`);
    const { account: owner } = await createAccount(`seca-owner-${Date.now()}@example.com`, "correct-horse-battery-staple");
    const { account: stranger } = await createAccount(`seca-stranger-${Date.now()}@example.com`, "correct-horse-battery-staple");
    expect((await claimEvent(event.id, owner.id)).outcome).toBe("claimed");
    const ownerSession = await createSession(owner.id);
    const strangerSession = await createSession(stranger.id);
    const asSession = (s: { token: string; csrfToken: string }) =>
      postHostSecret(new NextRequest(`http://localhost/api/events/${event.id}/host-secret`, {
        method: "POST",
        headers: headers({
          "Content-Type": "application/json",
          Cookie: `si_session=${s.token}; si_csrf=${s.csrfToken}`,
          "x-csrf-token": s.csrfToken,
        }),
        body: "{}",
      }), params(event.id));
    expect((await asSession(strangerSession)).status).toBe(403);
    const ok = await asSession(ownerSession);
    expect(ok.status).toBe(201);
    expect(await verifyHostSecret(event.id, (await ok.json()).hostSecret)).toBe(true);
  });
});

describe("host-secret concurrency (CAS, loser rejected)", () => {
  it("concurrent provision: exactly one winner, its secret works", async () => {
    const event = await makeEvent(`SecA cas1 ${Date.now()}-${Math.random()}`);
    const results = await Promise.all([
      provisionHostSecret(event.id), provisionHostSecret(event.id),
      provisionHostSecret(event.id), provisionHostSecret(event.id),
    ]);
    const winners = results.filter(Boolean) as string[];
    expect(winners.length).toBe(1);
    expect(await verifyHostSecret(event.id, winners[0])).toBe(true);
  });

  it("concurrent regenerate with same current secret: exactly one winner", async () => {
    const event = await makeEvent(`SecA cas2 ${Date.now()}-${Math.random()}`);
    const current = (await provisionHostSecret(event.id))!;
    const results = await Promise.all([
      regenerateHostSecret(event.id, current),
      regenerateHostSecret(event.id, current),
      regenerateHostSecret(event.id, current),
    ]);
    const winners = results.filter(Boolean) as string[];
    expect(winners.length).toBe(1);
    expect(await verifyHostSecret(event.id, winners[0])).toBe(true);
    expect(await verifyHostSecret(event.id, current)).toBe(false);
  });

  it("concurrent PUT regenerate over HTTP: one 200, losers rejected, winner works", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `SecA cas3 ${Date.now()}`, date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    const put = () => putHostSecret(new NextRequest(`http://localhost/api/events/${event.id}/host-secret`, {
      method: "PUT", headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ hostSecret }),
    }), params(event.id));
    const responses = await Promise.all([put(), put(), put()]);
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect(statuses.slice(1).every((s) => s === 403 || s === 409)).toBe(true);
    const winner = responses.find((r) => r.status === 200)!;
    expect(await verifyHostSecret(event.id, (await winner.json()).hostSecret)).toBe(true);
  });
});
