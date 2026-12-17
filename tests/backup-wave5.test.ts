/**
 * Wave 5, P1-5 — backup inventory + policy (src/lib/backup.ts).
 *
 * Proves the backup covers EVERY persistent table the migrations
 * create (except schema_migrations, which is deliberately excluded
 * and regenerated), that a backup/restore round-trips an account
 * with an owned event, a live session and rate-limit state, that a
 * restored session still verifies (the documented session-restore
 * impact), and that a backup file written by the OLD code (16
 * tables, bookings without event_id) still restores and verifies.
 * SQLite here; the pg-mem round-trip is the last test in this file.
 */
import { describe, expect, it, afterEach } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { __setDbForTests, closeDb, getDb, row, rows } from "@/lib/db";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { listSeats } from "@/features/seating";
import { createAccount, createSession, verifySessionToken, claimEvent, listSessions } from "@/lib/host-accounts";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  BACKUP_TABLES,
  dumpDatabase,
  readBackup,
  restoreDatabase,
  writeBackup,
  type BackupFile,
} from "@/lib/backup";
import { createPgMemAdapter } from "./pgmem";
import { ensureVenues } from "@/features/seating";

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

describe("P1-5 backup inventory (SQLite)", () => {
  it("BACKUP_TABLES covers every persistent table except schema_migrations", async () => {
    const db = await getDb();
    const actual = rows<{ name: string }>(
      await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all(),
    ).map((r) => r.name);
    // The complete inventory, from every migration file (000–021):
    // 15 baseline (000 minus rate_limit_hits, dropped by 006) +
    // host_accounts + host_sessions + rate_limit_counters +
    // schema_migrations + event_templates (015, template library) +
    // organizer_profiles (017, organizer identity) +
    // event_identity_overrides (019, per-event identity overrides) +
    // ai_requests (021, Direction 3 stage 1 telemetry).
    // The transient 004 intermediate
    // (rate_limit_counters_new) must NOT persist anywhere.
    // (event_templates comes back with migration 015, template library.)
    expect(actual).not.toContain("rate_limit_counters_new");
    expect(actual).toContain("host_accounts");
    expect(actual).toContain("host_sessions");
    expect(actual).toContain("rate_limit_counters");
    expect(actual).toContain("schema_migrations");
    const backedUp = new Set<string>(BACKUP_TABLES);
    expect(new Set(BACKUP_TABLES).size).toBe(BACKUP_TABLES.length); // no duplicates
    for (const table of actual) {
      if (table === "schema_migrations") continue; // regenerated, see backup.ts policy
      expect(backedUp.has(table), `table ${table} is created by the migrations but missing from BACKUP_TABLES`).toBe(true);
    }
    for (const table of BACKUP_TABLES) {
      expect(actual).toContain(table);
    }
    expect(BACKUP_TABLES.length).toBe(53); // 49 + 045 automation rules/outbox/runs/audit_log (agentic7 durable automation)
  });

  it("round-trips an account, an owned event, a session and rate-limit state", async () => {
    const { account } = await createAccount("backup-host@example.com", "correct-horse-battery");
    const { token } = await createSession(account.id, "Backup device");
    const event = await makeEvent(`Backup Owned ${Date.now()}`);
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const [guest] = await saveGuests(event.id, [{ name: "Sara", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    expect((await checkRateLimit("backup-wave5:test-key", 5, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("backup-wave5:test-key", 5, 60_000)).allowed).toBe(true);

    const file = await dumpDatabase();
    expect(file.counts.host_accounts).toBe(1);
    expect(file.counts.host_sessions).toBe(1);
    expect(file.counts.events).toBeGreaterThanOrEqual(1);
    expect(file.counts.rate_limit_counters).toBeGreaterThanOrEqual(1);
    expect(file.counts.bookings).toBe(1);

    // Restore into a FRESH scratch database.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-w5-"));
    const backupPath = path.join(tmp, "backup.json");
    writeBackup(file, backupPath);
    const read = readBackup(backupPath);
    const scratch = path.join(tmp, "scratch.db");
    await switchDb(scratch);
    const report = await restoreDatabase(read);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);

    // The restored database really holds the account + ownership.
    const db = await getDb();
    expect(
      row<{ n: number }>(await db.prepare(`SELECT COUNT(*) AS n FROM host_accounts WHERE id = ?`).get(account.id))?.n,
    ).toBe(1);
    expect(
      row<{ owner_account_id: string }>(
        await db.prepare(`SELECT owner_account_id FROM events WHERE id = ?`).get(event.id),
      )?.owner_account_id,
    ).toBe(account.id);
    expect(
      row<{ n: number }>(await db.prepare(`SELECT COUNT(*) AS n FROM rate_limit_counters WHERE key = ?`).get("backup-wave5:test-key"))?.n,
    ).toBe(1);
    expect(
      row<{ window_start: number; count: number }>(
        await db.prepare(`SELECT window_start, count FROM rate_limit_counters WHERE key = ?`).get("backup-wave5:test-key"),
      )?.count,
    ).toBe(2);

    // SESSION-RESTORE IMPACT: the restored session is VALID — the
    // same raw token verifies against the restored row (a backup is
    // a point-in-time copy; see the policy in src/lib/backup.ts).
    const verified = await verifySessionToken(token);
    expect(verified?.account.id).toBe(account.id);
    expect(await listSessions(account.id)).toHaveLength(1);

    // And the dump of the restored database matches the file exactly.
    const again = await dumpDatabase();
    expect(again.checksum).toBe(file.checksum);
    expect(again.counts).toEqual(file.counts);
  });

  it("restores a backup file written by the OLD code (16 tables, no event_id on bookings)", async () => {
    // Simulate a pre-010 backup file: take a current dump, drop the
    // three tables 010's era added to the backup list, strip the
    // bookings.event_id column, and re-sign the checksum exactly as
    // the old writer would have. The fixture event is CLAIMED (its
    // owner lives in host_accounts, which the old file drops), so
    // the restore must clear the owner instead of failing on the FK.
    const { account } = await createAccount("backup-old@example.com", "correct-horse-battery");
    const event = await makeEvent(`Backup Old Format ${Date.now()}`);
    expect(await claimEvent(event.id, account.id)).toEqual({ outcome: "claimed" });
    const [guest] = await saveGuests(event.id, [{ name: "Omar", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0]!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const current = await dumpDatabase();
    const oldTables: Record<string, Record<string, unknown>[]> = {};
    const oldCounts: Record<string, number> = {};
    for (const [table, found] of Object.entries(current.tables)) {
      if (table === "host_accounts" || table === "host_sessions" || table === "rate_limit_counters") continue;
      oldTables[table] = table === "bookings"
        ? found.map((r) => {
            const { event_id: _dropped, ...rest } = r as Record<string, unknown> & { event_id?: unknown };
            return rest;
          })
        : found;
      oldCounts[table] = oldTables[table].length;
    }
    const oldFile: BackupFile = {
      kind: "seat-invitation-backup",
      version: 1,
      createdAt: current.createdAt,
      tables: oldTables,
      counts: oldCounts,
      checksum: crypto.createHash("sha256").update(JSON.stringify(oldTables), "utf8").digest("hex"),
    };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-old-"));
    const backupPath = path.join(tmp, "old-backup.json");
    writeBackup(oldFile, backupPath);
    const read = readBackup(backupPath); // the old file's own checksum verifies

    const scratch = path.join(tmp, "scratch.db");
    await switchDb(scratch);
    const report = await restoreDatabase(read);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);
    // The main DB holds a CLAIMED event (created above), but the
    // old file has no host_accounts rows: the restore clears that
    // event's owner instead of failing on the FK, and says so in
    // the report. The event keeps working under its secret link;
    // the host re-claims it afterwards.
    expect(report.notes.join(" ")).toMatch(/owner was cleared/);
    const db = await getDb();
    expect(
      row<{ owner_account_id: string | null }>(
        await db.prepare(`SELECT owner_account_id FROM events WHERE id = ?`).get(event.id),
      )?.owner_account_id,
    ).toBeNull();
    // The restored booking has event_id NULL (the file predates the
    // column); the new tables restore as empty.
    expect(
      row<{ event_id: string | null }>(
        await db.prepare(`SELECT event_id FROM bookings WHERE guest_id = ?`).get(guest.id),
      )?.event_id,
    ).toBeNull();
    expect(
      row<{ n: number }>(await db.prepare(`SELECT COUNT(*) AS n FROM host_accounts`).get())?.n,
    ).toBe(0);
  });
});

describe("P1-5 backup inventory (Postgres / pg-mem)", () => {
  it("BACKUP_TABLES covers every persistent table except schema_migrations", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const actual = rows<{ table_name: string }>(
      await db
        .prepare(
          `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY table_name`,
        )
        .all(),
    ).map((r) => r.table_name);
    expect(actual).not.toContain("rate_limit_counters_new");
    const backedUp = new Set<string>(BACKUP_TABLES);
    for (const table of actual) {
      if (table === "schema_migrations") continue;
      expect(backedUp.has(table), `table ${table} is missing from BACKUP_TABLES`).toBe(true);
    }
    for (const table of BACKUP_TABLES) {
      expect(actual).toContain(table);
    }
  });

  it("round-trips an account + session + rate-limit state on the pg path", async () => {
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    await ensureVenues();
    const { account } = await createAccount("backup-pg@example.com", "correct-horse-battery");
    const { token } = await createSession(account.id, "PG device");
    expect((await checkRateLimit("backup-wave5:pg-key", 5, 60_000)).allowed).toBe(true);
    const file = await dumpDatabase();
    expect(file.counts.host_accounts).toBe(1);
    expect(file.counts.host_sessions).toBe(1);
    expect(file.counts.rate_limit_counters).toBe(1);

    // Restore into a second, fresh pg-mem database.
    const scratch = await createPgMemAdapter();
    await __setDbForTests(scratch);
    const report = await restoreDatabase(file);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);
    expect((await verifySessionToken(token))?.account.id).toBe(account.id);
    expect((await dumpDatabase()).checksum).toBe(file.checksum);
    await closeDb();
  });
});
