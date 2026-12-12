/**
 * Scratch-event cleanup on the Postgres path (v2.4.2) — pg-mem
 * through the same sync bridge production uses.
 *
 * The SQLite suite (tests/demo-explore.test.ts) already proves the
 * cutoff, but the v2.2.1 lesson applies: a query that passes on
 * SQLite can behave differently on live Neon, and the cleanup runs on
 * every serverless cold start. This proves the tight "V24 Live Proof"
 * cutoff keeps a fresh event and deletes an old one on the Postgres
 * dialect too.
 */
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { __setDbForTests, closeDb, getDb } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import {
  createEvent,
  getEvent,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import { cleanupLiveVerificationEvents } from "@/features/events";

const require = createRequire(import.meta.url);

beforeAll(async () => {
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

describe("cleanupLiveVerificationEvents on the Postgres path", () => {
  it("keeps a V24 Live Proof event created after the 14:20 cutoff", async () => {
    const fresh = await createEvent({
      name: "V24 Live Proof",
      date: "2027-06-15T19:00",
      venueId: "grand-hall",
    });
    // What created_at did createEvent store?
    const db = await getDb();
    const row = await db.prepare(`SELECT created_at FROM events WHERE id = ?`).get(fresh.id) as { created_at: string };
    const removed = await cleanupLiveVerificationEvents();
    expect(await getEvent(fresh.id)).toBeTruthy();
  });

  it("deletes a V24 Live Proof event created before the 14:20 cutoff", async () => {
    const old = await createEvent({
      name: "V24 Live Proof",
      date: "2027-06-15T19:00",
      venueId: "grand-hall",
    });
    const db = await getDb();
    await db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T14:17:48.359Z", old.id);
    const removed = await cleanupLiveVerificationEvents();
    expect(await getEvent(old.id)).toBeUndefined();
  });

  it("deletes a BOOKED v2.5 orphan on the Postgres path (delete order)", async () => {
    // v2.5 finisher: the live "V25 Live Proof" orphans carry 4–5
    // guests each, and the delete must survive bookings + check-ins
    // on Postgres — the v2.2.1 FK lesson (bookings.seat_id has no
    // cascade; SQLite never enforces FKs, so a local-only test
    // would pass while live Neon failed).
    const old = await createEvent({
      name: "V25 Live Proof",
      date: "2027-06-25T19:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(old.id, [{ name: "Orphan Guest", partySize: 2 }]);
    const free = (await listSeats(old.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, free[0].id);
    await holdSeat(guest.id, free[1].id);
    await confirmBooking(guest.id, "Meat", null);
    const db = await getDb();
    await db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T18:07:18.944Z", old.id);
    const removed = await cleanupLiveVerificationEvents();
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await getEvent(old.id)).toBeUndefined();
  });

  it("deletes a 'V25 UI Create' orphan and keeps a fresh one", async () => {
    const old = await createEvent({
      name: "V25 UI Create",
      date: "2027-07-10T19:00",
      venueId: "grand-hall",
    });
    const db = await getDb();
    await db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T18:08:00.902Z", old.id);
    const fresh = await createEvent({
      name: "V25 UI Create",
      date: "2027-07-10T19:00",
      venueId: "grand-hall",
    });
    await db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T18:20:00.000Z", fresh.id);
    const removed = await cleanupLiveVerificationEvents();
    expect(removed).toBe(1);
    expect(await getEvent(old.id)).toBeUndefined();
    expect(await getEvent(fresh.id)).toBeTruthy();
  });
});
