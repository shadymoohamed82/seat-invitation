/**
 * The ONE Postgres pool configuration + the ONE shared pool
 * (hardening slice A, load/connections).
 *
 * Before this module the app pool (src/lib/db.ts) was carefully
 * configured — max 2, verified TLS, timeouts, keepAlive, an idle-
 * error listener — while Better Auth built its OWN bare
 * `new pg.Pool({ connectionString, max: 2 })`: no TLS object (the
 * URL's sslmode decided), no timeouts (connectionTimeoutMillis
 * defaults to 0 = wait forever), no keepAlive, and NO 'error'
 * listener, so one idle auth client dropped by Neon would throw
 * as an unhandled exception and kill the instance. It also doubled
 * the per-instance connection budget: 2 (app) + 2 (auth) = 4
 * client connections per serverless instance, and total client
 * connections = instances × per-instance max (Neon serverless
 * pooling guide). Now both share getSharedPgPool(): one pool,
 * max 2 per instance, one config, one error listener.
 *
 * Budget math and the pooled-endpoint requirement live in
 * docs/connection-budget.md. Server-only: imports `pg`.
 */
import pg from "pg";

import { stripPgTlsUrlParams } from "./db-guards";

/**
 * Per-instance connection budget. `max: 2` (Neon recommends 1–2
 * client connections per serverless container behind its PgBouncer
 * pooler): one client can sit in a booking/door transaction while
 * a poll or read uses the other; a third concurrent query queues
 * in-process for up to connectionTimeoutMillis instead of opening
 * another connection against the pooler. idleTimeoutMillis 30 s
 * returns idle clients so frozen instances do not hold pooler
 * slots; connectionTimeoutMillis 10 s is bounded (never the pg
 * default 0 = wait forever) yet long enough for a Neon
 * scale-to-zero resume; query_timeout 120 s is node-postgres'
 * CLIENT-side timer (no server startup parameter, so the Neon
 * pooler never sees it) bounding a hung query instead of holding
 * one of only 2 clients forever — far above any hot-path query,
 * still allows a migration table-rebuild INSERT…SELECT.
 * Deliberately NOT statement_timeout / lock_timeout /
 * idle_in_transaction_session_timeout: those ride the startup
 * packet and their acceptance by Neon's pooler is unproven from
 * here — probe on preview before adding them.
 */
export const PG_POOL_BUDGET = Object.freeze({
  max: 2,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  queryTimeoutMillis: 120_000,
});

export type PgEndpointKind = "neon-pooled" | "neon-direct" | "other" | "invalid";

/**
 * Classify a connection string's endpoint WITHOUT logging it (the
 * string carries the password; only the hostname shape is read).
 * Neon pooled hostnames carry `-pooler` on the endpoint label;
 * the direct hostname is the same label without it. App traffic
 * must use the pooled endpoint (PgBouncer transaction mode, up to
 * 10,000 client connections); the direct endpoint is bounded by
 * max_connections (~104 on a 0.25 CU compute) and is reserved for
 * migrations/admin work that needs a continuous session.
 */
export function classifyPgEndpoint(connectionString: string): PgEndpointKind {
  let host: string;
  try {
    host = new URL(connectionString).hostname.toLowerCase();
  } catch {
    return "invalid";
  }
  if (!host.endsWith(".neon.tech")) return "other";
  const endpointLabel = host.split(".")[0] ?? "";
  return endpointLabel.endsWith("-pooler") ? "neon-pooled" : "neon-direct";
}

/**
 * Build a pool with the shared budget + verified TLS.
 *
 * TLS (Wave 5, P1-4) — VERIFIED by default: `rejectUnauthorized:
 * true` (Node's default verification against the system CA store,
 * hostname checked — the `verify-full` Neon recommends). Neon
 * serves a publicly-trusted certificate, so no custom CA is
 * needed. `PG_SSL_VERIFY=0` is the emergency-rollback escape hatch
 * only (logs a loud warning). `opts.ssl` is a test/escape seam (a
 * custom `ca`, for example); object values merge OVER the verified
 * default, so a caller can add a CA but cannot silently drop
 * verification by omitting it. The full evidence/residual-risk
 * note lives in git history for src/lib/db.ts (Wave 5 Worker D).
 *
 * A Neon DIRECT endpoint warns (never fails): migrations and
 * admin scripts legitimately use it, but app traffic on it spends
 * the compute's max_connections directly — one warning per pool
 * creation makes a misconfigured DATABASE_URL visible in logs
 * instead of surfacing as connection exhaustion on the night.
 */
export function createPgPool(
  connectionString: string,
  opts?: { ssl?: pg.PoolConfig["ssl"] },
): pg.Pool {
  pg.types.setTypeParser(20, parseInt);
  if (classifyPgEndpoint(connectionString) === "neon-direct") {
    console.warn(
      "[db] DATABASE_URL looks like a Neon DIRECT endpoint (no -pooler): " +
        "app traffic should use the pooled endpoint; direct is for migrations/admin. " +
        "Ignore this in a migration/admin run. See docs/connection-budget.md.",
    );
  }
  const verify = process.env.PG_SSL_VERIFY !== "0";
  if (!verify) {
    console.warn(
      "[db] PG_SSL_VERIFY=0: Postgres TLS certificate verification is DISABLED — " +
        "the database connection is encrypted but the server is not authenticated. " +
        "Use only as an emergency rollback; see createPgPool in src/lib/pg-pool.ts.",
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
    max: PG_POOL_BUDGET.max,
    idleTimeoutMillis: PG_POOL_BUDGET.idleTimeoutMillis,
    connectionTimeoutMillis: PG_POOL_BUDGET.connectionTimeoutMillis,
    keepAlive: true,
    query_timeout: PG_POOL_BUDGET.queryTimeoutMillis,
    // Maturity B: an idle pool must not pin the process open.
    // Scripts (backup/restore/drill/load) used to linger up to
    // idleTimeoutMillis after finishing; a serverless instance
    // gains nothing from idle clients holding the event loop.
    // The long-lived Next server keeps its listening socket, so
    // this never exits a serving process.
    allowExitOnIdle: true,
  });
  // An idle pooled client that errors (Neon restart, network drop) makes the Pool emit 'error'; with no listener Node treats it as an unhandled exception and kills the process — one dropped idle connection must never take the door down with it. The
  // pool has already evicted the client when this fires.
  pool.on("error", (err) => {
    console.error("[db] idle Postgres client error (evicted from pool):", err.message);
  });
  return pool;
}

/**
 * The process-wide shared pool: the app adapter (db.ts openDb) and
 * Better Auth (features/auth) both draw from this ONE pool, so the
 * per-instance budget is PG_POOL_BUDGET.max connections total, not
 * per subsystem. Keyed by connection string: a changed string
 * (tests/scripts repointing DATABASE_URL) ends the old pool and
 * builds a fresh one instead of silently querying the old database.
 */
let shared: { url: string; pool: pg.Pool } | null = null;

export function getSharedPgPool(connectionString: string): pg.Pool {
  if (shared?.url === connectionString) return shared.pool;
  if (shared) {
    const old = shared.pool;
    shared = null;
    // Fire-and-forget: the old pool's clients drain/close in the
    // background; a second end() throws synchronously in pg-pool,
    // so guard the call itself, not just the promise.
    try {
      void old.end().catch(() => undefined);
    } catch {
      /* already ended */
    }
  }
  shared = { url: connectionString, pool: createPgPool(connectionString) };
  return shared.pool;
}

/**
 * Forget the shared pool WITHOUT ending it — closeDb() ends it via
 * the app adapter (pg-pool throws on a second end()). When no app
 * adapter exists (auth-only process), closeDb ends it through
 * takeSharedPgPool() instead. Either way the next
 * getSharedPgPool() builds a fresh pool.
 */
export function forgetSharedPgPool(): void {
  shared = null;
}

export function takeSharedPgPool(): pg.Pool | null {
  const pool = shared?.pool ?? null;
  shared = null;
  return pool;
}

/**
 * Point-in-time pool occupancy for load measurement (maturity B):
 * total clients, idle clients, and callers queued waiting for a
 * client. `waiting > 0` sustained is the signal that the
 * per-instance budget (max 2) is the bottleneck — the answer is
 * fewer statements per tick or more instances/compute, never a
 * bigger max (docs/connection-budget.md). Read-only, no metrics
 * pipeline: load scripts print it, nothing phones home.
 */
export function poolStats(pool: pg.Pool): {
  total: number;
  idle: number;
  waiting: number;
} {
  return {
    total: pool.totalCount,
    idle: pool.idleCount,
    waiting: pool.waitingCount,
  };
}
