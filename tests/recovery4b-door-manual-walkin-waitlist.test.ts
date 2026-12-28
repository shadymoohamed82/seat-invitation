/**
 * Recovery Phase 4, Card B — manual check-in, walk-ins, waitlist.
 * Fail-first defects:
 *  B1 host walk-in admit/decline succeeded server-side but the
 *     dashboard validated a `d.g` object the route never returns
 *     (flat WalkInResult), so every decision showed a failure
 *     notice and never reloaded.
 *  B2 a DECLINED guest was admitted by manual check-in on a
 *     seatless event (and seated with a stale booking), although
 *     the door UI promises "the server refuses them too, 409
 *     NOT_CONFIRMED" and shows no check-in button for them.
 *  B3 joinWaitlist stamped DECLINED / ARRIVED / already-seated
 *     guests — polluting the host inbox / waitlist names.
 *     (Finished-event joins already 409 REPLIES_CLOSED via the
 *     access gate; pinned below as characterisation.)
 */
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { createEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { admitWalkIn, joinWaitlist, recordWalkIn } from "@/features/door-rush";
import { POST as postWaitlist } from "@/app/api/invite/[token]/waitlist/route";
import { getDb } from "@/lib/db";

const seatless = (name: string, date = "2027-06-01T19:00:00.000Z") =>
  createEvent({ name, date, venueId: null, linkMode: "private", generalOpen: false } as never);

async function setStatus(guestId: string, status: string) {
  await (await getDb()).prepare(`UPDATE guests SET status = ? WHERE id = ?`).run(status, guestId);
}
async function guestRow(guestId: string) {
  return (await getDb()).prepare(
    `SELECT status, checked_in_at, waitlist_at FROM guests WHERE id = ?`,
  ).get(guestId) as unknown as { status: string; checked_in_at: string | null; waitlist_at: string | null };
}

describe("B1 host walk-in decision: client validates the shape the route returns", () => {
  it("route result is flat (outcome/guestId, no g) and dashboard accepts that shape", async () => {
    const event = await seatless("B1 Night");
    const w = await recordWalkIn(event.id, {
      name: "Pending Pam", partySize: 1, operationId: "op-b1-1",
      scannedAt: "2027-06-01T19:05:00.000Z",
    });
    const admitted = await admitWalkIn(event.id, w.guestId);
    expect(admitted).toMatchObject({ outcome: "admitted", guestId: w.guestId });
    expect(admitted).not.toHaveProperty("g");
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/dashboard/useDashboard.ts"), "utf8",
    );
    const fn = src.slice(src.indexOf("async function walkinAction"));
    const body = fn.slice(0, fn.indexOf("\n  }\n"));
    expect(body).not.toMatch(/\bd\.g(?![a-zA-Z])/);
    expect(body).toContain("d.outcome");
    expect(body).toContain("d.guestId");
  });
});

describe("B2 manual check-in refuses a DECLINED guest", () => {
  it("seatless event: manual and QR all 409-shape, no entry recorded", async () => {
    const event = await seatless("B2 Seatless");
    const [guest] = await saveGuests(event.id, [{ name: "Declined Dana", partySize: 2 }]);
    await setStatus(guest.id, "DECLINED");
    for (const [i, method] of ["manual-name", "manual-host-confirmed", "qr"].entries()) {
      const r = await checkIn({
        operationId: `op-b2-${i}`, guestId: guest.id, method: method as never,
        scannedAt: "2027-06-01T19:10:00.000Z", eventId: event.id,
      });
      expect(r).toMatchObject({ ok: false, error: "NOT_CONFIRMED" });
    }
    expect(await guestRow(guest.id)).toMatchObject({ status: "DECLINED", checked_in_at: null });
    const n = await (await getDb()).prepare(
      `SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`,
    ).get(guest.id) as { n: number };
    expect(Number(n.n)).toBe(0);
  });

  it("an INVITED seatless guest is still let in by name (persona-true, unchanged)", async () => {
    const event = await seatless("B2 Invited");
    const [guest] = await saveGuests(event.id, [{ name: "Invited Ivy", partySize: 1 }]);
    const r = await checkIn({
      operationId: "op-b2-invited", guestId: guest.id, method: "manual-name",
      scannedAt: "2027-06-01T19:10:00.000Z", eventId: event.id,
    });
    expect(r).toMatchObject({ ok: true, alreadyEntered: false });
  });
});

describe("B3 waitlist eligibility", () => {
  it("DECLINED and ARRIVED guests cannot join; nothing is stamped", async () => {
    const event = await seatless("B3 Night");
    const [declined, arrived] = await saveGuests(event.id, [
      { name: "Declined Dee", partySize: 1 }, { name: "Arrived Ari", partySize: 1 },
    ]);
    await setStatus(declined.id, "DECLINED");
    await setStatus(arrived.id, "ARRIVED");
    await expect(joinWaitlist(declined.id)).rejects.toThrow(/waitlist/i);
    await expect(joinWaitlist(arrived.id)).rejects.toThrow(/waitlist/i);
    expect((await guestRow(declined.id)).waitlist_at).toBeNull();
    expect((await guestRow(arrived.id)).waitlist_at).toBeNull();
  });

  it("an already-seated guest cannot join; an unseated invited guest still can, idempotently", async () => {
    const event = await seatless("B3 Seated");
    const [seated, waiting] = await saveGuests(event.id, [
      { name: "Seated Sue", partySize: 1 }, { name: "Waiting Wes", partySize: 1 },
    ]);
    const db = await getDb();
    await db.prepare(
      `INSERT INTO tables (id, event_id, label, kind, x, y) VALUES (?, ?, '1', 'round', 10, 10)`,
    ).run("tbl-b3", event.id);
    await db.prepare(
      `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, '1-1', 'BOOKED')`,
    ).run("seat-b3", "tbl-b3", event.id);
    await db.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, created_at) VALUES (?, ?, ?, ?)`,
    ).run("bk-b3", seated.id, "seat-b3", "2027-06-01T18:00:00.000Z");
    await expect(joinWaitlist(seated.id)).rejects.toThrow(/waitlist/i);
    expect((await guestRow(seated.id)).waitlist_at).toBeNull();
    const first = await joinWaitlist(waiting.id);
    expect((await joinWaitlist(waiting.id)).waitlistAt).toBe(first.waitlistAt);
  });

  it("the waitlist route refuses after the event has finished", async () => {
    const event = await seatless("B3 Finished", "2020-06-01T19:00:00.000Z");
    const [guest] = await saveGuests(event.id, [{ name: "Late Lou", partySize: 1 }]);
    const res = await postWaitlist(
      new NextRequest(`http://localhost/api/invite/${guest.token}/waitlist`, {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.77", "x-forwarded-for": "198.51.100.77" },
      }),
      { params: Promise.resolve({ token: guest.token! }) },
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("REPLIES_CLOSED"); // existing gate, characterised
    expect((await guestRow(guest.id)).waitlist_at).toBeNull();
  });
});
