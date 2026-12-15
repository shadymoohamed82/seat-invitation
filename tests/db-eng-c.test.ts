/**
 * DB slice C (2026-12-15) — regression tests for defects found in
 * the SQLite/Postgres layer audit:
 * - translateSqliteToPg shifted $n when a `?` sat in a comment or
 *   double-quoted identifier, and produced invalid Postgres for
 *   INSERT OR IGNORE ... RETURNING.
 * - splitSql cut block comments, quoted identifiers, dollar-quoted
 *   bodies and CREATE TRIGGER bodies at inner semicolons.
 * - Two migration files sharing one version were only caught as a
 *   schema_migrations PK conflict mid-run.
 * - Migration 041 FK indexes exist and the planner uses them.
 * - Backup verify false-alarmed on cross-store restores (BOOLEAN
 *   0/1 vs true/false, REAL float8 vs float4); writeBackup was
 *   neither atomic nor owner-only; restored counts echoed the file
 *   instead of rows actually inserted.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { useTempDb } from "./setup";
import { getDb, translateSqliteToPg } from "@/lib/db";
import { listMigrationFiles, splitSql } from "@/lib/migrations";
import { dumpDatabase, readBackup, restoreDatabase, writeBackup } from "@/lib/backup";

await useTempDb();

describe("translateSqliteToPg (slice C)", () => {
  it("ignores ? in comments and double-quoted identifiers", () => {
    expect(
      translateSqliteToPg('SELECT "a?" FROM t WHERE b = ? -- why ?\nAND c = ? /* ? */'),
    ).toBe('SELECT "a?" FROM t WHERE b = $1 -- why ?\nAND c = $2 /* ? */');
  });
  it("puts ON CONFLICT before RETURNING for INSERT OR IGNORE", () => {
    expect(
      translateSqliteToPg("INSERT OR IGNORE INTO t (a) VALUES (?) RETURNING id"),
    ).toBe("INSERT INTO t (a) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id");
    expect(translateSqliteToPg("INSERT OR IGNORE INTO t (a) VALUES (?);")).toBe(
      "INSERT INTO t (a) VALUES ($1) ON CONFLICT DO NOTHING;",
    );
  });
  it("still handles plain placeholders and quoted literals", () => {
    expect(translateSqliteToPg("SELECT * FROM t WHERE a = 'what?' AND b = ?")).toBe(
      "SELECT * FROM t WHERE a = 'what?' AND b = $1",
    );
  });
});

describe("splitSql (slice C)", () => {
  it("does not split inside block comments or quoted identifiers", () => {
    expect(splitSql('/* a; b */ CREATE TABLE "x;y" (a TEXT); SELECT 1;')).toEqual([
      'CREATE TABLE "x;y" (a TEXT)',
      "SELECT 1",
    ]);
  });
  it("keeps CREATE TRIGGER bodies whole", () => {
    const stmts = splitSql(
      "CREATE TRIGGER tr AFTER INSERT ON t BEGIN UPDATE u SET a = 1; UPDATE u SET b = CASE WHEN a > 0 THEN 1 ELSE 2 END; END; CREATE TABLE x (a TEXT);",
    );
    expect(stmts).toHaveLength(2);
    expect(stmts[0]).toContain("BEGIN");
    expect(stmts[0]).toContain("END");
  });
  it("keeps dollar-quoted bodies whole", () => {
    expect(
      splitSql("CREATE FUNCTION f() RETURNS void AS $$ BEGIN RAISE NOTICE 'a;b'; END $$ LANGUAGE plpgsql; SELECT 1;"),
    ).toHaveLength(2);
  });
});

describe("migration files (slice C)", () => {
  it("refuses duplicate versions with both file names", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-mig-dup-"));
    fs.writeFileSync(path.join(dir, "041-a.sql"), "SELECT 1;");
    fs.writeFileSync(path.join(dir, "041-b.sql"), "SELECT 2;");
    expect(() => listMigrationFiles(dir)).toThrow(/duplicate migration version 041/);
  });
  it("041 FK indexes exist and the planner uses them", async () => {
    const db = await getDb();
    const idx = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all();
    const names = new Set(idx.map((r) => r.name as string));
    for (const name of [
      "idx_seats_table",
      "idx_seats_booked_by",
      "idx_bookings_event",
      "idx_events_venue",
      "idx_resends_guest",
      "idx_hold_requests_seat",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
    const plan = await db
      .prepare("EXPLAIN QUERY PLAN SELECT * FROM seats WHERE table_id = ?")
      .all("x");
    expect(JSON.stringify(plan)).toContain("idx_seats_table");
  });
});

describe("backup verify + write (slice C)", () => {
  it("writeBackup is owner-only and readBackup round-trips", async () => {
    const file = await dumpDatabase();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-bk-mode-"));
    const target = path.join(dir, "backup.json");
    writeBackup(file, target);
    expect(fs.statSync(target).mode & 0o777).toBe(0o600);
    expect(readBackup(target).checksum).toBe(file.checksum);
    expect(fs.readdirSync(dir)).toEqual(["backup.json"]);
  });
  it("restore verifies when the file carries cross-store types", async () => {
    const db = await getDb();
    await db
      .prepare(
        "INSERT INTO host_accounts (id, email, password_hash, created_at) VALUES ('eng-c-a', 'eng-c@example.com', 'h', '2026-01-01')",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO venues (id, name, city, capacity, photo, tagline, theme) VALUES ('eng-c-v', 'V', 'C', 10, '', '', '')",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO events (id, name, date, venue_id, created_at, owner_account_id) VALUES ('eng-c-e', 'E', '2027-01-01', 'eng-c-v', '2026-01-01', 'eng-c-a')",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO tables (id, event_id, label, kind, x, y) VALUES ('eng-c-t', 'eng-c-e', 'T', 'round', 33.333333, 10)",
      )
      .run();
    const file = await dumpDatabase();
    // Simulate a Postgres-sourced file: boolean + float4 values.
    const account = file.tables.host_accounts.find((r) => r.id === "eng-c-a")!;
    account.email_verified = true;
    const table = file.tables.tables.find((r) => r.id === "eng-c-t")!;
    table.x = 33.333332;
    const report = await restoreDatabase(file, { force: true });
    expect(report.mismatches).toEqual([]);
    expect(report.verified).toBe(true);
    expect(report.restored.host_accounts).toBe(file.tables.host_accounts.length);
  });
});
