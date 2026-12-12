/**
 * Wave 5 — REAL Postgres proofs (NOT pg-mem).
 *
 * Every test in this file runs against a REAL local PostgreSQL 16
 * cluster (never Neon, never the live site). It is SKIPPED unless
 * SEAT_REAL_PG_URL is set to a maintenance URL the runner may
 * CREATE/DROP scratch databases on, e.g.:
 *   SEAT_REAL_PG_URL=postgres://postgres:<password>@htch-runtime:5432/postgres
 * The scratch databases (w5c_snap, w5c_race) are created fresh here
 * and dropped in afterAll; they hold only proof data.
 *
 * REAL-Postgres TLS (Wave 5, P1-4): the local cluster serves the
 * Ubuntu snakeoil self-signed cert (CN/SAN htch-runtime, file
 * /etc/ssl/certs/ssl-cert-snakeoil.pem), and createPgPool verifies
 * by default — so a plain `localhost` URL fails with "self-signed
 * certificate". Verification stays ON throughout this file; the
 * snakeoil cert itself is its own CA, so:
 * - in-process adapters (realAdapter below) pass it as `ssl.ca`;
 * - spawned `db:migrate` children get it via NODE_EXTRA_CA_CERTS
 *   in their spawn env (Node reads that variable at startup only);
 * - the 010-upgrade test goes through openDb()/migrateDatabase(),
 *   which take no CA option, so it needs NODE_EXTRA_CA_CERTS set
 *   on the VITEST process itself — run it as:
 *     NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ssl-cert-snakeoil.pem \
 *     SEAT_REAL_PG_URL=postgres://postgres:<password>@htch-runtime:5432/postgres \
 *     npx vitest run tests/realpg-wave5.test.ts
 *   (host htch-runtime, not localhost: the cert's SAN is
 *   htch-runtime). PG_SSL_VERIFY=0 is NOT used anywhere here.
 *   The upgrade test fails fast with this message when the variable
 *   is missing, instead of surfacing a cryptic TLS error.
 * The CA path is overridable via SEAT_REAL_PG_CA.
 *
 * - P1-6: concurrent writers during dumpDatabase on real PG — the
 *   REPEATABLE READ snapshot must never tear (same shape as the
 *   SQLite test, but across real pooled connections).
 * - P1-10: two separate `db:migrate` processes racing a FRESH real
 *   Postgres database — each version records exactly once.
 * - P1-9: the same cross-event writes as tests/cross-event-fk.test.ts,
 *   against real Postgres (pg-mem's FK enforcement is an emulation).
 */
import { describe, expect, it, afterAll, beforeAll } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import {
  __setDbForTests,
  closeDb,
  createPgAdapter,
  createPgPool,
  getDb,
  openDb,
  row,
  rows,
  withTransaction,
  type DbAdapter,
} from "@/lib/db";
import { applyMigrations, migrateDatabase, MIGRATIONS_DIR } from "@/lib/migrations";
import { newId } from "@/lib/tokens";
import { dumpDatabase } from "@/lib/backup";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";

const MAINTENANCE_URL = process.env.SEAT_REAL_PG_URL ?? "";
const HAS_REAL_PG = MAINTENANCE_URL.length > 0;

/** Local cluster's self-signed CA (its own cert — see file header). */
const REAL_PG_CA = process.env.SEAT_REAL_PG_CA ?? "/etc/ssl/certs/ssl-cert-snakeoil.pem";

/** Env for spawned Node children: trust the local CA, verify stays on. */
function realPgSpawnEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return { ...process.env, NODE_EXTRA_CA_CERTS: REAL_PG_CA, ...extra };
}

const SNAP_DB = "w5c_snap";
const RACE_DB = "w5c_race";
const UPG_DB = "w5c_upg";

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-w5c-realpg-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

function dbUrl(dbName: string): string {
  return MAINTENANCE_URL.replace(/\/[^/?]*(\?|$)/, `/${dbName}$1`);
}

async function maintenance(): Promise<pg.Pool> {
  return new pg.Pool({ connectionString: MAINTENANCE_URL });
}

async function recreateDb(name: string): Promise<void> {
  const pool = await maintenance();
  try {
    // Terminate stray connections, then drop + recreate.
    await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [name]);
    await pool.query(`DROP DATABASE IF EXISTS "${name}"`);
    await pool.query(`CREATE DATABASE "${name}"`);
  } finally {
    await pool.end();
  }
}

async function realAdapter(dbName: string): Promise<DbAdapter> {
  // Verified TLS with the cluster's own CA (see file header):
  // rejectUnauthorized stays true (the createPgPool default); the
  // snakeoil cert is passed as `ca`, so it verifies against itself.
  // When the CA file is absent (a cluster without TLS, or a
  // different CA) the default pool config applies unchanged.
  const ssl = fs.existsSync(REAL_PG_CA)
    ? { ca: fs.readFileSync(REAL_PG_CA, "utf8") }
    : undefined;
  return createPgAdapter(createPgPool(dbUrl(dbName), ssl ? { ssl } : undefined));
}

describe.skipIf(!HAS_REAL_PG)("P1-6 snapshot on REAL Postgres", () => {
  beforeAll(async () => {
    await recreateDb(SNAP_DB);
    await __setDbForTests(await realAdapter(SNAP_DB));
  });

  afterAll(async () => {
    await closeDb();
    const pool = await maintenance();
    try {
      await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [SNAP_DB]);
      await pool.query(`DROP DATABASE IF EXISTS "${SNAP_DB}"`);
    } finally {
      await pool.end();
    }
  });

  it("a dump never contains half a guest+booking pair while writers run", async () => {
    await ensureVenues();
    const event = await createEvent({ name: "Real PG Snapshot", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const seats = await listSeats(event.id);
    let pairCount = 0;
    let stop = false;
    const writer = (async () => {
      while (!stop && pairCount < seats.length) {
        const i = pairCount;
        pairCount++;
        const guestId = newId();
        const seat = seats[i]!;
        const now = new Date().toISOString();
        await withTransaction(async (tx) => {
          await tx
            .prepare(
              `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
               VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
            )
            .run(guestId, event.id, `Pair ${i}`, `tok-${guestId}`, `code-${guestId}`, now);
          await tx
            .prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`)
            .run(newId(), guestId, seat.id, "Meat", now, event.id);
          await tx
            .prepare(`UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`)
            .run(guestId, seat.id);
        });
      }
    })();
    const violations: string[] = [];
    for (let d = 0; d < 15; d++) {
      const file = await dumpDatabase();
      const guests = new Map((file.tables.guests ?? []).map((g) => [g.id as string, g]));
      const dumpSeats = new Map((file.tables.seats ?? []).map((s) => [s.id as string, s]));
      for (const b of file.tables.bookings ?? []) {
        if (!guests.has(b.guest_id as string)) violations.push(`booking ${b.id} guest missing`);
        const seat = dumpSeats.get(b.seat_id as string);
        if (!seat) violations.push(`booking ${b.id} seat missing`);
        else if (seat.status !== "BOOKED" || seat.booked_by_guest_id !== b.guest_id) {
          violations.push(`booking ${b.id} disagrees with its seat in the dump`);
        }
      }
      for (const s of file.tables.seats ?? []) {
        if (s.status === "BOOKED" && !(file.tables.bookings ?? []).some((b) => b.seat_id === s.id)) {
          violations.push(`seat ${s.id} BOOKED but no booking in the dump`);
        }
      }
    }
    stop = true;
    await writer;
    expect(pairCount).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  }, 60_000);
});

describe.skipIf(!HAS_REAL_PG)("P1-10 migration race on REAL Postgres", () => {
  afterAll(async () => {
    await closeDb();
    const pool = await maintenance();
    try {
      await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [RACE_DB]);
      await pool.query(`DROP DATABASE IF EXISTS "${RACE_DB}"`);
    } finally {
      await pool.end();
    }
  });

  it("two db:migrate processes racing a FRESH database record each version exactly once", async () => {
    await recreateDb(RACE_DB);
    const run = (): Promise<{ code: number; out: string }> =>
      new Promise((resolve) => {
        const child = spawn("npx", ["tsx", "scripts/db-migrate.ts"], {
          env: realPgSpawnEnv({ DATABASE_URL: dbUrl(RACE_DB) }),
          cwd: process.cwd(),
        });
        let out = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (out += d));
        child.on("close", (code) => resolve({ code: code ?? -1, out }));
      });
    const [a, b] = await Promise.all([run(), run()]);
    expect(a.code, `first migrate failed: ${a.out}`).toBe(0);
    expect(b.code, `second migrate failed: ${b.out}`).toBe(0);
    const db = await realAdapter(RACE_DB);
    await __setDbForTests(db);
    const counts = rows<{ version: string; n: number }>(
      await (await getDb())
        .prepare(`SELECT version, COUNT(*) AS n FROM schema_migrations GROUP BY version ORDER BY version`)
        .all(),
    );
    expect(counts.length).toBeGreaterThan(0);
    expect(counts.every((c) => c.n === 1)).toBe(true);
    expect(counts.map((c) => c.version)).toContain("010");
    // Data intact after the race: a booking goes through.
    await ensureVenues();
    const event = await createEvent({ name: "Real PG Race", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guest] = await saveGuests(event.id, [{ name: "Racer", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("BOOKED");
    await closeDb();
  }, 60_000);
});

describe.skipIf(!HAS_REAL_PG)("P1-9 cross-event FKs on REAL Postgres", () => {
  beforeAll(async () => {
    await recreateDb(SNAP_DB);
    await __setDbForTests(await realAdapter(SNAP_DB));
  });

  afterAll(async () => {
    await closeDb();
    const pool = await maintenance();
    try {
      await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [SNAP_DB]);
      await pool.query(`DROP DATABASE IF EXISTS "${SNAP_DB}"`);
    } finally {
      await pool.end();
    }
  });

  it("rejects cross-event writes and accepts same-event writes", async () => {
    const db = await getDb();
    await ensureVenues();
    const a = await createEvent({ name: "Real PG FK A", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const b = await createEvent({ name: "Real PG FK B", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guestA] = await saveGuests(a.id, [{ name: "Guest A", partySize: 1 }]);
    const [guestB] = await saveGuests(b.id, [{ name: "Guest B", partySize: 1 }]);
    const seatA = (await listSeats(a.id))[0]!;
    const seatB = (await listSeats(b.id))[0]!;
    const tableB = row<{ id: string }>(
      await db.prepare(`SELECT id FROM tables WHERE event_id = ? LIMIT 1`).get(b.id),
    )!;
    await expect(
      db.prepare(`INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`).run(newId(), tableB.id, a.id, "99"),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      db.prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`).run(newId(), guestA.id, seatB.id, "Meat", new Date().toISOString(), a.id),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      db.prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`).run(newId(), a.id, guestA.id, guestB.id),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      db.prepare(`INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`).run(newId(), a.id, guestA.id, seatB.id, new Date().toISOString()),
    ).rejects.toThrow(/foreign key/i);
    // Same-event writes work.
    await db.prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`).run(newId(), guestA.id, seatA.id, "Meat", new Date().toISOString(), a.id);
  }, 60_000);
});

describe.skipIf(!HAS_REAL_PG)("P1-9 migration 010 upgrade on REAL Postgres", () => {
  afterAll(async () => {
    await closeDb();
    delete process.env.DATABASE_URL;
    const pool = await maintenance();
    try {
      await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [UPG_DB]);
      await pool.query(`DROP DATABASE IF EXISTS "${UPG_DB}"`);
    } finally {
      await pool.end();
    }
  });

  it("upgrades a 000–009 database: data intact, bookings backfilled, constraints enforced after", async () => {
    // This test drives openDb()/migrateDatabase(), which build their
    // pool with no CA option — the local cluster's self-signed cert
    // is trusted only via NODE_EXTRA_CA_CERTS on THIS process (Node
    // reads it at startup; setting it here would be too late).
    // Fail fast with the fix instead of a cryptic TLS error.
    if (!process.env.NODE_EXTRA_CA_CERTS) {
      throw new Error(
        `real-PG upgrade test needs NODE_EXTRA_CA_CERTS=${REAL_PG_CA} on the vitest process ` +
          `(the local cluster's self-signed CA; TLS verification stays on — see the file header for the full command).`,
      );
    }
    await recreateDb(UPG_DB);
    await closeDb();
    await __setDbForTests(null);
    process.env.DATABASE_URL = dbUrl(UPG_DB);
    delete process.env.DATABASE_PATH;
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
    const first = await applyMigrations(await openDb(), { migrationsDir: pre010 });
    expect(first.applied).not.toContain("010");
    await ensureVenues();
    const event = await createEvent({ name: "Real PG Pre-010", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const booking = row<{ id: string }>(
      await (await getDb()).prepare(`SELECT id FROM bookings WHERE guest_id = ?`).get(guest.id),
    );
    expect(booking).toBeTruthy();
    await closeDb();

    const report = await migrateDatabase();
    expect(report.applied).toEqual(["010"]);
    const db = await getDb();
    expect(
      row<{ event_id: string }>(
        await db.prepare(`SELECT event_id FROM bookings WHERE id = ?`).get(booking!.id),
      )?.event_id,
    ).toBe(event.id);
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE event_id IS NULL`).get(),
      )?.n,
    ).toBe(0);
    const other = await createEvent({ name: "Real PG Pre-010 Other", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    const [guestB] = await saveGuests(other.id, [{ name: "Omar", partySize: 1 }]);
    const freeSeat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await expect(
      db.prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`).run(newId(), guestB.id, freeSeat.id, "Meat", new Date().toISOString(), other.id),
    ).rejects.toThrow(/foreign key/i);
    await closeDb();
  }, 60_000);
});
