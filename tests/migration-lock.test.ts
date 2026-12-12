/**
 * Wave 5, P1-10 — migration lock (src/lib/migrations.ts).
 *
 * Two migration runs racing the same database must record each
 * version EXACTLY ONCE and leave the data intact. Postgres takes a
 * transaction-scoped advisory lock per migration and re-reads
 * schema_migrations inside the locked transaction; SQLite relies
 * on BEGIN IMMEDIATE + the in-process transaction queue (same
 * re-read inside the transaction). pg-mem has no advisory-lock
 * functions — the acquire is skipped there and only there, so a
 * pg-mem migration still succeeds.
 *
 * SQLite here (in-process race + two-process race via the real
 * `db:migrate` CLI). The REAL-Postgres race lives in
 * tests/realpg-wave5.test.ts, where two separate processes race a
 * fresh local Postgres database.
 */
import { describe, expect, it, afterEach } from "vitest";
import { spawn } from "node:child_process";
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
} from "@/lib/db";
import { applyMigrations, migrateDatabase, MIGRATION_ADVISORY_LOCK_KEY } from "@/lib/migrations";
import { createPgMemAdapter } from "./pgmem";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { listSeats } from "@/features/seating";
import { holdSeat, confirmBooking } from "@/features/seating";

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-lock-${name}-`));
  return path.join(dir, "test.db");
}

async function runDbMigrate(dbFile: string): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn("npx", ["tsx", "scripts/db-migrate.ts"], {
      env: { ...process.env, DATABASE_URL: "", DATABASE_PATH: dbFile },
      cwd: process.cwd(),
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code: code ?? -1, out }));
  });
}

async function versionCounts(file: string): Promise<Array<{ version: string; n: number }>> {
  await switchDb(file);
  const db = await getDb();
  return rows<{ version: string; n: number }>(
    await db
      .prepare(`SELECT version, COUNT(*) AS n FROM schema_migrations GROUP BY version ORDER BY version`)
      .all(),
  );
}

describe("P1-10 migration lock (SQLite, in-process race)", () => {
  it("two concurrent applyMigrations on one database record each version exactly once", async () => {
    const file = tempFile("inprocess");
    await switchDb(file);
    // Two runners on the SAME adapter (the shared singleton): the
    // transaction queue serialises them; the second re-reads inside
    // its locked transaction and skips what the first recorded.
    const [first, second] = await Promise.all([
      applyMigrations(await openDb()),
      applyMigrations(await openDb()),
    ]);
    const all = [...first.applied, ...first.skipped, ...first.alreadyApplied,
      ...second.applied, ...second.skipped, ...second.alreadyApplied];
    // Every version appears exactly once in schema_migrations.
    const recorded = await recordedVersions(file);
    expect(new Set(recorded).size).toBe(recorded.length);
    expect(recorded).toContain("000");
    expect(recorded).toContain("010");
    // The two reports TOGETHER cover every version once between
    // them: one runner applied them, the other found them already
    // applied. (Both reports list all 10 versions — applied in one,
    // alreadyApplied in the other — so the union, not the raw
    // concatenation, is what must equal the recorded set.)
    expect([...new Set(all)].sort()).toEqual(recorded.sort());
    // Data still works after the race: a booking goes through.
    await switchDb(file);
    const event = await makeEvent(`Lock Race ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Racer", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("BOOKED");
  });

  async function recordedVersions(file: string): Promise<string[]> {
    await switchDb(file);
    const db = await getDb();
    return rows<{ version: string }>(
      await db.prepare(`SELECT version FROM schema_migrations ORDER BY version`).all(),
    ).map((r) => r.version);
  }
});

describe("P1-10 migration lock (SQLite, two processes)", () => {
  it("two db:migrate processes racing a FRESH database both exit 0, versions once", async () => {
    const file = tempFile("twoproc-fresh");
    const [a, b] = await Promise.all([runDbMigrate(file), runDbMigrate(file)]);
    expect(a.code, `first migrate failed: ${a.out}`).toBe(0);
    expect(b.code, `second migrate failed: ${b.out}`).toBe(0);
    const counts = await versionCounts(file);
    expect(counts.every((c) => c.n === 1)).toBe(true);
    expect(counts.map((c) => c.version)).toContain("010");
  }, 60_000);

  it("two db:migrate processes racing an ALREADY-MIGRATED database both exit 0, no-op", async () => {
    const file = tempFile("twoproc-migrated");
    await switchDb(file);
    await migrateDatabase();
    const before = await versionCounts(file);
    const [a, b] = await Promise.all([runDbMigrate(file), runDbMigrate(file)]);
    expect(a.code, `first migrate failed: ${a.out}`).toBe(0);
    expect(b.code, `second migrate failed: ${b.out}`).toBe(0);
    expect(a.out).toMatch(/up to date/);
    expect(b.out).toMatch(/up to date/);
    expect(await versionCounts(file)).toEqual(before);
  }, 60_000);
});

describe("P1-10 migration lock (Postgres / pg-mem)", () => {
  it("migrating on pg-mem succeeds even though advisory locks do not exist there", async () => {
    // pg-mem has no pg_advisory_xact_lock function: the acquire is
    // skipped (and only that error is swallowed). If the guard were
    // missing, EVERY pg-mem test file would fail to migrate.
    expect(MIGRATION_ADVISORY_LOCK_KEY).toBeGreaterThan(0);
    expect(MIGRATION_ADVISORY_LOCK_KEY).toBeLessThan(2 ** 31);
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '010'`).get(),
    );
    expect(recorded?.n).toBe(1);
    // A second full run is a no-op (alreadyApplied, nothing re-run).
    const second = await migrateDatabase();
    expect(second.applied).toEqual([]);
    expect(second.alreadyApplied).toContain("010");
  });

  it("the lock key is stable: two adapters agree on it", async () => {
    const { MIGRATION_ADVISORY_LOCK_KEY: again } = await import("@/lib/migrations");
    expect(again).toBe(MIGRATION_ADVISORY_LOCK_KEY);
  });
});
