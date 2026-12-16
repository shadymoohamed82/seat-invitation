/**
 * Data layer — TWO stores behind ONE asynchronous repository interface
 * (architecture round, backend wave Phase 2 — the full async rewrite).
 *
 * - Local dev (no DATABASE_URL): Node's built-in `node:sqlite`
 *   (`DatabaseSync`), exactly as before — a local file, WAL mode.
 *   The adapter is async in shape but each statement still executes
 *   synchronously under the hood (a DatabaseSync call runs to
 *   completion before the promise is returned), so one statement is
 *   still atomic and the local behaviour is unchanged.
 * - Production (DATABASE_URL set): the raw `pg` Pool, used DIRECTLY —
 *   no worker thread, no `Atomics.wait`. The old sync bridge
 *   (src/lib/pg-bridge.ts, deleted in this phase) blocked the main
 *   thread for the whole round trip of every query, so one server
 *   instance handled database work strictly serially and a starved
 *   worker thread could fail the whole suite (the v2.5.1 flakes).
 *   With a real Pool, concurrent requests run concurrent queries on
 *   different pooled connections; a slow query blocks only its own
 *   request, never the event loop.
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
 * THE INTERFACE (what the call sites use):
 * `getDb()` returns a Promise of an adapter with `.prepare(sql)`
 * returning `{ run(...params) -> Promise<{ changes }>,
 * get(...params) -> Promise<row|undefined>, all(...params) ->
 * Promise<rows[]> }`, plus `.exec(sql) -> Promise<void>`. All SQL in
 * the codebase is written once, in SQLite dialect; the pg adapter
 * translates it (see translateSqliteToPg). Services and routes never
 * see which store is behind them. `prepare()` itself is synchronous
 * (it only builds the statement object); the query runs in run/get/all.
 *
 * TRANSACTIONS + CONCURRENCY:
 * - `withTransaction(fn)` runs `fn` with the transaction's adapter
 *   bound by AsyncLocalStorage, so nested service calls inside `fn`
 *   (which call getDb()) land on the same connection/client instead
 *   of the pool — that is what makes the hold->confirm sequence
 *   atomic. A nested withTransaction is refused explicitly.
 * - Postgres: one client is checked out of the pool for the whole
 *   transaction; concurrent transactions each get their own client,
 *   so concurrent requests no longer fail each other.
 * - SQLite: one connection, so transactions are serialised through a
 *   promise-chain mutex (BEGIN IMMEDIATE would otherwise throw
 *   "cannot start a transaction within a transaction" when two
 *   requests interleave at an await). The mutex preserves the old
 *   sync behaviour: writers queue, readers proceed (WAL).
 * - The atomicity anchors are unchanged: conditional UPDATEs (the
 *   WHERE clause re-checks the state in the same statement) + the
 *   UNIQUE constraint on bookings.seat_id mean two concurrent
 *   attempts on one seat can never both succeed, on either store.
 *
 * POOL SIZING (serverless): `max: 2` connections per instance —
 * a cold start must not open a fan of connections against Neon, and
 * the workload is indexed point lookups, not long queries. The pool
 * is created lazily on first use; `pg` connects on demand.
 * `pg.types.setTypeParser(20, parseInt)` keeps COUNT(*) as a number
 * (int8 arrives as a string by default).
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
 * - `COUNT(*)` returns int8 on pg: the pool sets
 *   `pg.types.setTypeParser(20, parseInt)` so counts stay numbers.
 * - `PRAGMA table_info` does not exist on Postgres: the baseline
 *   column check in src/lib/migrations.ts queries
 *   information_schema.columns on the pg path instead.
 * - The DDL itself is shared verbatim: TEXT/INTEGER/REAL, REFERENCES,
 *   ON DELETE CASCADE, UNIQUE constraints are all valid Postgres.
 *   The atomicity anchors — UNIQUE(bookings.seat_id) and
 *   operation_id UNIQUE — are identical on both stores.
 *
 * TEST SEAM: `__setDbForTests(adapter)` swaps the singleton, and
 * `createPgAdapter(pool, opts)` builds a pg adapter over ANY
 * pg-compatible pool — including pg-mem's (`newDb().adapters
 * .createPg().Pool`), which tests use via tests/pgmem.ts. pg-mem
 * ignores BEGIN/COMMIT/ROLLBACK, so the pg-mem adapter is built
 * with `txHooks` (backup on begin, restore on rollback) that
 * emulate a real rollback — the same emulation the old bridge
 * worker did, moved to the adapter where it belongs.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
// Static import on purpose: it forces webpack AND the file tracer (nft) to include the `pg` package in the serverless bundle. Without a static reference the driver would be absent from the lambda entirely (the first live deploy, 2026-12-02, died this way
// on the bridge worker). The import is genuinely used below.
import pg from "pg";
import type { TableSpec } from "./types";
// Circular by design: db.ts needs applyMigrations for the test-only adapter injection below, and migrations.ts needs openDb / withTransaction. Both modules use each other only inside functions, never at top-level evaluation, so the cycle is safe.
import { applyMigrations } from "./migrations";

/**
 * One prepared statement — the exact surface the call sites use.
 * Params are the values the codebase passes: strings, numbers, null.
 * prepare() is synchronous; only run/get/all are async.
 */
export interface Statement {
  run(...params: unknown[]): Promise<{ changes: number }>;
  get(...params: unknown[]): Promise<Record<string, unknown> | undefined>;
  all(...params: unknown[]): Promise<Record<string, unknown>[]>;
}

/** One connection (or one transaction): prepare + exec. */
export interface DbAdapter {
  readonly kind: "sqlite" | "pg";
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export type Db = DbAdapter;

/** The minimal pg surface the adapter needs — a real `pg` Pool, or pg-mem's. */
export interface PgQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number;
}
export interface PgClientLike {
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  /** Passing an error destroys the client instead of pooling it. */
  release(error?: Error): void;
}
export interface PgPoolLike {
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  connect(): Promise<PgClientLike>;
  end(): Promise<void>;
}

/**
 * Transaction hooks for stores whose transactions are not real.
 * pg-mem ignores BEGIN/COMMIT/ROLLBACK: the test adapter passes
 * backup/restore so a rollback genuinely undoes the transaction's
 * writes (the old bridge worker did the same inside the worker).
 * Real Postgres passes no hooks — its transactions are real.
 */
export interface PgTxHooks {
  backup(): unknown;
  restore(snapshot: unknown): void;
}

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
      // Each call executes synchronously (DatabaseSync) and the promise resolves with the result — the async shape changes nothing about local statement atomicity.
      run: async (...params: unknown[]) => ({
        changes: run(...params).changes,
      }),
      get: async (...params: unknown[]) =>
        (get(...params) ?? undefined) as Record<string, unknown> | undefined,
      all: async (...params: unknown[]) =>
        all(...params) as Record<string, unknown>[],
    };
  }

  async exec(sql: string): Promise<void> {
    this.conn.exec(sql);
  }

  async close(): Promise<void> {
    this.conn.close();
  }
}

export { translateSqliteToPg } from "./db-sql-translate";
import { translateSqliteToPg } from "./db-sql-translate";
/** Postgres adapter: translates SQL, runs it on the pool (or one tx client). */
class PgAdapter implements DbAdapter {
  readonly kind = "pg" as const;
  /**
   * Hardening slice B: a checked-out client is released EXACTLY
   * once. Before this, a COMMIT that threw released the client in
   * commit()'s finally and withTransaction's catch then issued
   * ROLLBACK on the already-released client — node-postgres may
   * have handed that client to another request by then, so the
   * stray ROLLBACK could roll back SOMEONE ELSE'S transaction,
   * and the second release() threw on top. `released` makes
   * commit/rollback idempotent, and a failed COMMIT/ROLLBACK
   * releases WITH the error so the pool destroys a connection
   * whose transaction state is unknown instead of reusing it.
   */
  private released = false;
  private committed = false;
  constructor(
    private pool: PgPoolLike,
    private client: PgClientLike | null = null,
    private txHooks: PgTxHooks | null = null,
    private txSnapshot: unknown = null,
  ) {}

  private releaseOnce(error?: Error): void {
    if (!this.client || this.released) return;
    this.released = true;
    this.client.release(error);
  }

  private async runQuery(
    sql: string,
    params: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number }> {
    if (this.client && this.released) {
      throw new Error("Transaction adapter used after commit/rollback");
    }
    const translated = translateSqliteToPg(sql);
    const res = this.client
      ? await this.client.query(translated, params)
      : await this.pool.query(translated, params);
    return { rows: res.rows, rowCount: res.rowCount ?? 0 };
  }

  prepare(sql: string): Statement {
    return {
      run: async (...params: unknown[]) => ({
        changes: (await this.runQuery(sql, params)).rowCount,
      }),
      get: async (...params: unknown[]) =>
        (await this.runQuery(sql, params)).rows[0] as
          | Record<string, unknown>
          | undefined,
      all: async (...params: unknown[]) =>
        (await this.runQuery(sql, params)).rows as Record<string, unknown>[],
    };
  }

  async exec(sql: string): Promise<void> {
    if (/^\s*PRAGMA\b/i.test(sql)) {
      throw new Error("PRAGMA is SQLite-only and must never reach Postgres");
    }
    await this.runQuery(sql, []);
  }

  /**
   * Check a client out and BEGIN on it; the returned adapter is the
   * tx. On a store with tx hooks (pg-mem) a snapshot is taken here
   * so rollback() can genuinely undo the transaction.
   */
  async beginTx(): Promise<PgAdapter> {
    if (this.client) throw new Error("Nested transactions are not supported");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN", []);
      // Snapshot INSIDE the try: if backup() threw after BEGIN the checked-out client used to leak — with pool max 2, two leaks wedge every later request behind connect timeouts.
      const snapshot = this.txHooks ? this.txHooks.backup() : null;
      return new PgAdapter(this.pool, client, this.txHooks, snapshot);
    } catch (err) {
      // Destroy, don't pool: the connection may sit inside an open transaction whose state we no longer own.
      client.release(err instanceof Error ? err : new Error(String(err)));
      throw err;
    }
  }

  async commit(): Promise<void> {
    if (!this.client) throw new Error("commit() called outside a transaction");
    if (this.released) return;
    try {
      await this.client.query("COMMIT", []);
      this.committed = true;
      this.releaseOnce();
    } catch (err) {
      // COMMIT outcome unknown (connection may have died mid-commit): destroy the client. withTransaction's catch will call rollback(), which is now a no-op on the released client — never a ROLLBACK issued on a connection another request
      // may already own.
      this.releaseOnce(err instanceof Error ? err : new Error(String(err)));
      throw err;
    }
  }

  async rollback(): Promise<void> {
    if (!this.client) throw new Error("rollback() called outside a transaction");
    if (!this.released) {
      try {
        await this.client.query("ROLLBACK", []);
        this.releaseOnce();
      } catch (err) {
        /* the client may already be gone; destroy it, restore below */
        this.releaseOnce(err instanceof Error ? err : new Error(String(err)));
      }
    }
    // pg-mem ignores ROLLBACK: restore the snapshot taken at begin. Never after a successful COMMIT (rollback-after-commit is a no-op, not an undo of committed work).
    if (!this.committed && this.txHooks && this.txSnapshot !== null) {
      this.txHooks.restore(this.txSnapshot);
    }
  }

  async close(): Promise<void> {
    // Only the root adapter owns the pool; a tx adapter never closes it.
    if (!this.client) {
      try {
        await this.pool.end();
      } catch {
        /* already closed */
      }
    }
  }
}

/**
 * Build a pg adapter over a pg-compatible pool. Production passes the
 * real `pg` Pool from createPgPool(); tests pass pg-mem's Pool (see
 * tests/pgmem.ts), with txHooks so rollbacks are real there too.
 */
export function createPgAdapter(
  pool: PgPoolLike,
  opts?: { txHooks?: PgTxHooks },
): DbAdapter {
  return new PgAdapter(pool, null, opts?.txHooks ?? null);
}

/**
 * Serialise one client operation id across transactions (hardening
 * slice B). Check-in / walk-in idempotency is check-then-insert on
 * operation_id: the guest/event row locks serialise SAME-guest /
 * SAME-event replays, but the same operation id raced for two
 * DIFFERENT guests (or two events) took different row locks, both
 * passed the replay check, and the loser died on the UNIQUE
 * constraint as a raw 500 instead of answering replay/CONFLICT.
 * A transaction-scoped advisory lock keyed by the operation id
 * closes that window: the second transaction waits, then re-reads
 * the committed row and answers honestly. Callers take this lock
 * FIRST inside their transaction (before guest/event rows) so the
 * lock order is one global order and cannot deadlock.
 *
 * The hash is computed here (FNV-1a, signed 32-bit) because pg-mem
 * has no hashtext(); a hash collision only serialises two unrelated
 * operations for one transaction — never a correctness issue.
 * Namespace 727272 keeps these keys clear of the migration lock
 * (727271). SQLite needs nothing: BEGIN IMMEDIATE already
 * serialises writers. pg-mem has no advisory locks and no
 * concurrent deployer/door to serialise — only the exact
 * "function does not exist" error is swallowed there (the
 * acquireMigrationLock precedent); real Postgres always has it.
 * The ::integer cast is load-bearing: an untyped bound parameter
 * is text to pg-mem (integer,text — a different missing-function
 * error, CI285) and only context-inferred on real Postgres.
 */
export async function lockOperationId(
  tx: DbAdapter,
  operationId: string,
): Promise<void> {
  if (tx.kind !== "pg") return;
  let hash = 0x811c9dc5;
  for (let i = 0; i < operationId.length; i++) {
    hash ^= operationId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  try {
    await tx
      .prepare(`SELECT pg_advisory_xact_lock(727272, ?::integer)`)
      .get(hash | 0);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/function pg_advisory_xact_lock\(integer,\s*integer\) does not exist/i.test(message)) {
      return;
    }
    throw err;
  }
}

/**
 * Connection-string parameters that configure TLS in node-postgres
 * and must never reach the Pool: pg-connection-string parses
 * `sslmode` (and the sslcert/sslkey/sslrootcert family) out of the
 * URL into its own ssl config, and that parsed value silently takes
 * precedence over the `ssl` object passed to the Pool — so a
 * carefully-set `ssl: { rejectUnauthorized: true }` would be
 * ignored whenever the URL carried `sslmode`. TLS is therefore
 * configured in exactly ONE place: the `ssl` object below.
 * `channel_binding` goes too: Neon docs say verify-full keeps the
 * same protection without it. Only the listed params are removed;
 * the rest of the string is returned byte-for-byte (no URL
 * re-serialisation, so a password with special characters survives).
 */
const PG_TLS_URL_PARAMS = new Set([
  "sslmode",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "channel_binding",
]);

export function stripPgTlsUrlParams(connectionString: string): string {
  const q = connectionString.indexOf("?");
  if (q === -1) return connectionString;
  const base = connectionString.slice(0, q);
  const query = connectionString.slice(q + 1);
  const pairs = query.split("&");
  const kept = pairs.filter((pair) => {
    let key = pair.split("=")[0] ?? "";
    try {
      key = decodeURIComponent(key);
    } catch {
      /* keep the raw key — an undecodable pair is not a TLS param */
    }
    return !PG_TLS_URL_PARAMS.has(key.toLowerCase());
  });
  if (kept.length === pairs.length) return connectionString;
  return kept.length === 0 ? base : `${base}?${kept.join("&")}`;
}

/**
 * The production pool: `max: 2` per serverless instance (a cold start
 * must not open a fan of connections against Neon), 30s idle timeout,
 * 10s connect timeout, COUNT(*) (int8) parsed to a number so the
 * service layer keeps doing arithmetic on counts.
 *
 * TLS (Wave 5, P1-4) — VERIFIED by default. The old code passed
 * `ssl: { rejectUnauthorized: false }`: the connection was encrypted
 * but the server was never authenticated, so any certificate for the
 * Neon host was accepted (a MITM could present any cert and read the
 * database traffic). Now `rejectUnauthorized: true` (Node's default
 * verification against the system CA store, hostname checked — the
 * `verify-full` Neon recommends in
 * https://neon.com/docs/connect/connect-securely). Neon serves a
 * publicly-trusted certificate, so no custom CA is needed; if Neon
 * ever moved to a private CA, pass it via `opts.ssl.ca` instead of
 * weakening this default.
 *
 * Evidence / residual risk (see the Wave 5 Worker D report): the
 * Neon chain could NOT be verified from this VM — its egress proxy
 * blocks direct Postgres TCP (a raw SSLRequest to the pooled host
 * is answered with the proxy's own plaintext denial, never reaching
 * Neon), so no handshake evidence exists from here. What WAS proven
 * in a safe environment: a real local Postgres 16 with TLS + a
 * custom CA (and a fake-Postgres TLS harness in tests/pg-tls.test.ts)
 * — verified connects succeed, a wrong CA and a wrong hostname are
 * both rejected, and the old `rejectUnauthorized: false` accepts
 * either. What remains UNPROVEN is that Neon's pooled certificate
 * chains to the system CA store in the Vercel Node runtime. The
 * docs say it does (verify-full is the recommended mode, and pg
 * 8.23+ already treats Neon's default `sslmode=require` as
 * verify-full), but the coordinator must confirm with a live probe
 * before promoting: deploy to preview and run one verified
 * `SELECT 1` against Neon. If that probe fails, set
 * `PG_SSL_VERIFY=0` on the deployment as an emergency rollback —
 * it restores the old unverified behaviour (and logs a loud warning
 * when it does) — and escalate instead of shipping unverified.
 *
 * `opts.ssl` is a test/escape seam (a custom `ca`, for example);
 * object values merge OVER the verified default, so a caller can
 * add a CA but cannot silently drop verification by omitting it.
 */
export function createPgPool(
  connectionString: string,
  opts?: { ssl?: pg.PoolConfig["ssl"] },
): pg.Pool {
  pg.types.setTypeParser(20, parseInt);
  const verify = process.env.PG_SSL_VERIFY !== "0";
  if (!verify) {
    console.warn(
      "[db] PG_SSL_VERIFY=0: Postgres TLS certificate verification is DISABLED — " +
        "the database connection is encrypted but the server is not authenticated. " +
        "Use only as an emergency rollback; see createPgPool in src/lib/db.ts.",
    );
  }
  const defaultSsl = verify
    ? { rejectUnauthorized: true }
    : { rejectUnauthorized: false };
  const ssl: pg.PoolConfig["ssl"] =
    opts?.ssl === undefined
      ? defaultSsl
      : typeof opts.ssl === "object" && opts.ssl !== null
        ? { ...defaultSsl, ...opts.ssl }
        : opts.ssl;
  const pool = new pg.Pool({
    connectionString: stripPgTlsUrlParams(connectionString),
    ssl,
    max: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    // Hardening slice B: keepAlive so a silently-dropped idle connection (NAT/pooler) is detected before a door scan pays for it; query_timeout is node-postgres' CLIENT-side timer (no server startup parameter, so the Neon pooler never sees
    // it) bounding a hung query instead of holding one of only 2 pooled clients forever. 120s is far above any hot-path query and still allows a migration table-rebuild INSERT…SELECT. Deliberately NOT statement_timeout / lock_timeout /
    // idle_in_transaction_session_timeout: those ride the startup packet and their acceptance by Neon's pooler is unproven from here — probe on preview before adding them.
    keepAlive: true,
    query_timeout: 120000,
  });
  // An idle pooled client that errors (Neon restart, network drop) makes the Pool emit 'error'; with no listener Node treats it as an unhandled exception and kills the process — one dropped idle connection must never take the door down with it. The
  // pool has already evicted the client when this fires.
  pool.on("error", (err) => {
    console.error("[db] idle Postgres client error (evicted from pool):", err.message);
  });
  return pool;
}

let sqliteAdapter: SqliteAdapter | null = null;
let pgAdapter: PgAdapter | null = null;
/**
 * TEST-ONLY override (see __setDbForTests). Never used by production
 * code paths: it swaps the singleton the service layer reads, so a
 * test can drive the real services against pg-mem.
 */
let testAdapter: DbAdapter | null = null;

/**
 * The transaction adapter active in this async context, if any.
 * AsyncLocalStorage (not a module-level variable): two concurrent
 * requests each get their own transaction — the old module-level
 * `currentTx` would have made the second concurrent withTransaction
 * throw "Nested transactions are not supported", which on a server
 * handling parallel guest requests is a live outage, not an edge.
 */
const txStore = new AsyncLocalStorage<DbAdapter>();

/** True inside a withTransaction callback (slice 6: claim joins an
 * ambient creation transaction instead of nesting a refused one). */
export function hasAmbientTransaction(): boolean {
  return txStore.getStore() !== undefined;
}

export async function __setDbForTests(
  adapter: DbAdapter | null,
): Promise<void> {
  testAdapter = adapter;
  if (adapter) {
    // A fresh adapter needs its schema: run the pending migrations now. This is TEST setup, not the request path — production
    // never calls this function. A failing migration throws here, loudly, instead of surfacing as a confusing error later.
    await applyMigrations(adapter);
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
async function assertMigrated(adapter: DbAdapter): Promise<void> {
  if (migratedAdapters.has(adapter)) return;
  let missing: string | null = null;
  for (const table of ["schema_migrations", "events"]) {
    try {
      await adapter.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get();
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
 * Postgres (a real `pg` Pool, created here, connecting on demand);
 * unset -> local SQLite file, exactly as before.
 *
 * No schema, no migrations, no repair, no seeding happen here: those
 * are explicit operator steps (`npm run db:migrate`,
 * `npm run db:seed-demo`, `npm run db:repair`). First open only
 * opens the connection. The migration runner (src/lib/migrations.ts)
 * and withTransaction() use this directly; services and routes use
 * getDb(), which adds the migrated check below.
 */
export async function openDb(): Promise<DbAdapter> {
  // Inside withTransaction, every nested service call must use the transaction's connection — not the pool — or the atomicity is lost.
  // AsyncLocalStorage scopes that to the transaction's async context: a concurrent request in its own context never sees this tx.
  const inTx = txStore.getStore();
  if (inTx) return inTx;
  if (testAdapter) return testAdapter;
  if (process.env.DATABASE_URL) {
    if (!pgAdapter) {
      pgAdapter = new PgAdapter(createPgPool(process.env.DATABASE_URL));
    }
    return pgAdapter;
  }
  if (!sqliteAdapter) {
    const file = resolvePath();
    const instance = new DatabaseSync(file);
    // busy_timeout FIRST: PRAGMA journal_mode = WAL needs an exclusive lock, and with several processes opening the same file at once
    // (rate-limit hammer test, parallel CLIs) one of them loses the race instantly when no busy handler is active yet — the probe in
    // getDb() then throws "database is locked" and the caller falls back to its in-memory limiter. With the timeout set first, the
    // mode change waits up to 5s for the lock instead. WAL lets readers proceed while one writer holds the lock.
    instance.exec("PRAGMA busy_timeout = 5000;");
    instance.exec("PRAGMA journal_mode = WAL;");
    instance.exec("PRAGMA foreign_keys = ON;");
    sqliteAdapter = new SqliteAdapter(instance);
  }
  return sqliteAdapter;
}

/**
 * The checked handle every service and route uses: the open
 * connection, failing fast when the database has not been migrated.
 */
export async function getDb(): Promise<DbAdapter> {
  const inTx = txStore.getStore();
  if (inTx) return inTx;
  const adapter = await openDb();
  await assertMigrated(adapter);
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
 *   (`isLegacyLayout` in the seating feature: 10 tables, long T-09 at
 *   x=5 and long T-10 at x=95). Events with a custom layout are never
 *   changed.
 * - Only the tables' x/y change. Seats, guests, bookings and check-ins
 *   are attached to table ids, so nothing is lost — a guest who already
 *   booked keeps their exact seat; only where the table is DRAWN moves.
 * - Idempotent: after the repair the signature no longer matches, so
 *   running it again changes nothing.
 *
 * Row 3 (b) / D-FB10: the layout + signature test are PARAMETERS, not
 * imports — the corrected layout lives in the seating feature
 * (DEMO_LAYOUT / isLegacyLayout) and shared db.ts must never import
 * seating. The callers (scripts/repair-layout.ts, tests/repair.test.ts)
 * pass them from the seating public API. Same behaviour for the same
 * inputs; only the source of the layout moved.
 *
 * Returns the ids of the events that were repaired (empty = nothing to do).
 * The same function is exposed as `npm run db:repair` for a manual run.
 */
export interface RepairLegacyHallLayoutsOptions {
  /** The corrected layout to re-apply (the seating feature's DEMO_LAYOUT). */
  demoLayout: TableSpec[];
  /** The v1 signature test (the seating feature's isLegacyLayout). */
  isLegacyLayout: (
    tables: Array<{ label: string; kind: string; x: number; y: number }>,
  ) => boolean;
}

export async function repairLegacyHallLayouts(
  options: RepairLegacyHallLayoutsOptions,
): Promise<string[]> {
  const { demoLayout, isLegacyLayout } = options;
  const conn = await getDb();
  const eventIds = rows<{ id: string }>(
    await conn.prepare("SELECT id FROM events").all(),
  ).map((e) => e.id);
  const repaired: string[] = [];
  for (const eventId of eventIds) {
    const tables = rows<{ label: string; kind: string; x: number; y: number }>(
      await conn
        .prepare("SELECT label, kind, x, y FROM tables WHERE event_id = ?")
        .all(eventId),
    );
    if (!isLegacyLayout(tables)) continue;
    await withTransaction(async (tx) => {
      const update = tx.prepare(
        "UPDATE tables SET x = ?, y = ? WHERE event_id = ? AND label = ?",
      );
      for (const spec of demoLayout) {
        await update.run(spec.x, spec.y, eventId, spec.label);
      }
    });
    repaired.push(eventId);
  }
  return repaired;
}

/** Close the shared connection (tests / scripts). */
export async function closeDb(): Promise<void> {
  if (testAdapter) {
    try {
      await testAdapter.close();
    } catch {
      /* already closed */
    }
    testAdapter = null;
  }
  if (pgAdapter) {
    try {
      await pgAdapter.close();
    } catch {
      /* already closed */
    }
    pgAdapter = null;
  }
  if (sqliteAdapter) {
    try {
      await sqliteAdapter.close();
    } catch {
      /* already closed */
    }
    sqliteAdapter = null;
  }
}

/**
 * SQLite transactions share one connection, so two concurrent
 * withTransaction calls would collide on BEGIN IMMEDIATE. The chain
 * below serialises them in arrival order — the same serialisation
 * the old synchronous layer got for free, kept explicitly now that
 * awaits can interleave. The pg path needs no mutex: each transaction
 * checks out its own pooled client.
 */
let sqliteTxQueue: Promise<unknown> = Promise.resolve();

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
 * - Postgres: a client is checked out of the pool and BEGIN runs on
 *   it; every statement inside `fn` runs on that same client
 *   (getDb() returns the tx adapter inside the transaction's async
 *   context — that is what makes the nested getGuestById() call in
 *   checkin.ts land inside the transaction instead of on a pool
 *   connection). COMMIT releases the client; any throw rolls back
 *   and releases.
 *
 * Nested withTransaction does not exist in the codebase and is refused
 * explicitly instead of failing with a cryptic driver error.
 */
export async function withTransaction<T>(
  fn: (tx: DbAdapter) => Promise<T> | T,
): Promise<T> {
  if (txStore.getStore()) {
    throw new Error("Nested transactions are not supported");
  }
  const adapter = await openDb();
  if (adapter.kind === "sqlite") {
    // Serialise on the shared connection; the queued run executes only after the previous transaction has committed/rolled back.
    const run = sqliteTxQueue.then(async () => {
      await adapter.exec("BEGIN IMMEDIATE");
      try {
        const result = await txStore.run(adapter, () => fn(adapter));
        await adapter.exec("COMMIT");
        return result;
      } catch (err) {
        try {
          await adapter.exec("ROLLBACK");
        } catch {
          /* already rolled back */
        }
        throw err;
      }
    });
    // The chain must survive a failure so the next transaction still runs.
    sqliteTxQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
  const pg = adapter as PgAdapter;
  const tx = await pg.beginTx();
  try {
    const result = await txStore.run(tx, () => fn(tx));
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      /* already rolled back */
    }
    throw err;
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
