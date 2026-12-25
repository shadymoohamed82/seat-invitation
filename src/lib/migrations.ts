/**
 * Formal migration system (proposal 4, option A — v2.8 baseline). 
 * Versioned migration files + a `schema_migrations` table. Migrations run EXPLICITLY (`npm run db:migrate`, CI, or a deploy step) — NEVER
 * at request time and never on first database open. `getDb()` fails fast on an unmigrated database instead (see src/lib/db.ts).
 *  Rules (Shady's binding clarifications, 2026-12-03):
 * - Numbered files: `migrations/NNN-name.sql`, SQLite dialect, applied in numeric order, one transaction each. 001 is reserved for host
 * accounts (Phase 3), 002 for rate-limit counters (parallel agent). - A migration file is immutable once shipped: the runner records a
 * SHA-256 checksum with each applied version and refuses to run when a file's checksum drifts.
 * - 000-baseline is special: on a database that already has the full v2.8 schema (every pre-migration database), the runner verifies
 * the schema matches and records 000 as applied WITHOUT executing any DDL. On a fresh database it executes the file, then adds the
 * post-v1.1 columns (the old migrateColumns list) exactly as the old first-open code did — so the resulting schema is
 * byte-identical to a fresh database created by the old getDb(). See tests/fixtures/v28-schema-sqlite.txt.
 * - A failed migration stops the run at that version; its transaction rolls back and `schema_migrations` is unchanged for it, so the
 * database keeps serving reads. - TWO CONCURRENT RUNS (Wave 5, P1-10): the runner holds a
 * database-level lock while applying each migration, so two deploy/migrate processes racing the same database can never
 * apply one migration twice. Postgres takes a transaction-scoped advisory lock (pg_advisory_xact_lock) at the start of each
 * migration's transaction and re-reads `schema_migrations` INSIDE that transaction — the second runner blocks on the lock, then
 * sees the version already recorded and skips it. SQLite needs no advisory call: withTransaction takes BEGIN IMMEDIATE (and the
 * process-wide queue serialises in-process runs), so the same re-read inside the transaction closes the race there; a second
 * PROCESS on the same SQLite file waits on the file lock (busy timeout) and then skips. pg-mem (tests) has no advisory-lock
 * functions at all — the acquire is skipped there and only there (see acquireMigrationLock); pg-mem is a single in-memory
 * database with no concurrent deployer, so there is nothing to serialise.
 *  This module is the single implementation: `scripts/db-migrate.ts`
 * is a thin CLI over it, and the test setup (tests/setup.ts, tests/vitest.setup.ts) calls it so every test database is migrated
 * before any service touches it. 
 * Precondition: the adapter passed in must be the adapter openDb()/getDb() currently returns (the process singleton, or the
 * test adapter installed by __setDbForTests). Transactions go through withTransaction(), which resolves the adapter the same way.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { openDb, withTransaction, type DbAdapter } from "./db";

/** Project-root `migrations/` directory (all entry points run from the root). */
export const MIGRATIONS_DIR = path.join(process.cwd(), "migrations");

/** Error thrown by the runner. `version` names the migration that failed. */
export class MigrationError extends Error {
  readonly version: string;
  constructor(version: string, message: string) {
    super(`migration ${version}: ${message}`);
    this.name = "MigrationError";
    this.version = version;
  }
}

export interface MigrationFile {
  /** "000", "003", ... — zero-padded, compared numerically. */
  version: string;
  /** File name, e.g. "000-baseline.sql". */
  name: string;
  path: string;
  sql: string;
  /** SHA-256 of the file bytes, recorded on apply and checked on re-run. */
  checksum: string;
}

export interface MigrationReport {
  /** Versions applied by this run, in order. */
  applied: string[];
  /** Versions recorded without executing DDL (the 000 upgrade path). */
  skipped: string[];
  /** Versions already recorded with a matching checksum. */
  alreadyApplied: string[];
}

const MIGRATION_FILE_RE = /^(\d+)-(.+)\.sql$/;

/**
 * Split one migration file into executable statements. Splits on `;`
 * outside single-quoted strings ('' is an escaped quote) and `--`
 * line comments; drops empty statements and comment-only text.
 * Migration SQL must not contain `;` inside a string literal that
 * this scanner would misread — none of the shipped files do.
 */
export function splitSql(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let i = 0;
  // CREATE TRIGGER bodies contain semicolons between BEGIN and END;
  // they must not split. beginDepth counts BEGIN/CASE openers seen
  // in the current statement (only tracked for trigger statements,
  // where a bare BEGIN is the body opener, not a transaction).
  let beginDepth = 0;
  const push = () => {
    const stmt = current.trim();
    if (stmt) statements.push(stmt);
    current = "";
    beginDepth = 0;
  };
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    // Line comment: dropped (as before).
    if (ch === "-" && next === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    // Block comment: dropped; a `;` inside it must not split
    // (DB slice C: the old splitter cut /* a; b */ in half).
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i = Math.min(i + 2, sql.length);
      current += " ";
      continue;
    }
    // Quoted literal / identifier: copied verbatim, `;` inside is data.
    if (ch === "'" || ch === '"') {
      current += ch;
      i++;
      while (i < sql.length) {
        current += sql[i];
        if (sql[i] === ch) {
          if (sql[i + 1] === ch) {
            current += ch;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    // Dollar-quoted body ($tag$ ... $tag$): copied verbatim.
    if (ch === "$") {
      const tag = /^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/.exec(sql.slice(i))?.[0];
      if (tag) {
        const close = sql.indexOf(tag, i + tag.length);
        const endAt = close === -1 ? sql.length : close + tag.length;
        current += sql.slice(i, endAt);
        i = endAt;
        continue;
      }
    }
    if (ch === ";") {
      if (beginDepth > 0) {
        current += ch;
        i++;
        continue;
      }
      push();
      i++;
      continue;
    }
    // Track trigger-body nesting by whole words.
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const word = sql.slice(i, j).toUpperCase();
      if (/^\s*CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(current + word) || beginDepth > 0) {
        if (word === "BEGIN" || word === "CASE") beginDepth++;
        else if (word === "END" && beginDepth > 0) beginDepth--;
      }
      current += sql.slice(i, j);
      i = j;
      continue;
    }
    current += ch;
    i++;
  }
  push();
  return statements;
}

function checksumOf(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

/** All `NNN-name.sql` files in a directory, in numeric order. */
export function listMigrationFiles(dir: string): MigrationFile[] {
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter((f) => MIGRATION_FILE_RE.test(f));
  const seen = new Map<string, string>();
  for (const name of names) {
    const version = name.split("-")[0];
    const prior = seen.get(version);
    if (prior) {
      throw new Error(
        `duplicate migration version ${version}: ${prior} and ${name} — renumber one of them; two files with one version can never both record in schema_migrations.`,
      );
    }
    seen.set(version, name);
  }
  return names
    .sort((a, b) => {
      const av = Number(a.split("-")[0]);
      const bv = Number(b.split("-")[0]);
      return av === bv ? a.localeCompare(b) : av - bv;
    })
    .map((name) => {
      const filePath = path.join(dir, name);
      const sql = fs.readFileSync(filePath, "utf8");
      return {
        version: name.split("-")[0],
        name,
        path: filePath,
        sql,
        checksum: checksumOf(sql),
      };
    });
}

async function ensureMigrationsTable(adapter: DbAdapter): Promise<void> {
  // Probe first, CREATE only when missing: pg-mem cannot parse
  // `CREATE TABLE IF NOT EXISTS` with inline constraints when the
  // table already exists (it throws "Not supported" on the unread
  // constraint AST nodes), and probing first is the codebase's
  // established idempotency style (see ensureBaselineColumns).
  if ((await getTableColumns(adapter, "schema_migrations")).length > 0) return;
  try {
    await adapter.exec(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TEXT NOT NULL
      )`,
    );
  } catch (err) {
    // Two runners on a FRESH database can both pass the probe;
    // CREATE TABLE IF NOT EXISTS is not atomic on Postgres (the
    // loser can get a duplicate-key error from the catalog) or
    // SQLite (table already exists). If the table now exists, the
    // other runner won and this run proceeds; anything else is real.
    if ((await getTableColumns(adapter, "schema_migrations")).length === 0) throw err;
  }
}

/** version -> checksum for every applied migration ({} when the table is absent). */
export async function readAppliedVersions(adapter: DbAdapter): Promise<Map<string, string>> {
  const applied = new Map<string, string>();
  try {
    const rows = (await adapter
      .prepare(`SELECT version, checksum FROM schema_migrations ORDER BY version`)
      .all()) as Array<{ version: string; checksum: string }>;
    for (const r of rows) applied.set(String(r.version), String(r.checksum));
  } catch {
    // No schema_migrations table yet — a pre-migration database.
    return applied;
  }
  return applied;
}

/** Column names of a table, in order ([] when the table does not exist). */
export async function getTableColumns(adapter: DbAdapter, table: string): Promise<string[]> {
  if (adapter.kind === "sqlite") {
    const cols = await adapter.prepare(`PRAGMA table_info(${table})`).all() as Array<{
      name: string;
    }>;
    return cols.map((c) => c.name);
  }
  // Table name comes from the fixed lists in this file, never user input.
  const cols = (await adapter
    .prepare(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = ?
       ORDER BY ordinal_position`,
    )
    .all(table)) as Array<{ column_name: string }>;
  return cols.map((c) => c.column_name);
}

/**
 * Columns added after a database was first created (moved verbatim
 * from the old migrateColumns() in src/lib/db.ts — same order, same
 * DDL). The runner applies them after 000-baseline on a fresh
 * database, and as a repair on a pre-migration database whose schema
 * predates a column. Idempotent: each column is added only when it
 * is missing.
 */
export const BASELINE_COLUMNS: Array<{ table: string; column: string; ddl: string }> = [
  { table: "venues", column: "layout", ddl: "TEXT NOT NULL DEFAULT 'round'" },
  { table: "venues", column: "layout_json", ddl: "TEXT" },
  { table: "venues", column: "is_custom", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "events", column: "meal_options_ar", ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: "events", column: "invite_text", ddl: "TEXT" },
  { table: "events", column: "theme_override", ddl: "TEXT" },
  { table: "events", column: "host_secret_hash", ddl: "TEXT" },
  { table: "events", column: "door_pin", ddl: "TEXT" },
  { table: "events", column: "recovery_hash", ddl: "TEXT" },
  { table: "events", column: "deputy_name", ddl: "TEXT" },
  { table: "events", column: "deputy_secret_hash", ddl: "TEXT" },
  { table: "events", column: "numbers_deadline", ddl: "TEXT" },
  { table: "events", column: "pick_mode", ddl: "TEXT NOT NULL DEFAULT 'instant'" },
  { table: "events", column: "approval_expectation", ddl: "TEXT" },
  { table: "events", column: "general_link_opens", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "events", column: "auto_approve_clean", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "seat_hold_requests", column: "decision_reason", ddl: "TEXT" },
  { table: "guests", column: "access_request", ddl: "TEXT" },
  { table: "tables", column: "accessible", ddl: "INTEGER NOT NULL DEFAULT 0" },
  { table: "tables", column: "display_name", ddl: "TEXT" },
  { table: "venues", column: "hall_type", ddl: "TEXT" },
  { table: "venues", column: "features_json", ddl: "TEXT" },
  { table: "guests", column: "phone", ddl: "TEXT" },
  { table: "guests", column: "group_name", ddl: "TEXT" },
  { table: "guests", column: "answers", ddl: "TEXT" },
  { table: "tables", column: "scale", ddl: "REAL" },
  { table: "tables", column: "h_pct", ddl: "REAL" },
  { table: "tables", column: "orient", ddl: "TEXT" },
];

export async function ensureBaselineColumns(adapter: DbAdapter): Promise<void> {
  // One column-list read per table, not per column (hard-b).
  const known = new Map<string, Set<string>>();
  for (const { table, column, ddl } of BASELINE_COLUMNS) {
    let cols = known.get(table);
    if (!cols) {
      cols = new Set(await getTableColumns(adapter, table));
      known.set(table, cols);
    }
    if (!cols.has(column)) {
      await adapter.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
      cols.add(column);
    }
  }
}

/**
 * The full v2.8 column list per table, in order — the contract the
 * 000 upgrade check verifies. Derived from tests/fixtures/
 * v28-schema-sqlite.txt (a fresh database built by the old getDb()).
 * `rate_limit_hits` is NOT here: migration 006 dropped the dead
 * table, so a post-006 database has no such table — and a
 * pre-migration database that still has it passes anyway, because
 * this check only verifies the listed tables (an extra table is not
 * a mismatch).
 */
export const BASELINE_TABLE_COLUMNS: Record<string, string[]> = {
  venues: ["id", "name", "city", "capacity", "photo", "tagline", "theme", "layout", "layout_json", "is_custom", "hall_type", "features_json"],
  events: ["id", "name", "date", "venue_id", "link_mode", "general_open", "seat_cap", "meal_options", "meal_options_ar", "invite_text", "theme_override", "host_secret_hash", "custom_questions", "status", "created_at", "door_pin", "recovery_hash", "deputy_name", "deputy_secret_hash", "numbers_deadline", "pick_mode", "approval_expectation", "general_link_opens", "auto_approve_clean"],
  tables: ["id", "event_id", "label", "kind", "x", "y", "vip", "scale", "h_pct", "orient", "accessible", "display_name"],
  seats: ["id", "table_id", "event_id", "label", "status", "held_by_guest_id", "hold_expires_at", "booked_by_guest_id"],
  guests: ["id", "event_id", "name", "party_size", "token", "entry_code", "status", "meal", "note", "mode", "source", "approved", "reminder_sent_at", "checked_in_at", "phone", "group_name", "answers", "created_at", "access_request"],
  bookings: ["id", "guest_id", "seat_id", "meal", "created_at"],
  checkin_events: ["id", "guest_id", "operation_id", "scanned_at", "received_at", "device_label"],
  keep_apart: ["id", "event_id", "guest_a_id", "guest_b_id"],
  guest_link_resends: ["id", "event_id", "guest_id", "method", "requested_at"],
  deleted_events: ["event_id", "event_name", "deleted_at"],
  deleted_event_invites: ["token", "event_id", "event_name", "deleted_at"],
  deleted_guests: ["token", "event_id", "event_name", "guest_name", "snapshot", "deleted_at"],
  audit_log: ["id", "event_id", "action", "actor", "detail", "created_at"],
  seating_rules: ["id", "event_id", "kind", "guest_a_id", "guest_b_id", "note", "created_at"],
  seat_hold_requests: ["id", "event_id", "guest_id", "seat_id", "status", "created_at", "decided_at", "decision_reason"],
};

/**
 * Columns added by migrations AFTER the v2.8 baseline (001 adds
 * owner_account_id to events). verifyBaselineSchema asks "does this
 * database hold the v2.8 baseline?" — a database that already ran a
 * later migration still holds it, so those columns are not "extra"
 * here. A column that is neither baseline nor post-baseline still
 * fails the check (an unknown schema is not a v2.8 database).
 */
export const POST_BASELINE_COLUMNS: Record<string, string[]> = {
  events: [
    "owner_account_id",
    // 013 adds door_mode ('qr' | 'name-list').
    "door_mode",
    // 014 adds deadline_disposition ('decline' | 'approve-clean').
    "deadline_disposition",
    // 016 adds event_type (the preset label; NULL = unspecified).
    // NOTE (M1): event_type goes here, NOT in
    // BASELINE_TABLE_COLUMNS — the baseline is the v2.8 contract the
    // 000-upgrade check verifies against a pre-migration database,
    // which has no event_type column; listing it there would make
    // every genuine v2.8 database fail the baseline check. The
    // nullable venue_id needs no entry at all: the check compares
    // column NAMES, and the name is unchanged.
    "event_type",
    // 023 adds published_at (access-control slice 0; NULL = draft
    // or not-yet-grandfathered — see migrations/023 header).
    "published_at",
    // 024 adds cancelled_at (access-control slice 3; NULL = not
    // cancelled — see migrations/024 header).
    "cancelled_at",
    // 028 adds the hall pin (Wave 3 Slice 3; NULL = not created
    // from a saved hall — see migrations/028 header).
    "hall_id",
    "hall_setup_version_id",
    // 032 adds walkin_policy (Wave 4 Slice 4).
    "walkin_policy",
    // 035 adds workspace_id (team foundation; NULL = personal).
    "workspace_id",
    // 036 adds door_credential_hash (close-round security A).
    "door_credential_hash",
    // 037 adds link_lifetime_grandfathered (market2 slice A).
    "link_lifetime_grandfathered",
    // 043 adds hall_sections (E11 separated halls; NULL = one hall).
    "hall_sections",
    // 054 adds studio_operation_key (studio publish idempotency;
    // NULL = not created from a Studio draft operation).
    "studio_operation_key",
  ],
  // 043 adds tables.section_id (which separated hall a table is
  // in); 046 adds tables.straight (straight row, no arc sag).
  tables: ["section_id", "straight"],
  // 007 adds is_vip; 020 adds is_sample (demo sample guests).
  // +052 derived guest credentials (hashes + version counters).
  guests: ["section_id", "is_vip", "is_sample", "is_walkin", "walkin_operation_id", "waitlist_at", "invite_sent_at", "link_opened_at", "link_last_opened_at", "link_open_count", "reminder_count", "token_hash", "entry_code_hash", "token_version", "code_version", "pepper_id", "entry_code_prefix", "import_operation_key"], // +032 walk-in/waitlist, +033 HN1 chase, +053 import operation key
  // 010 adds bookings.event_id (nullable, backfilled from the seat).
  bookings: ["event_id"],
  // 013 adds checkin_events.method (how the guest entered).
  checkin_events: ["method"],
  // 038 adds audit_log.account_id (account-level audit rows, 9.10).
  audit_log: ["account_id"],
};

/**
 * The advisory-lock key serialising concurrent migration runs on
 * Postgres (P1-10). An arbitrary 32-bit key in this product's
 * namespace; it only ever meets itself. Transaction-scoped
 * (pg_advisory_xact_lock), so the lock dies with the migration's
 * transaction — it can never leak across a pooled connection, and a
 * failed migration releases it by rolling back.
 */
export const MIGRATION_ADVISORY_LOCK_KEY = 727271;

/**
 * Take the migration lock for this migration's transaction (P1-10).
 * Postgres only; SQLite serialises via BEGIN IMMEDIATE instead.
 *
 * - `SET LOCAL lock_timeout` first: a runner that cannot get the
 *   lock in 30s fails loudly ("another migration is already
 *   running") instead of hanging a deploy forever.
 * - The blocking `pg_advisory_xact_lock` then waits for any other
 *   runner's transaction on the same key. The caller MUST re-read
 *   `schema_migrations` after this returns — the waiter finds the
 *   version already recorded and skips it (exactly-once).
 * - pg-mem (tests) has no advisory-lock functions: the "function
 *   does not exist" error is swallowed and only that one. Real
 *   Postgres always has the function, so any other error (including
 *   a lock timeout) propagates and fails the migration loudly.
 */
async function acquireMigrationLock(tx: DbAdapter, version: string): Promise<void> {
  if (tx.kind !== "pg") return;
  await tx.exec(`SET LOCAL lock_timeout = '30s'`);
  try {
    await tx.exec(`SELECT pg_advisory_xact_lock(${MIGRATION_ADVISORY_LOCK_KEY})`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/function pg_advisory_xact_lock\(integer\) does not exist/i.test(message)) {
      // Emulated store (pg-mem): no advisory locks, and no
      // concurrent deployer to serialise against. Proceed unlocked.
      return;
    }
    if (/lock timeout/i.test(message)) {
      throw new MigrationError(
        version,
        `another migration is already running (advisory lock not acquired within 30s) — wait for it to finish, then run db:migrate again.`,
      );
    }
    throw err;
  }
}

/** Does this database already hold the complete v2.8 baseline schema? */
export async function verifyBaselineSchema(adapter: DbAdapter): Promise<{ ok: boolean; missing: string[] }> {
  const missing: string[] = [];
  for (const [table, expected] of Object.entries(BASELINE_TABLE_COLUMNS)) {
    const actual = await getTableColumns(adapter, table);
    if (actual.length === 0) {
      missing.push(`${table} (table missing)`);
      continue;
    }
    // Set-equality, NOT order: a database that gained its columns by
    // ALTER (the old first-open path, or this runner's repair step)
    // has them appended at the end, while a fresh database has them
    // in CREATE TABLE order. Column order is irrelevant to behaviour;
    // the fresh-install byte-equivalence is proved separately by the
    // fixture test (tests/migrations.test.ts), not by this check.
    const absent = expected.filter((c) => !actual.includes(c));
    const allowedExtra = POST_BASELINE_COLUMNS[table] ?? [];
    const extra = actual.filter((c) => !expected.includes(c) && !allowedExtra.includes(c));
    if (absent.length > 0 || extra.length > 0) {
      missing.push(
        `${table} (columns differ${absent.length ? `, missing: ${absent.join(", ")}` : ""}${extra.length ? `, extra: ${extra.join(", ")}` : ""})`,
      );
    }
  }
  return { ok: missing.length === 0, missing };
}

async function recordApplied(tx: DbAdapter, file: MigrationFile): Promise<void> {
  await tx.prepare(
    `INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, ?, ?)`,
  ).run(file.version, file.checksum, new Date().toISOString());
}

/**
 * Apply every pending migration in `dir` (default: the project
 * `migrations/` directory), in order, one transaction each.
 * Stops at the first failure and throws a MigrationError naming the
 * version; that migration's transaction rolls back, so the database
 * keeps serving reads and `schema_migrations` is unchanged for it.
 *
 * CONCURRENCY (P1-10): the already-applied check happens INSIDE
 * each migration's locked transaction, not before the loop — a
 * runner that waited on the lock re-reads and skips a version the
 * other runner just recorded, so a migration records exactly once
 * no matter how many runners race it.
 */
export async function applyMigrations(
  adapter: DbAdapter,
  opts?: { migrationsDir?: string },
): Promise<MigrationReport> {
  const dir = opts?.migrationsDir ?? MIGRATIONS_DIR;
  const files = listMigrationFiles(dir);
  await ensureMigrationsTable(adapter);
  const report: MigrationReport = { applied: [], skipped: [], alreadyApplied: [] };
  // Hard-b: snapshot first — verify all checksums before any pending DDL;
  // applied versions skip without a locked tx; pending keep exactly-once path.
  const snapshot = await readAppliedVersions(adapter);
  const checksumError = (file: MigrationFile, recorded: string) =>
    new MigrationError(
      file.version,
      `checksum mismatch — ${file.name} changed after it was applied (recorded ${recorded.slice(0, 12)}…, now ${file.checksum.slice(0, 12)}…). A shipped migration is immutable; write a new numbered migration instead.`,
    );
  for (const file of files) {
    const recorded = snapshot.get(file.version);
    if (recorded !== undefined && recorded !== file.checksum) {
      throw checksumError(file, recorded);
    }
  }
  for (const file of files) {
    if (snapshot.has(file.version)) {
      report.alreadyApplied.push(file.version);
      continue;
    }
    // The outcome is the transaction callback's RETURN value, not a
    // variable assigned inside it: TypeScript cannot track an
    // assignment made inside a callback, so a `let outcome` read
    // after the call narrows to `never` (TS2339 on
    // report[outcome].push). Returning it keeps the type exact.
    let outcome: "applied" | "skipped" | "alreadyApplied";
    try {
      outcome = await withTransaction(async (tx) => {
        // Lock first, then re-read: the read must see what the
        // lock holder committed, not what this runner saw before
        // the loop (or before it started waiting).
        await acquireMigrationLock(tx, file.version);
        const previous = (await readAppliedVersions(tx)).get(file.version);
        if (previous !== undefined) {
          if (previous !== file.checksum) throw checksumError(file, previous);
          return "alreadyApplied";
        }
        if (file.version === "000") {
          // Upgrade path: a pre-migration v2.8 database already has
          // this schema. Verify it matches, then record 000 without
          // executing any DDL (zero DDL, zero data touched).
          if ((await verifyBaselineSchema(tx)).ok) {
            await recordApplied(tx, file);
            return "skipped";
          }
        }
        for (const stmt of splitSql(file.sql)) {
          // Idempotent ADD COLUMN: a database where an earlier run
          // added the column but died before recording the version
          // (or the column arrived via a repair path) must re-run
          // cleanly instead of failing on "duplicate column" forever.
          const addCol = /^ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)/i.exec(stmt.trim());
          if (addCol && (await getTableColumns(tx, addCol[1])).includes(addCol[2])) continue;
          await tx.exec(stmt);
        }
        if (file.version === "000") {
          await ensureBaselineColumns(tx);
          const check = await verifyBaselineSchema(tx);
          if (!check.ok) {
            throw new MigrationError(
              file.version,
              `baseline did not produce the v2.8 schema: ${check.missing.join("; ")}`,
            );
          }
        }
        await recordApplied(tx, file);
        return "applied";
      });
    } catch (err) {
      if (err instanceof MigrationError) throw err;
      throw new MigrationError(
        file.version,
        `failed to apply ${file.name}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    report[outcome].push(file.version);
  }
  return report;
}

/**
 * Open the current database (DATABASE_URL / DATABASE_PATH, via
 * openDb) and apply every pending migration. The CLI entry point
 * (`npm run db:migrate`) and the test setup both use this.
 */
export async function migrateDatabase(opts?: { migrationsDir?: string }): Promise<MigrationReport> {
  return applyMigrations(await openDb(), opts);
}
