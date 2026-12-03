/**
 * Data layer — TWO stores behind ONE synchronous repository interface.
 *
 * - Local dev (no DATABASE_URL): Node's built-in `node:sqlite`
 *   (`DatabaseSync`), exactly as before — a local file, WAL mode.
 * - Production (DATABASE_URL set): Postgres via the raw `pg` Pool,
 *   reached through the synchronous bridge in ./pg-bridge.ts
 *   (worker_threads + Atomics.wait). See that file for why a bridge
 *   exists at all and what it costs.
 *
 * STACK NOTE (read before changing this file):
 * The preferred stack was Next.js + Prisma + SQLite. Prisma could not be
 * used in this environment: its `@prisma/engines` postinstall downloads
 * native engine binaries, and that download is reset by the egress proxy
 * (ECONNRESET on every attempt, while curl to the same host works). The
 * engine package also failed an execution-risk check, so it must not be
 * run, imported, or pointed at. The production store is therefore raw
 * `pg` — no ORM, no native downloads — and the SQLite path stays for
 * local dev and tests.
 *
 * THE INTERFACE (what the ~80 call sites use — do not change it):
 * `getDb()` returns an adapter with `.prepare(sql)` returning
 * `{ run(...params) -> { changes }, get(...params) -> row|undefined,
 * all(...params) -> rows[] }`, plus `.exec(sql)`. All SQL in the
 * codebase is written once, in SQLite dialect; the pg adapter
 * translates it (see translateSqliteToPg). Services and routes never
 * see which store is behind them.
 *
 * DIALECT DIFFERENCES, and where each one is handled:
 * - `?` placeholders -> `$1, $2, ...` (translateSqliteToPg; verified:
 *   no `?` occurs inside a string literal in the codebase's SQL).
 * - `INSERT OR IGNORE INTO x ...` -> `INSERT INTO x ... ON CONFLICT
 *   DO NOTHING` (one call site, venues.ts). Same semantics: the PK
 *   conflict is ignored, everything else still errors.
 * - `BEGIN IMMEDIATE` -> `BEGIN` on a checked-out pool client
 *   (withTransaction, pg path). No nested withTransaction exists.
 * - Booleans stay INTEGER 0/1 columns (approved, general_open, vip)
 *   on BOTH stores, so params and reads behave identically.
 * - `COUNT(*)` returns int8 on pg: the bridge sets
 *   `pg.types.setTypeParser(20, parseInt)` so counts stay numbers.
 * - `PRAGMA table_info` does not exist on Postgres: the baseline
 *   column check in src/lib/migrations.ts queries
 *   information_schema.columns on the pg path instead.
 * - The DDL itself is shared verbatim: TEXT/INTEGER/REAL, REFERENCES,
 *   ON DELETE CASCADE, UNIQUE constraints are all valid Postgres.
 *   The atomicity anchors — UNIQUE(bookings.seat_id) and
 *   operation_id UNIQUE — are identical on both stores.
 *
 * CONCURRENCY (same guarantee, both stores):
 * - Conditional UPDATEs (the WHERE clause re-checks the state in the
 *   same statement) + the UNIQUE constraint on bookings.seat_id mean
 *   two concurrent attempts on one seat can never both succeed.
 * - On SQLite, `BEGIN IMMEDIATE` serialises writers. On Postgres the
 *   same code runs in a real transaction on one checked-out client;
 *   the conditional UPDATE is atomic there by itself.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { DEMO_LAYOUT, isLegacyLayout } from "./layout";
import {
  createSyncPgClient,
  resolvePgModulePath,
  type SyncPgClient,
} from "./pg-bridge";
// Circular by design: db.ts needs applyMigrations for the test-only
// adapter injection below, and migrations.ts needs openDb /
// withTransaction. Both modules use each other only inside functions,
// never at top-level evaluation, so the cycle is safe.
import { applyMigrations } from "./migrations";

/**
 * One prepared statement — the exact surface the call sites use.
 * Params are the values the codebase passes: strings, numbers, null.
 */
export interface Statement {
  run(...params: unknown[]): { changes: number };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
}

/** One connection (or one transaction): prepare + exec. */
export interface DbAdapter {
  readonly kind: "sqlite" | "pg";
  prepare(sql: string): Statement;
  exec(sql: string): void;
  close(): void;
}

export type Db = DbAdapter;

/** SQLite adapter: a thin wrapper over DatabaseSync, same behaviour. */
class SqliteAdapter implements DbAdapter {
  readonly kind = "sqlite" as const;
  constructor(private conn: DatabaseSync) {}

  prepare(sql: string): Statement {
    const stmt = this.conn.prepare(sql);
    const run = stmt.run.bind(stmt) as unknown as (
      ...p: unknown[]
    ) => { changes: number };
    const get = stmt.get.bind(stmt) as unknown as (
      ...p: unknown[]
    ) => unknown;
    const all = stmt.all.bind(stmt) as unknown as (
      ...p: unknown[]
    ) => unknown[];
    return {
      run: (...params: unknown[]) => ({ changes: run(...params).changes }),
      get: (...params: unknown[]) =>
        (get(...params) ?? undefined) as Record<string, unknown> | undefined,
      all: (...params: unknown[]) => all(...params) as Record<string, unknown>[],
    };
  }

  exec(sql: string): void {
    this.conn.exec(sql);
  }

  close(): void {
    this.conn.close();
  }
}

/**
 * Translate one SQLite-dialect statement to Postgres dialect.
 * Verified assumption: no `?` occurs inside a string literal in the
 * codebase's SQL (checked by grep), but the scanner skips single-quoted
 * literals anyway ('' is an escaped quote), so a literal 'what?' would
 * survive untouched.
 */
export function translateSqliteToPg(sql: string): string {
  let out = sql;
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(out)) {
    out =
      out.replace(/INSERT\s+OR\s+IGNORE\s+INTO/i, "INSERT INTO").trimEnd() +
      " ON CONFLICT DO NOTHING";
  }
  let result = "";
  let n = 0;
  let i = 0;
  while (i < out.length) {
    const ch = out[i];
    if (ch === "'") {
      result += ch;
      i++;
      while (i < out.length) {
        result += out[i];
        if (out[i] === "'") {
          if (out[i + 1] === "'") {
            result += "'";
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
    if (ch === "?") {
      n++;
      result += `$${n}`;
      i++;
      continue;
    }
    result += ch;
    i++;
  }
  return result;
}

/** Postgres adapter: translates SQL, runs it through the sync bridge. */
class PgAdapter implements DbAdapter {
  readonly kind = "pg" as const;
  constructor(
    private client: SyncPgClient,
    private txId: string | null = null,
  ) {}

  private runQuery(
    sql: string,
    params: unknown[],
  ): { rows: Record<string, unknown>[]; rowCount: number } {
    const translated = translateSqliteToPg(sql);
    return this.txId
      ? this.client.txQuery(this.txId, translated, params)
      : this.client.query(translated, params);
  }

  prepare(sql: string): Statement {
    return {
      run: (...params: unknown[]) => ({
        changes: this.runQuery(sql, params).rowCount,
      }),
      get: (...params: unknown[]) =>
        this.runQuery(sql, params).rows[0] as
          | Record<string, unknown>
          | undefined,
      all: (...params: unknown[]) =>
        this.runQuery(sql, params).rows as Record<string, unknown>[],
    };
  }

  exec(sql: string): void {
    if (/^\s*PRAGMA\b/i.test(sql)) {
      throw new Error("PRAGMA is SQLite-only and must never reach Postgres");
    }
    this.runQuery(sql, []);
  }

  /** Check a client out and BEGIN on it; the returned adapter is the tx. */
  beginTx(): PgAdapter {
    if (this.txId) throw new Error("Nested transactions are not supported");
    return new PgAdapter(this.client, this.client.begin());
  }

  commit(): void {
    if (!this.txId) throw new Error("commit() called outside a transaction");
    this.client.commit(this.txId);
  }

  rollback(): void {
    if (!this.txId) throw new Error("rollback() called outside a transaction");
    this.client.rollback(this.txId);
  }

  close(): void {
    // Only the root adapter owns the bridge; a tx adapter never closes it.
    if (!this.txId) this.client.close();
  }
}

/** Build a pg adapter from a bridge client (tests inject pg-mem here). */
export function createPgAdapter(client: SyncPgClient): DbAdapter {
  return new PgAdapter(client);
}

let sqliteAdapter: SqliteAdapter | null = null;
let pgAdapter: PgAdapter | null = null;
/**
 * TEST-ONLY override (see __setDbForTests). Never used by production
 * code paths: it swaps the singleton the service layer reads, so a
 * test can drive the real services against pg-mem.
 */
let testAdapter: DbAdapter | null = null;
/** The transaction adapter active inside withTransaction, if any. */
let currentTx: DbAdapter | null = null;

export function __setDbForTests(adapter: DbAdapter | null): void {
  testAdapter = adapter;
  if (adapter) {
    // A fresh adapter needs its schema: run the pending migrations
    // now. This is TEST setup, not the request path — production
    // never calls this function. A failing migration throws here,
    // loudly, instead of surfacing as a confusing error later.
    applyMigrations(adapter);
  }
}

function resolvePath(): string {
  const configured = process.env.DATABASE_PATH;
  const file = configured
    ? path.resolve(configured)
    : path.join(process.cwd(), "data", "seat-invitation.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

/**
 * Adapters whose schema has been verified as migrated, so the probe
 * below runs once per connection instead of on every getDb() call.
 * Keyed by adapter object: closing the connection (closeDb) drops
 * the entry with the adapter, so a reopened database is re-checked.
 */
const migratedAdapters = new WeakSet<DbAdapter>();

/**
 * Fail fast on an unmigrated database. A missing `schema_migrations`
 * or `events` table means `npm run db:migrate` has never run against
 * this database (or the connection points at the wrong database).
 * The error names the fix — the server must not silently create
 * schema inside the request path.
 */
function assertMigrated(adapter: DbAdapter): void {
  if (migratedAdapters.has(adapter)) return;
  let missing: string | null = null;
  for (const table of ["schema_migrations", "events"]) {
    try {
      adapter.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get();
    } catch {
      missing = table;
      break;
    }
  }
  if (missing) {
    throw new Error(
      `Database has not been migrated (missing table '${missing}'). ` +
        `Run 'npm run db:migrate' before starting the server ` +
        `(with the same DATABASE_URL / DATABASE_PATH as the server).`,
    );
  }
  migratedAdapters.add(adapter);
}

/**
 * Lazily open the database connection — and NOTHING else. Reads
 * DATABASE_URL / DATABASE_PATH on first use. DATABASE_URL set ->
 * Postgres; unset -> local SQLite file, exactly as before.
 *
 * No schema, no migrations, no repair, no seeding happen here: those
 * are explicit operator steps (`npm run db:migrate`,
 * `npm run db:seed-demo`, `npm run db:repair`). First open only
 * opens the connection. The migration runner (src/lib/migrations.ts)
 * and withTransaction() use this directly; services and routes use
 * getDb(), which adds the migrated check below.
 */
export function openDb(): DbAdapter {
  // Inside withTransaction, every nested service call must use the
  // transaction's connection — not the pool — or the atomicity is lost
  // (on SQLite this was invisible: one connection anyway).
  if (currentTx) return currentTx;
  if (testAdapter) return testAdapter;
  if (process.env.DATABASE_URL) {
    if (!pgAdapter) {
      // Ping timeout is tunable for slow cold starts (see the COLD
      // START note in pg-bridge.ts); an unset or invalid value keeps
      // the 30s default.
      const pingTimeoutMs = Number(process.env.PG_BRIDGE_PING_TIMEOUT_MS);
      pgAdapter = new PgAdapter(
        createSyncPgClient(
          {
            mode: "pg",
            connectionString: process.env.DATABASE_URL,
            pgModulePath: resolvePgModulePath(),
          },
          {
            pingTimeoutMs:
              Number.isFinite(pingTimeoutMs) && pingTimeoutMs > 0
                ? pingTimeoutMs
                : undefined,
          },
        ),
      );
    }
    return pgAdapter;
  }
  if (!sqliteAdapter) {
    const file = resolvePath();
    const instance = new DatabaseSync(file);
    // WAL lets readers proceed while one writer holds the lock; busy_timeout
    // makes concurrent writers queue instead of failing with SQLITE_BUSY.
    instance.exec("PRAGMA journal_mode = WAL;");
    instance.exec("PRAGMA foreign_keys = ON;");
    instance.exec("PRAGMA busy_timeout = 5000;");
    sqliteAdapter = new SqliteAdapter(instance);
  }
  return sqliteAdapter;
}

/**
 * The checked handle every service and route uses: the open
 * connection, failing fast when the database has not been migrated.
 */
export function getDb(): DbAdapter {
  if (currentTx) return currentTx;
  const adapter = openDb();
  assertMigrated(adapter);
  return adapter;
}

/**
 * Repair v1 hall layouts (v1.1 — the map-overlap fix).
 *
 * Shady's laptop already has an event whose tables carry v1's broken
 * coordinates (long tables at x=5 / x=95, overlapping the round columns).
 * Shipping new code alone would leave his hall broken, so this repair
 * re-applies the corrected DEMO_LAYOUT coordinates — matched by table
 * label, inside one transaction. It NO LONGER runs automatically on
 * first database open (migrations round, 2026-12-03): run it explicitly
 * with `npm run db:repair`. Any database opened since v1.1 was already
 * repaired by the old automatic run, so this is a manual backstop now.
 *
 * SAFE BY DESIGN:
 * - Only events whose tables match the exact v1 signature are touched
 *   (`isLegacyLayout` in layout.ts: 10 tables, long T-09 at x=5 and
 *   long T-10 at x=95). Events with a custom layout are never changed.
 * - Only the tables' x/y change. Seats, guests, bookings and check-ins
 *   are attached to table ids, so nothing is lost — a guest who already
 *   booked keeps their exact seat; only where the table is DRAWN moves.
 * - Idempotent: after the repair the signature no longer matches, so
 *   running it again changes nothing.
 *
 * Returns the ids of the events that were repaired (empty = nothing to do).
 * The same function is exposed as `npm run db:repair` for a manual run.
 */
export function repairLegacyHallLayouts(): string[] {
  const conn = getDb();
  const eventIds = rows<{ id: string }>(
    conn.prepare("SELECT id FROM events").all(),
  ).map((e) => e.id);
  const repaired: string[] = [];
  for (const eventId of eventIds) {
    const tables = rows<{ label: string; kind: string; x: number; y: number }>(
      conn
        .prepare("SELECT label, kind, x, y FROM tables WHERE event_id = ?")
        .all(eventId),
    );
    if (!isLegacyLayout(tables)) continue;
    withTransaction((tx) => {
      const update = tx.prepare(
        "UPDATE tables SET x = ?, y = ? WHERE event_id = ? AND label = ?",
      );
      for (const spec of DEMO_LAYOUT) {
        update.run(spec.x, spec.y, eventId, spec.label);
      }
    });
    repaired.push(eventId);
  }
  return repaired;
}

/** Close the shared connection (tests / scripts). */
export function closeDb(): void {
  if (testAdapter) {
    try {
      testAdapter.close();
    } catch {
      /* already closed */
    }
    testAdapter = null;
  }
  if (pgAdapter) {
    try {
      pgAdapter.close();
    } catch {
      /* already closed */
    }
    pgAdapter = null;
  }
  if (sqliteAdapter) {
    try {
      sqliteAdapter.close();
    } catch {
      /* already closed */
    }
    sqliteAdapter = null;
  }
  currentTx = null;
}

/**
 * Run `fn` inside a single database transaction.
 *
 * BEST PRACTICE (atomic booking): a transaction ALONE does not prevent
 * the race — two requests can both read "free" before either writes.
 * The real guard is the conditional UPDATEs in booking.ts (the check
 * and the write are one statement) plus the UNIQUE constraint on
 * bookings.seat_id. The transaction's job is narrower: it makes the
 * whole hold->confirm sequence atomic (all seats book together, or
 * nothing does) and serialises writers.
 *
 * - SQLite: `BEGIN IMMEDIATE` takes the write lock up front, so the
 *   whole read-check-write sequence inside `fn` is serialised — no
 *   other writer can interleave, even across separate processes.
 * - Postgres: the worker checks a client out of the pool and runs
 *   BEGIN on it; every statement inside `fn` runs on that same
 *   client (getDb() returns the tx adapter while it is active — that
 *   is what makes the nested getGuestById() call in checkin.ts land
 *   inside the transaction instead of on a pool connection).
 *   COMMIT releases the client; any throw rolls back and releases.
 *
 * Nested withTransaction does not exist in the codebase and is refused
 * explicitly instead of failing with a cryptic driver error.
 */
export function withTransaction<T>(fn: (tx: DbAdapter) => T): T {
  if (currentTx) {
    throw new Error("Nested transactions are not supported");
  }
  const adapter = openDb();
  if (adapter.kind === "sqlite") {
    currentTx = adapter;
    adapter.exec("BEGIN IMMEDIATE");
    try {
      const result = fn(adapter);
      adapter.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        adapter.exec("ROLLBACK");
      } catch {
        /* already rolled back */
      }
      throw err;
    } finally {
      currentTx = null;
    }
  }
  const pg = adapter as PgAdapter;
  const tx = pg.beginTx();
  currentTx = tx;
  try {
    const result = fn(tx);
    tx.commit();
    return result;
  } catch (err) {
    try {
      tx.rollback();
    } catch {
      /* already rolled back */
    }
    throw err;
  } finally {
    currentTx = null;
  }
}

/** Row helpers — DatabaseSync returns `null prototype` objects; normalise them. */
export function row<T>(value: unknown): T | undefined {
  if (!value) return undefined;
  return { ...(value as Record<string, unknown>) } as T;
}

export function rows<T>(values: unknown[]): T[] {
  return values.map((v) => ({ ...(v as Record<string, unknown>) })) as T[];
}

/** ISO timestamp (UTC) for storage. */
export function nowIso(): string {
  return new Date().toISOString();
}
