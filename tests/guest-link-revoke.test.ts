/**
 * ATLAS W2-11 (revoke half): host revokes a forwarded guest link
 * from the Guests row.
 *
 * Pins:
 * - Revoke rotates BOTH the invitation token and the entry code in
 *   one step: the forwarded link and a copied QR/entry code die
 *   immediately, everywhere (invite payload, invite GET, entry-code
 *   lookup, resend-my-link by old code). Seat booking, status, meal
 *   and party size survive — the real guest keeps their night; only
 *   an unconfirmed seat HOLD is released (whoever held it can no
 *   longer confirm it).
 * - The fresh link is the reissue path: the host copies it and sends
 *   it themselves — nothing is ever sent automatically.
 * - Every revoke writes an audit row (guest_link_revoked, actor
 *   host/deputy, guest named, never a token or code). The legacy
 *   "regenerate-token" action goes through the same audited path —
 *   no unaudited back door.
 * - Permission matrix unchanged: "manage" (host + deputy). Nobody
 *   without a credential, and no cross-event guest id, can revoke.
 * - Demo honesty: a sample guest has no link to revoke — the server
 *   refuses, so the demo's sample entry codes keep working.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import {
  findGuestForResend,
  getGuestByEntryCode,
  getGuestById,
  getGuestByToken,
  loadInvitePayload,
  revokeGuestLink,
  saveGuests,
} from "@/features/guests";
import { PATCH as guestPatch } from "@/app/api/events/[id]/guests/[guestId]/route";
import { GET as inviteGet } from "@/app/api/invite/[token]/route";
import { createEventWithHostSecret } from "@/features/events";
import { provisionDeputy } from "@/lib/host-recovery";
import { listAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";

await useTempDb();

let ipCounter = 0;
function req(url: string, opts: { hostSecret?: string; body?: unknown } = {}): NextRequest {
  const ip = `203.0.113.${(ipCounter++ % 250) + 1}`;
  const full = opts.hostSecret
    ? `${url}?host=${encodeURIComponent(opts.hostSecret)}`
    : url;
  return new NextRequest(new URL(full), {
    method: opts.body !== undefined ? "PATCH" : "GET",
    headers: {
      "x-vercel-forwarded-for": ip,
      "x-forwarded-for": ip,
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

function patchGuest(eventId: string, guestId: string, secret: string | undefined, action: string) {
  return guestPatch(
    req(`http://localhost/api/events/${eventId}/guests/${guestId}`, {
      hostSecret: secret,
      body: { action },
    }),
    { params: Promise.resolve({ id: eventId, guestId }) },
  );
}

describe("revokeGuestLink — forwarded link dies everywhere", () => {
  it("rotates token + entry code, keeps the guest's night, releases only the hold", async () => {
    const event = await makeEvent(`Revoke core ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Forwarded Guest", partySize: 2, phone: "+201000000000" },
    ]);
    const oldToken = guest.token as string;
    const oldCode = guest.entryCode as string;
    // A confirmed meal + an unconfirmed hold + a booked seat, as the
    // night might look when the host discovers the forward.
    const db = await getDb();
    await db
      .prepare(`UPDATE guests SET status = 'CONFIRMED', meal = 'Chicken' WHERE id = ?`)
      .run(guest.id);
    const seats = (await db
      .prepare(`SELECT id FROM seats WHERE event_id = ? ORDER BY id LIMIT 2`)
      .all(event.id)) as { id: string }[];
    expect(seats.length).toBe(2);
    await db
      .prepare(
        `UPDATE seats SET status = 'HELD', held_by_guest_id = ?, hold_expires_at = ? WHERE id = ?`,
      )
      .run(guest.id, new Date(Date.now() + 300_000).toISOString(), seats[0].id);
    await db
      .prepare(
        `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`,
      )
      .run(guest.id, seats[1].id);

    const revoked = await revokeGuestLink(guest.id, "host");

    expect(revoked.token).toBeTruthy();
    expect(revoked.token).not.toBe(oldToken);
    expect(revoked.entryCode).toBeTruthy();
    expect(revoked.entryCode).not.toBe(oldCode);
    // The real guest keeps their night.
    expect(revoked.status).toBe("CONFIRMED");
    expect(revoked.meal).toBe("Chicken");
    expect(revoked.partySize).toBe(2);
    const seatRows = (await db
      .prepare(`SELECT id, status, held_by_guest_id, booked_by_guest_id FROM seats WHERE id IN (?, ?) ORDER BY id`)
      .all(seats[0].id, seats[1].id)) as Record<string, unknown>[];
    // Hold released (nobody can confirm it with the dead link)…
    expect(seatRows[0].status).toBe("FREE");
    expect(seatRows[0].held_by_guest_id).toBeNull();
    // …booked seat untouched.
    expect(seatRows[1].status).toBe("BOOKED");
    expect(seatRows[1].booked_by_guest_id).toBe(guest.id);

    // Old credentials are dead at every lookup gate.
    expect(await getGuestByToken(oldToken)).toBeUndefined();
    expect(await getGuestByEntryCode(oldCode)).toBeUndefined();
    expect(
      await findGuestForResend({ entryCode: oldCode, name: "Forwarded Guest" }),
    ).toBeUndefined();
    const payload = await loadInvitePayload(oldToken);
    expect(payload.kind).toBe("not-found");

    // The fresh link is a working invitation for the same guest.
    const fresh = await loadInvitePayload(revoked.token as string);
    expect(fresh.kind).toBe("ok");
    if (fresh.kind === "ok") expect(fresh.payload.guest.id).toBe(guest.id);
    expect((await getGuestByEntryCode(revoked.entryCode as string))?.id).toBe(guest.id);
  });

  it("old link answers a calm 404 with no event or guest data", async () => {
    const event = await makeEvent(`Revoke leak ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Secret Name", partySize: 1 }]);
    const oldToken = guest.token as string;
    await revokeGuestLink(guest.id, "host");
    const res = await inviteGet(req(`http://localhost/api/invite/${oldToken}`), {
      params: Promise.resolve({ token: oldToken }),
    });
    expect(res.status).toBe(404);
    const text = await res.text();
    expect(text).not.toContain(event.name);
    expect(text).not.toContain("Secret Name");
    expect(text).not.toContain(oldToken);
  });

  it("writes an audit row naming the guest and actor, never a credential", async () => {
    const event = await makeEvent(`Revoke audit ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Audited Guest", partySize: 1 }]);
    const oldToken = guest.token as string;
    const oldCode = guest.entryCode as string;
    const revoked = await revokeGuestLink(guest.id, "deputy");
    const entries = (await listAudit(event.id)).filter(
      (e) => e.action === "guest_link_revoked",
    );
    expect(entries.length).toBe(1);
    expect(entries[0].actor).toBe("deputy");
    expect(entries[0].detail).toContain("Audited Guest");
    for (const secret of [oldToken, oldCode, revoked.token, revoked.entryCode]) {
      expect(entries[0].detail).not.toContain(secret as string);
    }
  });
});

describe("revoke route — permission matrix", () => {
  it("nobody cannot revoke; deputy can; cross-event id is 404", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Revoke matrix ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Matrix Guest", partySize: 1 }]);
    const before = (await getGuestById(guest.id))?.token;

    const nobody = await patchGuest(event.id, guest.id, undefined, "revoke-link");
    expect(nobody.status).toBe(403);
    expect((await getGuestById(guest.id))?.token).toBe(before);

    // A host of ANOTHER event, naming this guest under their own
    // event id: 404, never a cross-event revoke.
    const other = await createEventWithHostSecret({
      name: `Revoke other ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const cross = await patchGuest(other.event.id, guest.id, other.hostSecret, "revoke-link");
    expect(cross.status).toBe(404);
    expect((await getGuestById(guest.id))?.token).toBe(before);

    const { deputySecret } = await provisionDeputy(event.id, "Dana Deputy");
    const asDeputy = await patchGuest(event.id, guest.id, deputySecret, "revoke-link");
    expect(asDeputy.status).toBe(200);
    const data = await asDeputy.json();
    expect(data.guest.token).not.toBe(before);
    expect(data.revoked).toBe(true);
    const entries = (await listAudit(event.id)).filter(
      (e) => e.action === "guest_link_revoked",
    );
    expect(entries.length).toBe(1);
    expect(entries[0].actor).toBe("deputy");
  });

  it("legacy regenerate-token takes the same audited path (no back door)", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Revoke legacy ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Legacy Guest", partySize: 1 }]);
    const oldCode = guest.entryCode;
    const res = await patchGuest(event.id, guest.id, hostSecret, "regenerate-token");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.guest.entryCode).not.toBe(oldCode);
    const entries = (await listAudit(event.id)).filter(
      (e) => e.action === "guest_link_revoked",
    );
    expect(entries.length).toBe(1);
    expect(entries[0].actor).toBe("host");
  });

  it("a demo sample guest cannot be revoked (no link exists to revoke)", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: `Revoke sample ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Sample Guest", partySize: 1 }]);
    const db = await getDb();
    await db.prepare(`UPDATE guests SET is_sample = 1 WHERE id = ?`).run(guest.id);
    const before = (await getGuestById(guest.id))?.token;
    const res = await patchGuest(event.id, guest.id, hostSecret, "revoke-link");
    expect(res.status).toBe(400);
    expect((await getGuestById(guest.id))?.token).toBe(before);
    expect(
      (await listAudit(event.id)).filter((e) => e.action === "guest_link_revoked").length,
    ).toBe(0);
  });
});
