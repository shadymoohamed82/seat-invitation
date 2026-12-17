/**
 * Migration 006 — drop the dead `rate_limit_hits` table (S-11 / P2-4).
 *
 * Proves, on both stores where it matters:
 * - Fresh install: the table is gone and 006 is recorded.
 * - Upgrade: a 000-only database that HAS the table (with rows in
 *   it) loses exactly that table when 006 lands — every other row
 *   is intact, and the limiter keeps working on `rate_limit_counters`.
 * - Old backups still restore: a backup file written before 006
 *   (which still carries a `rate_limit_hits` table) restores and
 *   verifies — the restore ignores tables it no longer backs up.
 * - Idempotency: a second run applies nothing and the table stays gone.
 */
import { describe, expect, it, afterEach } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { __setDbForTests, closeDb, getDb, openDb, row, rows } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  applyMigrations,
  MIGRATIONS_DIR,
  migrateDatabase,
} from "@/lib/migrations";
import { dumpDatabase, readBackup, restoreDatabase, writeBackup } from "@/lib/backup";
import { createPgMemAdapter } from "./pgmem";
import { useTempDb, makeEvent } from "./setup";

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-mig-006-${name}-`));
  return path.join(dir, "test.db");
}

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-mig-006-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

async function hasRateLimitHits(db: Awaited<ReturnType<typeof getDb>>): Promise<boolean> {
  const found = rows<{ name: string }>(
    await db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rate_limit_hits'`,
      )
      .all(),
  );
  return found.length > 0;
}

describe("migration 006 drops rate_limit_hits (SQLite)", () => {
  it("fresh install has no rate_limit_hits and records 006", async () => {
    const file = tempFile("fresh");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("006");
    const db = await getDb();
    expect(await hasRateLimitHits(db)).toBe(false);
    // The limiter still works — it never read that table.
    expect((await checkRateLimit("test:006-fresh", 5, 60_000)).allowed).toBe(true);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '006'`).get(),
    );
    expect(recorded?.n).toBe(1);
  });

  it("upgrade: a 000-only database loses exactly that table, data intact", async () => {
    const file = tempFile("upgrade");
    // 1. A genuine pre-006 database: 000 only, so the dead table exists.
    // 013-door-mode rides along: the current src's createEvent INSERT
    // writes events.door_mode, so a bare 000-only database can no
    // longer host the event this test uses as its surviving data.
    // The column is orthogonal to 006 — the drop under test touches
    // only rate_limit_hits. (If door-mode is renumbered, this list
    // fails loudly at tempMigrationsDir.)
    const only000 = tempMigrationsDir(["000-baseline.sql", "013-door-mode.sql"]);
    await switchDb(file);
    await applyMigrations(await openDb(), { migrationsDir: only000 });
    const db0 = await getDb();
    expect(await hasRateLimitHits(db0)).toBe(true);
    // Dead rows in the dead table, plus real data that must survive.
    await db0.prepare(`INSERT INTO rate_limit_hits (key, ts) VALUES (?, ?)`).run("old-key", 1234567890);
    const event = await makeEvent(`006 upgrade ${Date.now()}`);
    await closeDb();

    // 2. Migrate with a controlled set (000 + 006 only): this test
    // proves 006 itself, not the unrelated migrations that also
    // ship in the real directory.
    await switchDb(file);
    const dir = tempMigrationsDir(["000-baseline.sql", "006-drop-rate-limit-hits.sql"]);
    const report = await applyMigrations(await getDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["006"]);
    const db = await getDb();
    expect(await hasRateLimitHits(db)).toBe(false);
    // The index went with the table.
    const idx = rows<{ name: string }>(
      await db.prepare(`SELECT name FROM sqlite_master WHERE name = 'idx_rate_limit_hits_key_ts'`).all(),
    );
    expect(idx).toEqual([]);
    // Real data intact, limiter working.
    expect(row<{ id: string }>(await db.prepare(`SELECT id FROM events WHERE id = ?`).get(event.id))?.id).toBe(
      event.id,
    );
    expect((await checkRateLimit("test:006-upgrade", 5, 60_000)).allowed).toBe(true);
  });

  it("is idempotent: a second run applies nothing and the table stays gone", async () => {
    const file = tempFile("idem");
    await switchDb(file);
    await migrateDatabase();
    expect(await hasRateLimitHits(await getDb())).toBe(false);
    await closeDb();
    await switchDb(file);
    const second = await migrateDatabase();
    expect(second.applied).toEqual([]);
    expect(second.alreadyApplied).toContain("006");
    expect(await hasRateLimitHits(await getDb())).toBe(false);
  });

  it("an old backup file carrying rate_limit_hits still restores and verifies", async () => {
    // Build a normal post-006 backup, then inject the dead table
    // the way a pre-006 backup file carries it — rows, counts, and
    // a recomputed checksum, exactly as the old writer wrote it.
    const file = await dumpDatabase();
    const oldTables = {
      ...file.tables,
      rate_limit_hits: [
        { key: "old-key", ts: 1234567890 },
        { key: "other-key", ts: 1234567891 },
      ],
    };
    const oldCounts = { ...file.counts, rate_limit_hits: 2 };
    const { photoObjects: _manifest, ...preManifest } = file;
    const oldFile = {
      ...preManifest,
      tables: oldTables,
      counts: oldCounts,
      checksum: crypto
        .createHash("sha256")
        .update(JSON.stringify(oldTables), "utf8")
        .digest("hex"),
    };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-006-"));
    const backupPath = path.join(tmp, "backup.json");
    writeBackup(oldFile, backupPath);
    const read = readBackup(backupPath);
    const scratch = path.join(tmp, "scratch.db");
    await switchDb(scratch);
    const report = await restoreDatabase(read);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);
    // The dead table was ignored, not recreated.
    expect(await hasRateLimitHits(await getDb())).toBe(false);
    // `restored` counts rows actually inserted, so the ignored
    // dead table is absent from it — and the report says so in
    // notes instead of letting the 2 rows vanish silently.
    expect(report.restored.rate_limit_hits).toBeUndefined();
    expect(report.notes.join(" ")).toContain("rate_limit_hits");
  });
});

describe("migration 006 drops rate_limit_hits (Postgres / pg-mem)", () => {
  it("fresh install has no rate_limit_hits and records 006", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const found = rows<{ table_name: string }>(
      await db
        .prepare(
          `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'rate_limit_hits'`,
        )
        .all(),
    );
    expect(found).toEqual([]);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '006'`).get(),
    );
    expect(recorded?.n).toBe(1);
    expect((await checkRateLimit("test:006-pg", 5, 60_000)).allowed).toBe(true);
  });
});
