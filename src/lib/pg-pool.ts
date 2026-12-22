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
import { redactSecrets } from "./redact";

import { stripPgTlsUrlParams } from "./db-guards";
import {
  CircuitBreaker,
  CircuitOpenError,
  isReadOnlySql,
  isTransientPgError,
  onSlowOperation,
  operationMetricsSnapshot,
  recordOperation,
  sqlVerb,
  timedOperation,
  withRetry,
  type OpStats,
} from "./resilience";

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
  /**
   * Well-Architected A backpressure: callers already queued for a
   * client when a new query/connect arrives. At/over this, new
   * work is shed immediately (PoolSaturatedError) instead of
   * queueing behind up to connectionTimeoutMillis and then failing
   * anyway — a bounded queue that drains (24 waiters × ~50 ms
   * queries ÷ 2 clients ≈ 600 ms) vs an unbounded pileup that
   * ties up the instance. 12× the pool size: far above one page's
   * legitimate parallelism, far below a cascade.
   */
  maxWaiting: 24,
  /**
   * Per-query client-side timeout for standalone (non-transaction,
   * non-DDL) pool queries. The pool-level 120 s exists for
   * migration rebuilds; a request-path query still running at
   * 60 s has outlived its caller and must stop holding the
   * caller's lifecycle open. Honest limit: node-postgres'
   * query_timeout bounds the caller's wait and errors the query;
   * it does not guarantee the server stops or the client is
   * reusable instantly (see docs/well-architected-a.md).
   * Transaction-client queries keep 120 s (migration txs), DDL
   * keeps 120 s.
   */
  requestQueryTimeoutMillis: 60_000,
  /** Slow-query metrics/log threshold (verb + duration only). */
  slowQueryMillis: 1_000,
  /** TCP keepalive probe delay: detect a dead pooled socket in
   *  ~10 s instead of discovering it on the next door scan. */
  keepAliveInitialDelayMillis: 10_000,
});

/** Shed-load error: pool queue full. Callers should map to 503. */
export class PoolSaturatedError extends Error {
  readonly code = "PG_POOL_SATURATED";
  constructor(readonly waiting: number) {
    super(
      `Postgres pool saturated: ${waiting} callers already waiting ` +
        `for ${PG_POOL_BUDGET.max} clients; shedding instead of queueing`,
    );
    this.name = "PoolSaturatedError";
  }
}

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
    keepAliveInitialDelayMillis: PG_POOL_BUDGET.keepAliveInitialDelayMillis,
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
    console.error("[db] idle Postgres client error (evicted from pool):", redactSecrets(err.message));
  });
  instrumentPool(pool);
  return pool;
}

/* ---- Well-Architected A: saturation, circuit, retry, slow metrics -- */

const poolCircuits = new WeakMap<pg.Pool, CircuitBreaker>();
let slowHookInstalled = false;
const DDL_VERBS = new Set(["create", "alter", "drop", "vacuum", "reindex", "comment", "grant", "revoke"]);

function installSlowHook(): void {
  if (slowHookInstalled) return;
  slowHookInstalled = true;
  // Label + duration only — never SQL text, params, or ids.
  onSlowOperation((label, ms) => {
    console.warn(`[resilience] slow operation ${label} took ${ms} ms`);
  });
}

function queryTextOf(args: unknown[]): string {
  const first = args[0];
  if (typeof first === "string") return first;
  if (first && typeof first === "object" && "text" in first) {
    return String((first as { text?: unknown }).text ?? "");
  }
  return "";
}

function hasCallback(args: unknown[]): boolean {
  return typeof args[args.length - 1] === "function";
}

/** Normalise to a config object carrying the request query timeout. */
function withRequestTimeout(args: unknown[], verb: string): unknown[] {
  if (DDL_VERBS.has(verb)) return args;
  const first = args[0];
  if (typeof first === "string") {
    return [{
      text: first,
      values: args[1] as unknown[] | undefined,
      query_timeout: PG_POOL_BUDGET.requestQueryTimeoutMillis,
    }];
  }
  if (first && typeof first === "object" && !("query_timeout" in first)) {
    return [{ ...first, query_timeout: PG_POOL_BUDGET.requestQueryTimeoutMillis }];
  }
  return args;
}

function assertNotSaturated(pool: pg.Pool): void {
  if (pool.waitingCount >= PG_POOL_BUDGET.maxWaiting) {
    recordOperation("pg.saturated", 0, { error: true, slowThresholdMs: Infinity });
    throw new PoolSaturatedError(pool.waitingCount);
  }
}

/**
 * Wrap pool.query / pool.connect (and checked-out client.query)
 * with the resilience layer. Callback-form calls delegate
 * unwrapped — correctness over metrics for a form no current
 * caller uses. Behaviour:
 * - saturation shed before queueing (pool.query + connect only;
 *   a transaction already holding a client is never shed mid-tx);
 * - circuit breaker on transient failures only (a constraint
 *   violation proves the DB is up and resets the count);
 * - ONE retry, standalone READ-ONLY statements only, transient
 *   errors only, full-jitter backoff. Writes are never retried:
 *   a drop after commit is indistinguishable from one before it;
 * - every query timed into the slow-op registry as pg.<verb>.
 */
function instrumentPool(pool: pg.Pool): void {
  installSlowHook();
  const circuit = new CircuitBreaker("pg-pool", {
    failureThreshold: 5,
    resetTimeoutMs: 5_000,
    isFailure: isTransientPgError,
  });
  poolCircuits.set(pool, circuit);
  const origQuery = pool.query.bind(pool) as (...a: unknown[]) => Promise<unknown>;
  const origConnect = pool.connect.bind(pool) as (...a: unknown[]) => Promise<pg.PoolClient>;

  pool.query = (async (...args: unknown[]) => {
    if (hasCallback(args)) return origQuery(...args);
    const text = queryTextOf(args);
    const verb = sqlVerb(text);
    const attempt = () => {
      assertNotSaturated(pool);
      return circuit.run(() =>
        timedOperation(`pg.${verb}`, PG_POOL_BUDGET.slowQueryMillis, () =>
          origQuery(...withRequestTimeout(args, verb)),
        ),
      );
    };
    if (!isReadOnlySql(text)) return attempt();
    return withRetry(attempt, {
      idempotent: true,
      maxAttempts: 2,
      baseDelayMs: 50,
      maxDelayMs: 250,
      maxElapsedMs: 2_000,
      isRetryable: (err) =>
        isTransientPgError(err)
        && !(err instanceof CircuitOpenError)
        && !(err instanceof PoolSaturatedError),
    });
  }) as typeof pool.query;

  pool.connect = (async (...args: unknown[]) => {
    if (hasCallback(args)) return origConnect(...args);
    assertNotSaturated(pool);
    const client = await circuit.run(() =>
      timedOperation("pg.connect", PG_POOL_BUDGET.slowQueryMillis, () => origConnect()),
    );
    const origClientQuery = client.query.bind(client) as (...a: unknown[]) => Promise<unknown>;
    client.query = (async (...qArgs: unknown[]) => {
      if (hasCallback(qArgs)) return origClientQuery(...qArgs);
      const verb = sqlVerb(queryTextOf(qArgs));
      return timedOperation(`pg.tx.${verb}`, PG_POOL_BUDGET.slowQueryMillis, () =>
        origClientQuery(...qArgs),
      );
    }) as typeof client.query;
    return client;
  }) as typeof pool.connect;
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

/**
 * Operator view (Well-Architected A): occupancy + saturation +
 * circuit state + per-verb slow-query metrics. Counts/durations
 * only. Not yet composed into /api/operator/metrics (that route
 * is outside this slice's ownership — named in
 * docs/well-architected-a.md as the follow-up wiring).
 */
export function poolHealth(pool: pg.Pool | null = shared?.pool ?? null): {
  total: number;
  idle: number;
  waiting: number;
  saturated: boolean;
  circuit: { name: string; state: string; consecutiveFailures: number } | null;
  operations: Record<string, OpStats>;
} {
  const stats = pool ? poolStats(pool) : { total: 0, idle: 0, waiting: 0 };
  return {
    ...stats,
    saturated: stats.waiting >= PG_POOL_BUDGET.maxWaiting,
    circuit: pool ? poolCircuits.get(pool)?.snapshot() ?? null : null,
    operations: operationMetricsSnapshot(),
  };
}
