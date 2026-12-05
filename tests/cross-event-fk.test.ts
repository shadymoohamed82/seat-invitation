/**
 * Wave 5, P1-9 — cross-event FK constraints (migration 010).
 *
 * Direct writes to the DATABASE (not through the service layer) that
 * mix two events must be rejected by the database itself. Every test
 * is labelled with its store: SQLite (local file) or Postgres via
 * pg-mem (the emulated Postgres path). The REAL-Postgres versions of
 * the same checks live in tests/realpg-wave5.test.ts.
 *
 * What 010 enforces (and what it deliberately does NOT — see the
 * migration header): seat->table same-event, bookings guest/seat
 * same-event, keep_apart / seating_rules / guest_link_resends /
 * seat_hold_requests same-event. seats.booked_by_guest_id and
 * held_by_guest_id are NOT constrained by 010: an IMMEDIATE FK
 * would break deleteEvent / resetDemoEvent (guests are deleted
 * before seats are released there) and pg-mem cannot parse the
 * DEFERRABLE timing that would fix it — the gap is pinned by a
 * test below so it is visible, not hidden.
 */
import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  __setDbForTests,
  closeDb,
  getDb,
  openDb,
  row,
  rows,
  type DbAdapter,
} from "@/lib/db";
import { newId } from "@/lib/tokens";
import { useTempDb, makeEvent } from "./setup";
import { createPgMemAdapter } from "./pgmem";
import { applyMigrations, migrateDatabase, MIGRATIONS_DIR } from "@/lib/migrations";
import { ensureVenues } from "@/lib/venues";
import { createEvent, deleteEvent, listSeats } from "@/lib/events";
import { saveGuests, removeGuest } from "@/lib/guests";
import { holdSeat, confirmBooking } from "@/lib/booking";
import { resetDemoEvent, ensureDemoSeeded, DEMO_EVENT_ID } from "@/lib/demo";

const mainFile = await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-fk-${name}-`));
  return path.join(dir, "test.db");
}

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-fk-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

/** Two events with one guest each; returns ids + first seat/table of each. */
async function twoEvents(db: DbAdapter) {
  const a = await makeEvent(`FK A ${Date.now()}`);
  const b = await makeEvent(`FK B ${Date.now()}`);
  const [guestA] = await saveGuests(a.id, [{ name: "Guest A", partySize: 1 }]);
  const [guestB] = await saveGuests(b.id, [{ name: "Guest B", partySize: 1 }]);
  const seatA = (await listSeats(a.id))[0]!;
  const seatB = (await listSeats(b.id))[0]!;
  const tableA = row<{ id: string }>(
    await db.prepare(`SELECT id FROM tables WHERE event_id = ? LIMIT 1`).get(a.id),
  )!;
  const tableB = row<{ id: string }>(
    await db.prepare(`SELECT id FROM tables WHERE event_id = ? LIMIT 1`).get(b.id),
  )!;
  return { a, b, guestA, guestB, seatA, seatB, tableA, tableB };
}

const FK_RE = /foreign key/i;

/** Run a write and expect the database (not the app) to refuse it. */
async function expectCrossEventRejected(db: DbAdapter, sql: string, params: unknown[]): Promise<void> {
  await expect(db.prepare(sql).run(...params)).rejects.toThrow(FK_RE);
}

describe("P1-9 cross-event FKs (SQLite)", () => {
  it("a seat cannot point at a table of another event", async () => {
    const db = await getDb();
    const { a, b, tableB } = await twoEvents(db);
    await expectCrossEventRejected(
      db,
      `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
      [newId(), tableB.id, a.id, "99"],
    );
    // Same-event seat insert still works.
    await db
      .prepare(`INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`)
      .run(newId(), tableB.id, b.id, "99");
  });

  it("a booking cannot pair a guest with a seat of another event", async () => {
    const db = await getDb();
    const { a, b, guestA, guestB, seatA, seatB } = await twoEvents(db);
    // Guest A + seat B, event_id = A (the guest's event): the seat FK fails.
    await expectCrossEventRejected(
      db,
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [newId(), guestA.id, seatB.id, "Meat", new Date().toISOString(), a.id],
    );
    // Guest A + seat B, event_id = B (the seat's event): the guest FK fails.
    await expectCrossEventRejected(
      db,
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [newId(), guestA.id, seatB.id, "Meat", new Date().toISOString(), b.id],
    );
    // Same-event booking with event_id set works.
    await db
      .prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(newId(), guestA.id, seatA.id, "Meat", new Date().toISOString(), a.id);
    // A booking with event_id NULL is UNCHECKED (documented 010 gap:
    // booking.ts / events.ts do not set event_id yet). This pins the
    // semantics — a later migration makes the column NOT NULL.
    await db
      .prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(newId(), guestB.id, seatB.id, "Meat", new Date().toISOString(), null);
  });

  it("keep_apart cannot pair guests of two events", async () => {
    const db = await getDb();
    const { a, guestA, guestB } = await twoEvents(db);
    await expectCrossEventRejected(
      db,
      `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
      [newId(), a.id, guestA.id, guestB.id],
    );
    await db
      .prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`)
      .run(newId(), a.id, guestA.id, guestA.id);
  });

  it("seating_rules cannot name a guest of another event", async () => {
    const db = await getDb();
    const { a, guestA, guestB } = await twoEvents(db);
    await expectCrossEventRejected(
      db,
      `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId(), a.id, "must_apart", guestA.id, guestB.id, null, new Date().toISOString()],
    );
    // guest_b_id NULL (vip_near_stage) still works.
    await db
      .prepare(`INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(newId(), a.id, "vip_near_stage", guestA.id, null, null, new Date().toISOString());
  });

  it("guest_link_resends cannot name a guest of another event", async () => {
    const db = await getDb();
    const { a, guestA, guestB } = await twoEvents(db);
    await expectCrossEventRejected(
      db,
      `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`,
      [newId(), a.id, guestB.id, "entry-code", new Date().toISOString()],
    );
    await db
      .prepare(`INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`)
      .run(newId(), a.id, guestA.id, "entry-code", new Date().toISOString());
  });

  it("seat_hold_requests cannot name a foreign guest or seat", async () => {
    const db = await getDb();
    const { a, guestA, guestB, seatA, seatB } = await twoEvents(db);
    await expectCrossEventRejected(
      db,
      `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`,
      [newId(), a.id, guestB.id, seatA.id, new Date().toISOString()],
    );
    await expectCrossEventRejected(
      db,
      `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`,
      [newId(), a.id, guestA.id, seatB.id, new Date().toISOString()],
    );
    await db
      .prepare(`INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`)
      .run(newId(), a.id, guestA.id, seatA.id, new Date().toISOString());
  });

  it("the composite FKs and unique indexes exist in the schema (SQLite)", async () => {
    const db = await getDb();
    const fkOf = async (table: string) =>
      rows<{ table: string; from: string; to: string }>(
        await db.prepare(`PRAGMA foreign_key_list(${table})`).all(),
      );
    const seatsFk = await fkOf("seats");
    expect(seatsFk.some((f) => f.table === "tables" && f.from === "table_id")).toBe(true);
    const bookingsFk = await fkOf("bookings");
    expect(bookingsFk.some((f) => f.table === "guests" && f.from === "guest_id")).toBe(true);
    expect(bookingsFk.some((f) => f.table === "seats" && f.from === "seat_id")).toBe(true);
    expect((await fkOf("keep_apart")).some((f) => f.table === "guests")).toBe(true);
    expect((await fkOf("seating_rules")).some((f) => f.table === "guests")).toBe(true);
    expect((await fkOf("guest_link_resends")).some((f) => f.table === "guests")).toBe(true);
    expect((await fkOf("seat_hold_requests")).some((f) => f.table === "guests")).toBe(true);
    expect((await fkOf("seat_hold_requests")).some((f) => f.table === "seats")).toBe(true);
    const indexes = rows<{ name: string }>(
      await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`).all(),
    ).map((r) => r.name);
    expect(indexes).toContain("uq_guests_id_event");
    expect(indexes).toContain("uq_tables_id_event");
  });

  it("KNOWN GAP (pinned, not hidden): booked_by / held_by are still unchecked", async () => {
    // 010 deliberately adds NO FK on seats.booked_by_guest_id /
    // held_by_guest_id (see the migration header): an IMMEDIATE FK
    // would break deleteEvent / resetDemoEvent, and pg-mem cannot
    // parse DEFERRABLE. A cross-event booked_by therefore still
    // SUCCEEDS at the database level today. If a later migration
    // adds those FKs, THIS TEST MUST BE FLIPPED to expect rejection.
    const db = await getDb();
    const { seatA, guestB } = await twoEvents(db);
    await db
      .prepare(`UPDATE seats SET booked_by_guest_id = ?, status = 'BOOKED' WHERE id = ?`)
      .run(guestB.id, seatA.id);
    const seat = row<{ booked_by_guest_id: string }>(
      await db.prepare(`SELECT booked_by_guest_id FROM seats WHERE id = ?`).get(seatA.id),
    );
    expect(seat?.booked_by_guest_id).toBe(guestB.id);
  });

  it("delete flows still work under the new FKs (SQLite)", async () => {
    const db = await getDb();
    // deleteEvent: booked guest + check-in + keep-apart + resend +
    // hold request, all in one event — the delete must succeed.
    const event = await makeEvent(`FK Delete ${Date.now()}`);
    const [guest, other] = await saveGuests(event.id, [
      { name: "Booked", partySize: 1 },
      { name: "Other", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    await db
      .prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`)
      .run(newId(), event.id, guest.id, other.id);
    await db
      .prepare(`INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`)
      .run(newId(), event.id, guest.id, "entry-code", new Date().toISOString());
    const seat2 = (await listSeats(event.id))[1]!;
    await db
      .prepare(`INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`)
      .run(newId(), event.id, other.id, seat2.id, new Date().toISOString());
    expect(await deleteEvent(event.id)).toBe(true);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM keep_apart WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    // removeGuest with rules + resend + request: the guest goes and
    // the rows naming them cascade away with them.
    const event2 = await makeEvent(`FK Remove ${Date.now()}`);
    const [g1, g2] = await saveGuests(event2.id, [
      { name: "Leaving", partySize: 1 },
      { name: "Staying", partySize: 1 },
    ]);
    await db
      .prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`)
      .run(newId(), event2.id, g1.id, g2.id);
    await db
      .prepare(`INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`)
      .run(newId(), event2.id, g1.id, "entry-code", new Date().toISOString());
    await removeGuest(g1.id);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM keep_apart WHERE event_id = ?`).get(event2.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM guest_link_resends WHERE event_id = ?`).get(event2.id),
      )?.n,
    ).toBe(0);
    // resetDemoEvent still releases seats instead of deleting them.
    await ensureDemoSeeded();
    const [demoGuest] = await saveGuests(DEMO_EVENT_ID, [{ name: "Demo Booked", partySize: 1 }]);
    const demoSeat = (await listSeats(DEMO_EVENT_ID))[0]!;
    await holdSeat(demoGuest.id, demoSeat.id);
    await confirmBooking(demoGuest.id, "Meat", null);
    expect(await resetDemoEvent()).toBe(true);
    expect((await listSeats(DEMO_EVENT_ID)).length).toBe(120);
    expect((await listSeats(DEMO_EVENT_ID)).every((s) => s.status === "FREE")).toBe(true);
  });
});

describe("P1-9 cross-event FKs (Postgres / pg-mem)", () => {
  it("rejects cross-event seat / booking / keep_apart writes", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    const a = await createEvent({ name: "PG FK A", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const b = await createEvent({ name: "PG FK B", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guestA] = await saveGuests(a.id, [{ name: "Guest A", partySize: 1 }]);
    const [guestB] = await saveGuests(b.id, [{ name: "Guest B", partySize: 1 }]);
    const seatA = (await listSeats(a.id))[0]!;
    const seatB = (await listSeats(b.id))[0]!;
    const tableB = row<{ id: string }>(
      await db.prepare(`SELECT id FROM tables WHERE event_id = ? LIMIT 1`).get(b.id),
    )!;
    await expectCrossEventRejected(
      db,
      `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
      [newId(), tableB.id, a.id, "99"],
    );
    await expectCrossEventRejected(
      db,
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [newId(), guestA.id, seatB.id, "Meat", new Date().toISOString(), a.id],
    );
    await expectCrossEventRejected(
      db,
      `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
      [newId(), a.id, guestA.id, guestB.id],
    );
    // Same-event writes still work on the pg path.
    await db
      .prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(newId(), guestA.id, seatA.id, "Meat", new Date().toISOString(), a.id);
    // pg-mem's information_schema does not report FK constraints at
    // all (empty, not an error), so constraint EXISTENCE is proved
    // behaviourally instead: the remaining relations reject
    // cross-event writes too.
    await expectCrossEventRejected(
      db,
      `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId(), a.id, "must_apart", guestA.id, guestB.id, null, new Date().toISOString()],
    );
    await expectCrossEventRejected(
      db,
      `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`,
      [newId(), a.id, guestB.id, "entry-code", new Date().toISOString()],
    );
    await expectCrossEventRejected(
      db,
      `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`,
      [newId(), a.id, guestB.id, seatA.id, new Date().toISOString()],
    );
  });

  it("deleteEvent works on the pg path under the new FKs", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const event = await makeEvent(`PG FK Delete ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Booked", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    expect(await deleteEvent(event.id)).toBe(true);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
  });
});

describe("P1-9 migration 010 upgrade (SQLite)", () => {
  it("upgrades a 000–009 database: data intact, bookings backfilled, constraints enforced after", async () => {
    // 1. Build a pre-010 database (000–009 only) with real data.
    const pre010 = tempMigrationsDir([
      "000-baseline.sql",
      "001-host-accounts.sql",
      "002-rate-limit-counters.sql",
      "003-scratch-cleanup.sql",
      "004-rate-limit-window-bigint.sql",
      "005-orphan-v211-live-proof.sql",
      "007-guest-vip-flag.sql",
      "008-orphan-w4d-deputy-reprobe.sql",
      "009-orphan-w3-live-proof.sql",
    ]);
    const file = tempFile("010-upgrade");
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: pre010 });
    expect(first.applied).toEqual(
      expect.arrayContaining(["000", "001", "002", "003", "004", "005", "007", "008", "009"]),
    );
    expect(first.applied).not.toContain("010");
    await ensureVenues();
    const event = await createEvent({ name: "Pre-010 Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const bookingBefore = row<{ id: string; guest_id: string; seat_id: string }>(
      await (await getDb()).prepare(`SELECT id, guest_id, seat_id FROM bookings WHERE guest_id = ?`).get(guest.id),
    );
    expect(bookingBefore).toBeTruthy();
    await closeDb();

    // 2. Migrate with the real directory: 010 is pending, and so are
    // the two later additive migrations — 013 adds events.door_mode
    // (+ checkin_events.method) and 014 adds
    // events.deadline_disposition. They ride along because the runner
    // applies every pending migration; neither touches bookings, seats
    // or the 010 constraints, so the upgrade under test is unchanged.
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toEqual(["010", "013", "014"]);

    // 3. Data intact, and the old booking was backfilled.
    const db = await getDb();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM bookings WHERE id = ?`).get(bookingBefore!.id),
      )?.event_id,
    ).toBe(event.id);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE event_id IS NULL`).get(),
      )?.n,
    ).toBe(0);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("BOOKED");

    // 4. The constraints bite on the upgraded database. (Use a FREE
    // seat of the first event: the booked seat already has a booking,
    // and its UNIQUE(seat_id) would fire before the FK check.)
    const other = await createEvent({ name: "Pre-010 Other", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guestB] = await saveGuests(other.id, [{ name: "Omar", partySize: 1 }]);
    const freeSeat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await expectCrossEventRejected(
      db,
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [newId(), guestB.id, freeSeat.id, "Meat", new Date().toISOString(), other.id],
    );
  });
});

// NOTE on the pg-mem upgrade path: a 000–009 pg-mem database cannot
// be built through the test seam — __setDbForTests migrates eagerly
// with the full directory, and applyMigrations against a raw adapter
// routes its transactions through openDb, not the passed adapter —
// so the pg-mem upgrade is NOT tested here. It is covered instead by
// the SQLite upgrade above (same runner, same shared SQL file) and
// by the REAL-Postgres upgrade test in tests/realpg-wave5.test.ts
// (which drives the runner through DATABASE_URL + openDb, the
// pattern migrations.test.ts uses for SQLite). What pg-mem DOES
// prove is in this file: 010 applies on the pg dialect, the FKs
// enforce there, and deleteEvent works under them.
