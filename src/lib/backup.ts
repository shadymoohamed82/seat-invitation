/**
 * Backup + restore — a FREE, working procedure (v2.7).
 *
 * Neon free tier has no PITR, so the product does not assume it.
 * The procedure is a LOGICAL backup: every table dumped to one JSON
 * file (rows + a row count + a SHA-256 checksum), restorable into a
 * scratch database with `npm run db:restore`, verified by comparing
 * row counts and checksums table by table.
 *
 * Design (recorded tradeoff):
 * - Logical JSON, not pg_dump: one format for both stores (SQLite
 *   local dev + Postgres live), no native tool needed, human-readable,
 *   and the restore path is the same code the tests exercise.
 * - Cost: a full dump is one read per table; at this product's size
 *   (one dinner ≈ hundreds of rows) it is seconds. It is NOT a
 *   hot-backup story for millions of rows — if the product ever
 *   grows there, the answer is a Neon paid plan with PITR, which is
 *   a decision for Shady, not a silent assumption.
 * - What it does NOT do: point-in-time recovery, or backing up the
 *   uploaded venue photos separately — photos live IN the database
 *   (data URLs on the venue row), so they ride along in the dump.
 * - Cadence: run `npm run db:backup` before any migration and on a
 *   schedule the operator chooses (the Vercel Cron that resets the
 *   demo is the wrong place — a backup cron would need a storage
 *   target; until host accounts exist, backups are an operator
 *   action, run from a machine that can reach the database).
 * - Secrets: the dump contains hashes (host secret, recovery code,
 *   door PIN, deputy secret) — never raw secrets. Treat a backup
 *   file like a database copy: do not post it anywhere.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { getDb, rows, withTransaction } from "./db";
import { migrateDatabase } from "./migrations";

/** Every table the product owns, in dependency order (parents first). */
export const BACKUP_TABLES = [
  "venues",
  "events",
  "tables",
  "seats",
  "guests",
  "bookings",
  "checkin_events",
  "keep_apart",
  "guest_link_resends",
  "deleted_events",
  "deleted_event_invites",
  "deleted_guests",
  "rate_limit_hits",
  "audit_log",
  "seating_rules",
  "seat_hold_requests",
] as const;

export interface BackupFile {
  /** "seat-invitation-backup" — the restore refuses anything else. */
  kind: string;
  version: 1;
  createdAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  counts: Record<string, number>;
  /** SHA-256 over the canonical JSON of `tables`. */
  checksum: string;
}

function canonical(value: unknown): string {
  return JSON.stringify(value);
}

/** Dump every table. Reads only — safe to run against a live DB. */
export async function dumpDatabase(): Promise<BackupFile> {
  const db = await getDb();
  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  for (const table of BACKUP_TABLES) {
    const found = rows<Record<string, unknown>>(
      await db.prepare(`SELECT * FROM ${table}`).all(),
    );
    // Sort by the first column for a stable checksum.
    found.sort((a, b) => String(Object.values(a)[0] ?? "").localeCompare(String(Object.values(b)[0] ?? "")));
    tables[table] = found;
    counts[table] = found.length;
  }
  const checksum = crypto.createHash("sha256").update(canonical(tables), "utf8").digest("hex");
  return { kind: "seat-invitation-backup", version: 1, createdAt: new Date().toISOString(), tables, counts, checksum };
}

export function writeBackup(file: BackupFile, path: string): void {
  fs.writeFileSync(path, JSON.stringify(file, null, 2), "utf8");
}

export function readBackup(path: string): BackupFile {
  const parsed = JSON.parse(fs.readFileSync(path, "utf8")) as BackupFile;
  if (parsed.kind !== "seat-invitation-backup" || parsed.version !== 1) {
    throw new Error("That file is not a seat-invitation backup (kind/version mismatch).");
  }
  const checksum = crypto.createHash("sha256").update(canonical(parsed.tables), "utf8").digest("hex");
  if (checksum !== parsed.checksum) {
    throw new Error("Backup checksum mismatch — the file is corrupt or was edited. Refusing to restore.");
  }
  return parsed;
}

export interface RestoreReport {
  restored: Record<string, number>;
  verified: boolean;
  mismatches: string[];
}

/**
 * Restore a backup into the CURRENT database (the caller points
 * DATABASE_PATH / DATABASE_URL at the scratch target first).
 * Deletes existing rows table by table (children first), inserts
 * the backup rows, then verifies counts + checksums. Refuses to
 * run when the target already holds events, unless `force` is set —
 * restoring over live data by accident is the failure this guards.
 */
export async function restoreDatabase(file: BackupFile, opts?: { force?: boolean }): Promise<RestoreReport> {
  // A restore target is a scratch database: it may be a fresh empty
  // file, so migrate it first. This is an explicit operator path,
  // not the request path — getDb() fails fast on an unmigrated
  // database. On an already-migrated target this is a no-op.
  await migrateDatabase();
  const db = await getDb();
  if (!opts?.force) {
    const existing = rows<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM events`).all(),
    )[0]?.n ?? 0;
    if (existing > 0) {
      throw new Error(
        "Refusing to restore into a database that already holds events — point DATABASE_PATH at an empty scratch database, or pass force to overwrite it.",
      );
    }
  }
  await withTransaction(async (tx) => {
    for (const table of [...BACKUP_TABLES].reverse()) {
      await tx.prepare(`DELETE FROM ${table}`).run();
    }
    for (const table of BACKUP_TABLES) {
      const found = file.tables[table] ?? [];
      for (const r of found) {
        const cols = Object.keys(r);
        if (cols.length === 0) continue;
        // Column names come from the backup file: allow only plain
        // identifiers, so a corrupt file can never inject SQL here
        // (the checksum check above already refuses edited files).
        for (const c of cols) {
          if (!/^[a-z_][a-z0-9_]*$/.test(c)) {
            throw new Error(`Backup column name refused: ${c}`);
          }
        }
        const placeholders = cols.map(() => "?").join(", ");
        await tx.prepare(
          `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`,
        ).run(...cols.map((c) => r[c] as unknown));
      }
    }
  });
  // Verify: re-dump the target and compare counts + checksum.
  const after = await dumpDatabase();
  const mismatches: string[] = [];
  for (const table of BACKUP_TABLES) {
    if (after.counts[table] !== file.counts[table]) {
      mismatches.push(`${table}: expected ${file.counts[table]} rows, got ${after.counts[table]}`);
    }
  }
  if (after.checksum !== file.checksum) mismatches.push("checksum mismatch after restore");
  return { restored: { ...file.counts }, verified: mismatches.length === 0, mismatches };
}
