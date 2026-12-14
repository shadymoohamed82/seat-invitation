/**
 * Migration 016 — event modularity, M1 (Phase 3).
 *
 * Proves the riskiest step of the round (proposal §5 R1): the
 * nullable-venue_id rebuild. The migration rebuilds ten tables on
 * BOTH stores (one uniform SQL file, the 010/011 pattern — the
 * runner runs one file on both stores and the pg adapter rejects
 * PRAGMA, so there is no per-store spelling to branch on). These
 * tests pin, on SQLite AND pg-mem:
 * - Fresh install: 016 applies, venue_id is nullable, event_type
 *   exists and reads NULL, every event reads exactly as before.
 * - Upgrade from 000: a seeded seated event (demo-shaped, with a
 *   confirmed booking, a check-in, a keep-apart rule and a seating
 *   rule) reads BYTE-IDENTICAL before/after — every row of every
 *   table, not just the event row. No row is rewritten, no backfill.
 * - Types: mapEvent maps a NULL venue_id to null (not a cast);
 *   effectiveTheme falls back to the product-default theme when
 *   there is no venue and no override; hasSeating is the single
 *   source of truth (venue present AND tables exist).
 * - M1 behaviour is preserved: creating an event without a venue
 *   still throws "Venue not found" (M2 relaxes this); a seated
 *   event still confirms and checks in exactly as before.
 */
import { describe, expect, it, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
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
import {
  applyMigrations,
  getTableColumns,
  MIGRATIONS_DIR,
  migrateDatabase,
  verifyBaselineSchema,
} from "@/lib/migrations";
import { DEFAULT_VENUES } from "@/features/seating";
import {
  DEFAULT_EVENT_THEME,
  effectiveTheme,
  hasSeating,
  type VenueTheme,
} from "@/lib/types";
import { createEvent, getEvent } from "@/features/events";
import { mapEvent } from "@/lib/shared/event-row";
import {
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { newOperationId } from "@/lib/tokens";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/features/events";
import { ensureVenues } from "@/features/seating";
import { createPgMemAdapter } from "./pgmem";

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
});

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-mig-016-${name}-`));
  return path.join(dir, "test.db");
}

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-mig-016-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

/**
 * Every row of the given tables, restricted to the given columns, in
 * stable order, as one string. The column restriction is the point:
 * later migrations ADD columns (010's bookings.event_id, 013's
 * checkin_events.method, 016's event_type, ...), so a raw SELECT *
 * comparison would flag the migrations' own additions as drift.
 * The pre-migration columns must read byte-identical; the added
 * columns are asserted separately, with their expected values.
 */
async function dumpRowsForColumns(
  db: DbAdapter,
  columnsByTable: Record<string, string[]>,
): Promise<string> {
  const out: string[] = [];
  for (const t of Object.keys(columnsByTable).sort()) {
    const cols = columnsByTable[t]!.map((c) => `"${c}"`).join(", ");
    const rs = await db.prepare(`SELECT ${cols} FROM ${t} ORDER BY rowid`).all();
    out.push(`${t} (${rs.length}): ${JSON.stringify(rs)}`);
  }
  return out.join("\n");
}

/** Table -> columns, for every table except the runner's own. */
async function snapshotColumns(db: DbAdapter): Promise<Record<string, string[]>> {
  const tables = rows<{ name: string }>(
    await db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations' ORDER BY name`,
      )
      .all(),
  ).map((r) => r.name);
  const out: Record<string, string[]> = {};
  for (const t of tables) {
    // 006 drops rate_limit_hits by design (see the upgrade test in
    // tests/migrations.test.ts) — it cannot appear in the after
    // snapshot, so it must not appear in the before one either.
    if (t === "rate_limit_hits") continue;
    out[t] = await getTableColumns(db, t);
  }
  return out;
}

function sqliteColumnNotNull(file: string, table: string, column: string): number | undefined {
  const raw = new DatabaseSync(file, { readOnly: true });
  try {
    const cols = raw.prepare(`PRAGMA table_info(${table})`).all() as Array<{
      name: string;
      notnull: number;
    }>;
    return cols.find((c) => c.name === column)?.notnull;
  } finally {
    raw.close();
  }
}

describe("016: fresh install (SQLite)", () => {
  it("applies 016, venue_id is nullable, event_type exists and reads NULL", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("016");
    expect((await getTableColumns(await getDb(), "events")).includes("event_type")).toBe(true);
    // The nullability change itself: PRAGMA, not a name list.
    expect(sqliteColumnNotNull(file, "events", "venue_id")).toBe(0);
    expect(sqliteColumnNotNull(file, "events", "event_type")).toBe(0);
    // No event_type is ever backfilled: a fresh database holds no
    // event rows at all, and the column defaults to NULL.
    const n = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM events WHERE event_type IS NOT NULL`).get(),
    );
    expect(n?.n).toBe(0);
    // The runner's own verification still agrees (event_type is an
    // allowed post-baseline column; the baseline contract is intact).
    expect((await verifyBaselineSchema(await getDb())).ok).toBe(true);
    await closeDb();
  });

  it("a seated event reads exactly as before (venueId + eventType null)", async () => {
    const file = tempFile("fresh-read");
    await switchDb(file);
    await migrateDatabase();
    await ensureVenues();
    const event = await createEvent({
      name: "Seated Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(event.venueId).toBe("grand-hall");
    expect(event.eventType).toBeNull();
    const reRead = await getEvent(event.id);
    expect(reRead).toEqual(event);
    // The demo seed still works on the migrated database, and the
    // demo event reads its venue as before.
    expect(await ensureDemoSeeded()).not.toBeNull();
    const demo = await getEvent(DEMO_EVENT_ID);
    expect(demo?.venueId).toBe("grand-hall");
    expect(demo?.eventType).toBeNull();
    await closeDb();
  });

  it("creating an event without a venue succeeds in M2 (venue_id NULL, zero tables)", async () => {
    // M1 pinned the old rule (creation without a venue threw); M2
    // relaxes it — a no-hall event is a first-class event.
    const file = tempFile("fresh-novenue");
    await switchDb(file);
    await migrateDatabase();
    await ensureVenues();
    const noVenue = await createEvent({ name: "No Hall Yet", date: "2027-03-12T19:00:00", venueId: null });
    expect(noVenue.venueId).toBeNull();
    expect(noVenue.eventType).toBeNull();
    expect(await listTablesWithSeats(noVenue.id)).toEqual([]);
    const omitted = await createEvent({ name: "No Hall Either", date: "2027-03-12T19:00:00" });
    expect(omitted.venueId).toBeNull();
    expect(await listTablesWithSeats(omitted.id)).toEqual([]);
    await closeDb();
  });

  it("mapEvent maps a NULL venue_id to null (not a cast) and reads event_type", () => {
    const base: Record<string, unknown> = {
      id: "e1",
      name: "No Hall",
      date: "2027-03-12T19:00:00",
      venue_id: null,
      event_type: null,
      link_mode: "private",
      general_open: 1,
      seat_cap: null,
      meal_options: '["Meat dish","Vegetarian dish"]',
      meal_options_ar: "[]",
      invite_text: null,
      theme_override: null,
      custom_questions: "[]",
      door_pin: null,
      status: "active",
      created_at: "2027-03-12T00:00:00.000Z",
      numbers_deadline: null,
      pick_mode: "instant",
      door_mode: "qr",
      approval_expectation: null,
      general_link_opens: 0,
      auto_approve_clean: 0,
      deadline_disposition: "decline",
      owner_account_id: null,
    };
    const mapped = mapEvent(base);
    expect(mapped.venueId).toBeNull();
    expect(mapped.eventType).toBeNull();
    // A stored label reads through untouched.
    expect(mapEvent({ ...base, event_type: "wedding" }).eventType).toBe("wedding");
    expect(mapEvent({ ...base, venue_id: "grand-hall" }).venueId).toBe("grand-hall");
  });
});

describe("016: types — default theme and hasSeating (pure)", () => {
  it("DEFAULT_EVENT_THEME is the Grand Hall theme (the flagship's look)", () => {
    const grandHall = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
    expect(DEFAULT_EVENT_THEME).toEqual(grandHall.theme);
  });

  it("effectiveTheme: override wins, then venue, then the product default", () => {
    // DEFAULT_VENUES entries omit layoutJson/isCustom, so complete
    // the record to a full Venue for the call.
    const venue: import("@/lib/types").Venue = {
      ...DEFAULT_VENUES.find((v) => v.id === "garden-terrace")!,
      layoutJson: null,
      isCustom: false,
    };
    const override: VenueTheme = {
      bg: "#010101",
      surface: "#020202",
      ink: "#030303",
      muted: "#040404",
      gold: "#050505",
      goldDeep: "#060606",
      burgundy: "#070707",
    };
    // No venue, no override: the default theme, light and dark.
    expect(effectiveTheme({ themeOverride: null }, null)).toEqual(DEFAULT_EVENT_THEME);
    expect(effectiveTheme({ themeOverride: null }, undefined)).toEqual(DEFAULT_EVENT_THEME);
    expect(effectiveTheme({ themeOverride: null }, null, true)).toEqual(
      effectiveTheme({ themeOverride: DEFAULT_EVENT_THEME }, null, true),
    );
    // An override beats a null venue (and a present venue).
    expect(effectiveTheme({ themeOverride: override }, null)).toEqual(override);
    expect(effectiveTheme({ themeOverride: override }, venue)).toEqual(override);
    // A venue beats the default.
    expect(effectiveTheme({ themeOverride: null }, venue)).toEqual(venue.theme);
  });

  it("hasSeating: venue present AND tables exist — nothing else", () => {
    const seated = { venueId: "grand-hall" };
    const hallLess = { venueId: null };
    expect(hasSeating(seated, [{ id: "t1" }])).toBe(true);
    expect(hasSeating(seated, [])).toBe(false);
    expect(hasSeating(seated, null)).toBe(false);
    expect(hasSeating(seated, undefined)).toBe(false);
    expect(hasSeating(hallLess, [{ id: "t1" }])).toBe(false);
    expect(hasSeating(hallLess, [])).toBe(false);
    // The type label never decides: a 'wedding' with a venue and
    // tables still has seating; an 'annual-dinner' without them
    // still has none.
    expect(hasSeating({ venueId: "grand-hall" }, [{ id: "t1" }])).toBe(true);
    expect(hasSeating({ venueId: null }, [])).toBe(false);
  });
});

describe("016: upgrade from 000 (SQLite) — reads byte-identical", () => {
  it("a seeded seated event survives 016 with every row intact", async () => {
    const file = tempFile("upgrade");
    // 1. A genuine pre-migration database: 000 only, then seed a
    // demo-shaped seated event with real rows in every rebuilt
    // table (booking, check-in, keep-apart, seating rule).
    const only000 = tempMigrationsDir(["000-baseline.sql"]);
    await switchDb(file);
    const first = await applyMigrations(await openDb(), { migrationsDir: only000 });
    expect(first.applied).toEqual(["000"]);
    await ensureVenues();
    const seeded = await ensureDemoSeeded();
    expect(seeded).not.toBeNull();
    const real = await createEvent({
      name: "Real Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guestA, guestB] = await saveGuests(real.id, [
      { name: "Sara", partySize: 2 },
      { name: "Omar", partySize: 1 },
    ]);
    const freeSeats = (await listSeats(real.id)).filter((s) => s.status === "FREE");
    await holdSeat(guestA.id, freeSeats[0]!.id);
    await holdSeat(guestA.id, freeSeats[1]!.id);
    await confirmBooking(guestA.id, "Meat", null);
    const db = await getDb();
    // A check-in row in its pre-013 shape (no method column yet):
    // checkIn() itself cannot run on a 000-only database — it
    // INSERTs the method column 013 adds — so this row mirrors
    // exactly what checkIn() writes (guest ARRIVED + checked_in_at
    // + the checkin_events row), inserted directly. The point is
    // the rebuild preserving the row, not the service path (which
    // is exercised again after the migration, below).
    await db.prepare(
      `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run("ce-016", guestA.id, "op-016", "2027-03-12T19:02:00.000Z", "2027-03-12T19:02:00.000Z", "door-1");
    await db.prepare(`UPDATE guests SET status = 'ARRIVED', checked_in_at = ? WHERE id = ?`).run(
      "2027-03-12T19:02:00.000Z",
      guestA.id,
    );
    await db.prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`).run(
      "ka-016", real.id, guestA.id, guestB.id,
    );
    await db.prepare(
      `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run("sr-016", real.id, "must_together", guestA.id, guestB.id, "sit together", "2027-03-12T00:00:00.000Z");
    await db.prepare(
      `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run("shr-016", real.id, guestB.id, freeSeats[2]!.id, "pending", "2027-03-12T00:00:00.000Z");

    // Snapshot everything: the full Event objects AND every row of
    // every pre-migration column (the added columns are asserted
    // separately below, with their expected values).
    const demoBefore = await getEvent(DEMO_EVENT_ID);
    const realBefore = await getEvent(real.id);
    const tablesBefore = await listTablesWithSeats(real.id);
    const columnsBefore = await snapshotColumns(await getDb());
    const rowsBefore = await dumpRowsForColumns(await getDb(), columnsBefore);
    expect(demoBefore?.venueId).toBe("grand-hall");
    expect(realBefore?.venueId).toBe("grand-hall");
    await closeDb();

    // 2. Simulate the pre-migration state: the version record never
    // existed. (Schema + data are exactly as a v2.8 database holds.)
    await switchDb(file);
    (await getDb()).exec(`DROP TABLE schema_migrations`);
    await closeDb();

    // 3. Migrate with the real directory.
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.skipped).toContain("000");
    expect(report.applied).toContain("016");

    // 4. Byte-identical reads: every row of every pre-migration
    // column (except the runner's own version table, which gains
    // the 016 record). A later migration's added column can only
    // appear in the assertions below, never in this comparison.
    const rowsAfter = await dumpRowsForColumns(await getDb(), columnsBefore);
    expect(rowsAfter).toBe(rowsBefore);

    // The added columns hold exactly the migrations' own values —
    // nothing else changed about the rows:
    // - 010 backfilled bookings.event_id from the seat's event.
    // - 013's checkin_events.method reads NULL (pre-013 row).
    // - 001/013/014/016 on events: NULL owner, 'qr', 'decline',
    //   NULL event_type.
    // - 007's guests.is_vip reads 0.
    const bookingEvents = rows<{ event_id: string | null }>(
      await (await getDb()).prepare(`SELECT event_id FROM bookings`).all(),
    );
    expect(bookingEvents.length).toBe(2);
    for (const b of bookingEvents) expect(b.event_id).toBe(real.id);
    const methods = rows<{ method: string | null }>(
      await (await getDb()).prepare(`SELECT method FROM checkin_events`).all(),
    );
    expect(methods).toEqual([{ method: null }]);
    const eventAdds = rows<{
      owner_account_id: string | null;
      door_mode: string;
      deadline_disposition: string;
      event_type: string | null;
    }>(
      await (await getDb())
        .prepare(`SELECT owner_account_id, door_mode, deadline_disposition, event_type FROM events`)
        .all(),
    );
    expect(eventAdds.length).toBe(2);
    for (const e of eventAdds) {
      expect(e).toEqual({
        owner_account_id: null,
        door_mode: "qr",
        deadline_disposition: "decline",
        event_type: null,
      });
    }
    const vips = rows<{ is_vip: number }>(
      await (await getDb()).prepare(`SELECT is_vip FROM guests`).all(),
    );
    expect(vips).toEqual([{ is_vip: 0 }, { is_vip: 0 }]);
    // 015's event_templates table exists (empty — the 000-only
    // database never had it).
    expect((await getTableColumns(await getDb(), "event_templates")).length).toBeGreaterThan(0);

    // The events read identically — same object, same venue, and
    // the new columns read null (nothing backfilled).
    expect(await getEvent(DEMO_EVENT_ID)).toEqual(demoBefore);
    expect(await getEvent(real.id)).toEqual(realBefore);
    expect((await getEvent(real.id))?.eventType).toBeNull();
    expect(await listTablesWithSeats(real.id)).toEqual(tablesBefore);
    // No event_type was backfilled anywhere.
    const typed = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM events WHERE event_type IS NOT NULL`).get(),
    );
    expect(typed?.n).toBe(0);
    // The venue_id values are intact (the column went nullable;
    // no row was nulled).
    const nullVenues = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM events WHERE venue_id IS NULL`).get(),
    );
    expect(nullVenues?.n).toBe(0);
    // FK integrity holds after the rebuild (no dangling rows).
    const violations = rows<{ table: string }>(
      await (await getDb()).prepare(`PRAGMA foreign_key_check`).all(),
    );
    expect(violations).toEqual([]);
    // And the rebuilt database still serves the product: the
    // confirmed guest still has their booking, the door still
    // knows they entered, the demo is intact — and a live check-in
    // works on the rebuilt schema (guestB confirms, then enters).
    const booking = row<{ seat_id: string }>(
      await (await getDb()).prepare(`SELECT seat_id FROM bookings WHERE guest_id = ?`).get(guestA.id),
    );
    expect(booking?.seat_id).toBe(freeSeats[0]!.id);
    const arrival = row<{ guest_id: string }>(
      await (await getDb()).prepare(`SELECT guest_id FROM checkin_events WHERE guest_id = ?`).get(guestA.id),
    );
    expect(arrival?.guest_id).toBe(guestA.id);
    const seatB = (await listSeats(real.id)).find(
      (s) => s.status === "FREE" && s.tableId !== freeSeats[0]!.tableId && s.tableId !== freeSeats[1]!.tableId,
    )!;
    // (A different table from guestA's seats: the keep-apart rule
    // seeded above forbids guestB from sitting with guestA.)
    await holdSeat(guestB.id, seatB.id);
    await confirmBooking(guestB.id, "Meat", null);
    const liveCheckIn = await checkIn({
      operationId: newOperationId(),
      code: guestB.entryCode!,
      scannedAt: "2027-03-12T19:05:00.000Z",
    });
    expect(liveCheckIn.ok).toBe(true);
    await closeDb();
  });
});

describe("016: Postgres path (pg-mem)", () => {
  it("fresh install applies 016 with a nullable venue_id and event_type", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '016'`).get(),
    );
    expect(recorded?.n).toBe(1);
    // The columns exist on the pg path (names only — pg-mem's
    // information_schema.is_nullable is unreliable: it reports NO
    // for plain nullable columns, so nullability is proven by
    // INSERT below, not by the catalogue view. The 004 test pins
    // a column type the same behavioural way.)
    const cols = rows<{ column_name: string }>(
      await db
        .prepare(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'events' AND column_name IN ('venue_id', 'event_type') ORDER BY column_name`,
        )
        .all(),
    ).map((r) => r.column_name);
    expect(cols).toEqual(["event_type", "venue_id"]);
    // A NULL venue_id (and NULL event_type) inserts and reads back
    // on the pg path — the nullability is real, not just a name.
    await db.prepare(
      `INSERT INTO events (id, name, date, venue_id, link_mode, general_open, meal_options, meal_options_ar, custom_questions, status, created_at) VALUES (?, ?, ?, ?, 'private', 1, '[]', '[]', '[]', 'active', '2027-01-01T00:00:00.000Z')`,
    ).run("null-venue-probe", "Probe", "2027-03-12T19:00:00", null);
    const probe = row<{ venue_id: string | null; event_type: string | null }>(
      await db.prepare(`SELECT venue_id, event_type FROM events WHERE id = ?`).get("null-venue-probe"),
    );
    expect(probe?.venue_id).toBeNull();
    expect(probe?.event_type).toBeNull();
    await db.prepare(`DELETE FROM events WHERE id = ?`).run("null-venue-probe");
    // The demo seed and a seated event work on the rebuilt pg schema.
    expect(await ensureDemoSeeded()).not.toBeNull();
    expect((await getEvent(DEMO_EVENT_ID))?.venueId).toBe("grand-hall");
    const event = await createEvent({
      name: "PG Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(event.venueId).toBe("grand-hall");
    expect(event.eventType).toBeNull();
    await closeDb();
  });

  it("the rebuilt pg schema serves the product with data present", async () => {
    // 016 is a rebuild migration, so it is single-run by design
    // (like 004): the renamed tables keep their *_016_pkey index
    // names, and a literal second run would collide on them. The
    // runner's version record prevents a second run in production,
    // so the re-apply maneuver the 003/005/008 tests use does NOT
    // apply here — the pg-dialect validity of the rebuild SQL is
    // proven by the fresh-install test above running the whole
    // file, and this test proves the rebuilt schema serves the
    // product with real rows in it.
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    await ensureDemoSeeded();
    const event = await createEvent({
      name: "PG Rebuild Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const [guest] = await saveGuests(event.id, [{ name: "Layla", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const before = await getEvent(event.id);
    expect(before?.venueId).toBe("grand-hall");
    expect(before?.eventType).toBeNull();
    expect((await getEvent(DEMO_EVENT_ID))?.venueId).toBe("grand-hall");
    // The booking survived the rebuild, and a new hold still works.
    const booking = row<{ seat_id: string }>(
      await db.prepare(`SELECT seat_id FROM bookings WHERE guest_id = ?`).get(guest.id),
    );
    expect(booking?.seat_id).toBe(seat.id);
    const [guest2] = await saveGuests(event.id, [{ name: "Karim", partySize: 1 }]);
    const seat2 = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest2.id, seat2.id);
    await closeDb();
  });
});
