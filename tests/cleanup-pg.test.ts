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
import { __setDbForTests, closeDb, createPgAdapter, getDb } from "@/lib/db";
import { createSyncPgClient } from "@/lib/pg-bridge";
import { createEvent, getEvent, listSeats } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import { confirmBooking, holdSeat } from "@/lib/booking";
import { cleanupLiveVerificationEvents } from "@/lib/demo";

const require = createRequire(import.meta.url);

beforeAll(() => {
  const bridge = createSyncPgClient({
    mode: "pgmem",
    pgMemModulePath: require.resolve("pg-mem"),
  });
  __setDbForTests(createPgAdapter(bridge));
});

afterAll(() => {
  closeDb();
});

describe("cleanupLiveVerificationEvents on the Postgres path", () => {
  it("keeps a V24 Live Proof event created after the 14:20 cutoff", () => {
    const fresh = createEvent({
      name: "V24 Live Proof",
      date: "2027-06-15T19:00",
      venueId: "grand-hall",
    });
    // What created_at did createEvent store?
    const db = getDb();
    const row = db.prepare(`SELECT created_at FROM events WHERE id = ?`).get(fresh.id) as { created_at: string };
    const removed = cleanupLiveVerificationEvents();
    expect(getEvent(fresh.id)).toBeTruthy();
  });

  it("deletes a V24 Live Proof event created before the 14:20 cutoff", () => {
    const old = createEvent({
      name: "V24 Live Proof",
      date: "2027-06-15T19:00",
      venueId: "grand-hall",
    });
    const db = getDb();
    db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T14:17:48.359Z", old.id);
    const removed = cleanupLiveVerificationEvents();
    expect(getEvent(old.id)).toBeUndefined();
  });

  it("deletes a BOOKED v2.5 orphan on the Postgres path (delete order)", () => {
    // v2.5 finisher: the live "V25 Live Proof" orphans carry 4–5
    // guests each, and the delete must survive bookings + check-ins
    // on Postgres — the v2.2.1 FK lesson (bookings.seat_id has no
    // cascade; SQLite never enforces FKs, so a local-only test
    // would pass while live Neon failed).
    const old = createEvent({
      name: "V25 Live Proof",
      date: "2027-06-25T19:00",
      venueId: "grand-hall",
    });
    const [guest] = saveGuests(old.id, [{ name: "Orphan Guest", partySize: 2 }]);
    const free = listSeats(old.id).filter((s) => s.status === "FREE");
    holdSeat(guest.id, free[0].id);
    holdSeat(guest.id, free[1].id);
    confirmBooking(guest.id, "Meat", null);
    const db = getDb();
    db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T18:07:18.944Z", old.id);
    const removed = cleanupLiveVerificationEvents();
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(getEvent(old.id)).toBeUndefined();
  });

  it("deletes a 'V25 UI Create' orphan and keeps a fresh one", () => {
    const old = createEvent({
      name: "V25 UI Create",
      date: "2027-07-10T19:00",
      venueId: "grand-hall",
    });
    const db = getDb();
    db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T18:08:00.902Z", old.id);
    const fresh = createEvent({
      name: "V25 UI Create",
      date: "2027-07-10T19:00",
      venueId: "grand-hall",
    });
    db.prepare(`UPDATE events SET created_at = ? WHERE id = ?`).run("2026-12-02T18:20:00.000Z", fresh.id);
    const removed = cleanupLiveVerificationEvents();
    expect(removed).toBe(1);
    expect(getEvent(old.id)).toBeUndefined();
    expect(getEvent(fresh.id)).toBeTruthy();
  });
});
