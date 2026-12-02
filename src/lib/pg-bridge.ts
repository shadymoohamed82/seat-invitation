/**
 * Synchronous bridge over the async `pg` driver.
 *
 * THE PROBLEM: the whole service layer (booking, guests, events,
 * check-in, host auth) is written against a SYNCHRONOUS repository —
 * `getDb().prepare(sql).run(...)` returns a result, it does not return
 * a Promise. Node's `pg` driver is async-only: there is no sync query
 * API. Converting ~80 call sites, every API route and every server
 * component to async would be a rewrite of the app, not a store swap.
 *
 * THE BRIDGE: the main thread sends a query to a dedicated worker
 * thread and blocks on `Atomics.wait` until the worker answers. The
 * worker runs the real async `pg` Pool (or, in tests, pg-mem's
 * pg-compatible Pool) and writes the JSON result into a
 * SharedArrayBuffer. The main thread never touches a socket; the
 * worker never touches the service layer.
 *
 * KNOWN LIMITS (honest, not hidden):
 * - While a query is in flight the main thread is blocked, so one
 *   server instance handles requests strictly one at a time while
 *   waiting on the database. Queries here are indexed point lookups
 *   and small aggregates (milliseconds), and the demo's traffic is
 *   tiny — but this is a demo-scale tradeoff, not a design to scale.
 *   A real production move is async services, not a faster bridge.
 * - A query that fails because its pooled connection died (Neon
 *   compute asleep after 5 idle minutes, network blip) is retried
 *   ONCE on a fresh worker. That is safe here because every statement
 *   in the codebase is idempotent: conditional UPDATEs, INSERTs
 *   guarded by UNIQUE/PK constraints, or plain SELECTs. Transactions
 *   are never retried — a dead tx connection means the tx is gone.
 * - COLD START (measured on the first live Vercel deploy, 2026-12-02):
 *   the first ping timed out on EVERY cold start — twice, at 5s and
 *   at 30s. The worker was not slow: it was already DEAD. Webpack
 *   had rewritten require.resolve("pg") into a bare module id (a
 *   number), so the worker's require() threw at startup and the main
 *   thread, blocked in Atomics.wait, could not see the exit. Fixed
 *   by resolving the pg path from strings at runtime (see
 *   resolvePgModulePath) and by answering a failed worker start to
 *   the first message instead of dying silently. The 30s ping
 *   timeout + one retry remain as protection for a genuinely slow
 *   cold start.
 * - Results are capped at 4 MB of JSON per query (far above the
 *   largest payload in this app: the 120-seat hall map is ~100 KB).
 * - The worker is `unref()`d: it never keeps the process alive on
 *   its own, and `close()` terminates it for a clean shutdown.
 */
import { Worker } from "node:worker_threads";
import { existsSync } from "node:fs";
import path from "node:path";
// Static import on purpose: it forces webpack AND the file tracer
// (nft) to include the `pg` package in the serverless bundle —
// webpack bundles its code and nft copies its files to
// <cwd>/node_modules/pg, which is the path the worker requires (see
// resolvePgModulePath). Without this import nothing references `pg`
// statically, so it is absent from the lambda entirely and the
// worker cannot start. The import itself only loads the driver
// (Client/Pool classes); it opens no connection.
import "pg";

export interface PgQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number;
}

/**
 * What the pg adapter in db.ts talks to. `query` is a plain statement
 * on the pool; `begin` checks a client out of the pool and starts a
 * transaction on it, `txQuery` runs on that client, and `commit` /
 * `rollback` end it and release the client. Every method is
 * synchronous from the caller's point of view.
 */
export interface SyncPgClient {
  query(sql: string, params?: unknown[]): PgQueryResult;
  begin(): string;
  txQuery(txId: string, sql: string, params?: unknown[]): PgQueryResult;
  commit(txId: string): void;
  rollback(txId: string): void;
  close(): void;
}

export type PgBridgeTarget =
  | { mode: "pg"; connectionString: string; pgModulePath: string }
  | { mode: "pgmem"; pgMemModulePath: string };

type BridgeRequest =
  | { type: "ping" }
  | { type: "query"; sql: string; params: unknown[] }
  | { type: "begin" }
  | { type: "txQuery"; txId: string; sql: string; params: unknown[] }
  | { type: "commit"; txId: string }
  | { type: "rollback"; txId: string }
  | { type: "close" };

type BridgeReply =
  | { ok: true; rows?: Record<string, unknown>[]; rowCount?: number; txId?: string }
  | { ok: false; error: string };

/** What callOnce/call return: they throw on `{ ok: false }`, so callers only ever see the ok variant. */
type BridgeOkReply = Extract<BridgeReply, { ok: true }>;

/**
 * The worker program. It is an eval'd string (not a file) on purpose:
 * a file path would have to resolve through Next.js's bundler output
 * on Vercel, while a string travels with the module that spawns it.
 * It uses `require` (available in eval workers) with ABSOLUTE module
 * paths passed in workerData, so resolution never depends on the
 * worker's working directory.
 *
 * pg-mem mode (tests only): pg-mem does not honour BEGIN/COMMIT/
 * ROLLBACK — a rollback is a no-op there. The worker emulates a real
 * transaction with `db.backup()` on begin and `backup.restore()` on
 * rollback, so the service layer's rollback behaviour is genuinely
 * tested instead of silently passing.
 */
const WORKER_CODE = `
const { parentPort, workerData } = require('node:worker_threads');
let pool = null;
let memDb = null;
let initError = null;
const txClients = new Map();
const txBackups = new Map();
function init() {
  // A failed start must NOT kill the worker silently: the main thread
  // is blocked in Atomics.wait and cannot see the worker's exit, so a
  // crash here used to surface only as a ping timeout 30s later (the
  // first live deploy, 2026-12-02 — require() of a webpack module id).
  // Instead the error is kept and answered to the first message, so
  // the caller gets the real cause immediately.
  try {
  if (workerData.mode === 'pg') {
    const pg = require(workerData.pgModulePath);
    // pg returns COUNT(*) (int8) as a string by default; the service
    // layer does arithmetic on counts, so parse int8 as a number.
    pg.types.setTypeParser(20, parseInt);
    pool = new pg.Pool({
      connectionString: workerData.connectionString,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
  } else {
    const { newDb } = require(workerData.pgMemModulePath);
    memDb = newDb();
    pool = new (memDb.adapters.createPg().Pool)();
  }
  } catch (e) {
    initError = String((e && e.message) || e);
  }
}
function reply(sab, payload) {
  const view = new Int32Array(sab);
  let bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const cap = sab.byteLength - 8;
  if (bytes.length > cap) {
    bytes = Buffer.from(JSON.stringify({ ok: false, error: 'Postgres result too large (' + bytes.length + ' bytes, cap ' + cap + ')' }), 'utf8');
  }
  new Uint8Array(sab, 8).set(bytes);
  Atomics.store(view, 1, bytes.length);
  Atomics.store(view, 0, 1);
  Atomics.notify(view, 0, 1);
}
parentPort.on('message', async (msg) => {
  const sab = msg.sab;
  try {
    if (initError) { reply(sab, { ok: false, error: 'Postgres worker failed to start: ' + initError }); return; }
    if (msg.type === 'ping') { reply(sab, { ok: true }); return; }
    if (msg.type === 'query') {
      const res = await pool.query(msg.sql, msg.params || []);
      reply(sab, { ok: true, rows: res.rows, rowCount: res.rowCount });
      return;
    }
    if (msg.type === 'begin') {
      const client = await pool.connect();
      await client.query('BEGIN');
      const txId = 'tx-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      txClients.set(txId, client);
      if (memDb) { txBackups.set(txId, memDb.backup()); }
      reply(sab, { ok: true, txId });
      return;
    }
    if (msg.type === 'txQuery') {
      const client = txClients.get(msg.txId);
      if (!client) throw new Error('Unknown transaction: ' + msg.txId);
      const res = await client.query(msg.sql, msg.params || []);
      reply(sab, { ok: true, rows: res.rows, rowCount: res.rowCount });
      return;
    }
    if (msg.type === 'commit' || msg.type === 'rollback') {
      const client = txClients.get(msg.txId);
      if (client) {
        try { await client.query(msg.type === 'commit' ? 'COMMIT' : 'ROLLBACK'); } finally { client.release(); }
        txClients.delete(msg.txId);
      }
      if (msg.type === 'rollback') {
        const backup = txBackups.get(msg.txId);
        if (backup) { backup.restore(); txBackups.delete(msg.txId); }
      } else {
        txBackups.delete(msg.txId);
      }
      reply(sab, { ok: true });
      return;
    }
    if (msg.type === 'close') {
      try { await pool.end(); } catch (e) { /* already closed */ }
      reply(sab, { ok: true });
      return;
    }
    throw new Error('Unknown bridge message: ' + msg.type);
  } catch (e) {
    reply(sab, { ok: false, error: String((e && e.message) || e) });
  }
});
init();
`;

/**
 * Per-query timeout. 30s, not 10s: on 2026-12-02 the v2.5 suite flaked
 * under parallel load (run 1: 373/379, run 2 on the same tree: 379/379
 * in 27s) — a healthy-but-starved pg-mem worker took >10s to answer,
 * `callOnce` killed it as "timed-out" while it was still alive, and
 * killing the worker destroys the whole in-memory database, so every
 * later query in that file failed with "relation does not exist". One
 * slow query cascaded into six failures. A genuinely dead worker still
 * fails, just later — the same trade-off the 30s ping timeout below
 * already makes for cold starts, and on real Postgres the data lives
 * server-side, so a killed worker loses nothing.
 *
 * v2.5.1 — the 30s raise did NOT fix it: the suite still flaked with
 * "Postgres bridge timed out after 30000 ms waiting for txQuery".
 * The root cause is the kill itself. Under vitest's parallel load
 * (one worker per test file plus one bridge thread each, on ~1.5
 * CPUs) a HEALTHY worker can be starved past any single fixed
 * timeout — the timeout proves nothing about the worker, only about
 * the scheduler. Killing it then destroys the pg-mem database, so
 * one starved query cascades into every later test in the file.
 * The fix (callOnce below): a timeout is now a RE-WAIT, not a kill.
 * The worker already answered its ping, so it is alive — the main
 * thread waits again on the same SharedArrayBuffer and accepts the
 * late reply. Only after 3 consecutive 30s waits (90s, far beyond
 * any scheduling stall) is the worker declared dead and killed.
 * The ping keeps a single wait: at startup a dead worker must fail
 * fast so ensureWorker can retry fresh.
 */
const DEFAULT_TIMEOUT_MS = 30_000;
/** Extra 30s waits after the first timeout before a worker is killed. */
const DEFAULT_TIMEOUT_RETRIES = 2;
const DEFAULT_BUFFER_BYTES = 4 * 1024 * 1024;
/**
 * First-ping timeout (see the COLD START note in the module header):
 * a fresh worker on a 1-vCPU serverless function needs more than 5s
 * to answer its first ping. 30s gives a cold start ample headroom;
 * a genuinely dead worker still fails, just later. Tunable at runtime
 * with PG_BRIDGE_PING_TIMEOUT_MS (see db.ts).
 */
export const DEFAULT_PING_TIMEOUT_MS = 30_000;

function detailFor(msg: BridgeRequest): string {
  if (msg.type === "query" || msg.type === "txQuery") {
    return ` ${msg.sql.slice(0, 80)}`;
  }
  return "";
}

/** A query error caused by a dead connection (not by the SQL itself). */
function isConnectionError(err: unknown): boolean {
  const m = err instanceof Error ? err.message : String(err);
  return /connection (terminated|closed|reset|timed out)|ECONNRESET|ETIMEDOUT|timeout/i.test(
    m,
  );
}

export class SyncPgBridge implements SyncPgClient {
  private worker: Worker | null = null;
  private dead = false;
  private lastCompleted = "(none)";
  private lastExit: string | null = null;

  constructor(
    private target: PgBridgeTarget,
    private timeoutMs: number = DEFAULT_TIMEOUT_MS,
    private bufferBytes: number = DEFAULT_BUFFER_BYTES,
    private pingTimeoutMs: number = DEFAULT_PING_TIMEOUT_MS,
  ) {}

  private spawnWorker(): Worker {
    // Parse-check the worker program first: it is a string, so a typo
    // (e.g. a raw newline inside a quoted literal) would otherwise
    // surface only as a ping timeout minutes later. `new Function`
    // parses without executing.
    try {
      new Function(WORKER_CODE);
    } catch (err) {
      throw new Error(
        `Postgres bridge worker code does not parse: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    const worker = new Worker(WORKER_CODE, {
      eval: true,
      workerData: this.target,
    });
    // Never keep the process alive on its own; close() is the clean path.
    worker.unref();
    worker.on("error", (err) => {
      this.dead = true;
      this.lastExit = `error: ${err instanceof Error ? err.message : String(err)}`;
    });
    worker.on("exit", (code) => {
      this.dead = true;
      this.lastExit = `exit code ${code}`;
    });
    return worker;
  }

  /** Spawn (if needed) and prove the worker answers, or fail fast. */
  private ensureWorker(): Worker {
    if (this.worker && !this.dead) return this.worker;
    // Cold worker startup on a 1-vCPU serverless function takes
    // several seconds (a new V8 isolate + require('pg') while the main
    // thread is still loading the server bundle). The old 5s ping
    // timeout killed a healthy-but-slow worker on EVERY Vercel cold
    // start. One retry on a fresh worker: the retry starts after the
    // main thread has finished loading, so it is normally fast — and
    // a worker that died at startup (bad module path, eval error)
    // gets a second chance instead of a 30s wait followed by failure.
    try {
      this.worker = this.spawnWorker();
      this.dead = false;
      this.callOnce(this.worker, { type: "ping" }, this.pingTimeoutMs);
    } catch {
      // A timeout here means the worker was too slow (or died at
      // startup), never that the SQL is wrong — retry once fresh.
      this.killWorker();
      this.worker = this.spawnWorker();
      this.dead = false;
      this.callOnce(this.worker, { type: "ping" }, this.pingTimeoutMs);
    }
    return this.worker;
  }

  private killWorker(): void {
    if (this.worker) {
      // Fire and forget: the worker is unusable from here on.
      void this.worker.terminate().catch(() => undefined);
      this.worker = null;
    }
    this.dead = false;
  }

  /**
   * One round trip. Throws on timeout, worker death, or a query error.
   *
   * v2.5.1: a timeout re-waits on the same SharedArrayBuffer instead
   * of killing the worker (see the DEFAULT_TIMEOUT_MS note). The
   * reply may already be there when the re-wait starts — Atomics.wait
   * then returns 'not-equal' immediately and the late reply is
   * accepted. `retries` is 0 for the ping (fail fast at startup) and
   * DEFAULT_TIMEOUT_RETRIES for real work.
   */
  private callOnce(
    worker: Worker,
    msg: BridgeRequest,
    timeoutMs?: number,
    retries: number = 0,
  ): BridgeOkReply {
    const sab = new SharedArrayBuffer(this.bufferBytes);
    const view = new Int32Array(sab);
    worker.postMessage({ ...msg, sab });
    const perWait = timeoutMs ?? this.timeoutMs;
    let status: string = "timed-out";
    for (let attempt = 0; attempt <= retries; attempt++) {
      status = Atomics.wait(view, 0, 0, perWait);
      // Atomics.wait returns 'ok' (woken by the worker's notify),
      // 'not-equal' (the worker already replied before we started
      // waiting — a fast query — so the reply is already there), or
      // 'timed-out'. Only the last one is a failure; treating
      // 'not-equal' as a timeout made fast queries fail at random.
      if (status !== "timed-out") break;
      // Timed out but the worker answered its ping, so it is alive:
      // starved, not dead. Wait again rather than killing it (and,
      // on pg-mem, destroying the whole in-memory database).
    }
    if (status === "timed-out") {
      this.killWorker();
      const detail =
        msg.type === "query" || msg.type === "txQuery"
          ? ` sql=${msg.sql.slice(0, 120)}`
          : "";
      throw new Error(
        `Postgres bridge timed out after ${perWait} ms x ${retries + 1} waits waiting for ${msg.type}${detail} (last completed: ${this.lastCompleted}; worker: ${this.lastExit ?? "still alive"})`,
      );
    }
    const len = Atomics.load(view, 1);
    const payload = JSON.parse(
      Buffer.from(new Uint8Array(sab, 8, len)).toString("utf8"),
    ) as BridgeReply;
    if (!payload.ok) throw new Error(payload.error);
    this.lastCompleted = `${msg.type}${detailFor(msg)}`;
    return payload;
  }

  private call(msg: BridgeRequest): BridgeOkReply {
    const worker = this.ensureWorker();
    try {
      // Real work re-waits on a starved worker (v2.5.1); the ping in
      // ensureWorker keeps its single wait so a dead worker fails fast.
      return this.callOnce(worker, msg, undefined, DEFAULT_TIMEOUT_RETRIES);
    } catch (err) {
      // One retry for a dead pooled connection, on plain statements
      // only (see the module header: every statement here is
      // idempotent, transactions are never retried).
      if (msg.type === "query" && isConnectionError(err)) {
        this.killWorker();
        return this.callOnce(this.ensureWorker(), msg, undefined, DEFAULT_TIMEOUT_RETRIES);
      }
      throw err;
    }
  }

  query(sql: string, params: unknown[] = []): PgQueryResult {
    const res = this.call({ type: "query", sql, params });
    return { rows: res.rows ?? [], rowCount: res.rowCount ?? 0 };
  }

  begin(): string {
    const res = this.call({ type: "begin" });
    if (!res.txId) throw new Error("Postgres bridge did not return a transaction id");
    return res.txId;
  }

  txQuery(txId: string, sql: string, params: unknown[] = []): PgQueryResult {
    const res = this.call({ type: "txQuery", txId, sql, params });
    return { rows: res.rows ?? [], rowCount: res.rowCount ?? 0 };
  }

  commit(txId: string): void {
    this.call({ type: "commit", txId });
  }

  rollback(txId: string): void {
    this.call({ type: "rollback", txId });
  }

  close(): void {
    if (!this.worker || this.dead) {
      this.worker = null;
      return;
    }
    try {
      this.callOnce(this.worker, { type: "close" }, 5000);
    } catch {
      // Already gone — terminating below covers it.
    }
    this.killWorker();
  }
}

export function createSyncPgClient(
  target: PgBridgeTarget,
  opts?: { timeoutMs?: number; bufferBytes?: number; pingTimeoutMs?: number },
): SyncPgClient {
  return new SyncPgBridge(
    target,
    opts?.timeoutMs,
    opts?.bufferBytes,
    opts?.pingTimeoutMs,
  );
}

/**
 * Absolute path of the installed `pg` package, for the worker to
 * require.
 *
 * Computed at RUNTIME from process.cwd() — never with
 * require.resolve / createRequire(import.meta.url).resolve().
 * Webpack rewrites require.resolve("pg") into a bare module id (a
 * number, e.g. 42449) in the server bundle; the worker then did
 * require(42449), died instantly, and the ping timed out on EVERY
 * Vercel cold start (first live deploy, 2026-12-02 — the 5s and 30s
 * timeouts both "waited" on a worker that was already dead, and the
 * main thread, blocked in Atomics.wait, could not see the exit).
 * A path built from strings cannot be rewritten, and existsSync
 * proves the package is really there before the worker is spawned:
 * if no candidate exists this throws a clear error instead of a
 * 30s ping timeout.
 */
export function resolvePgModulePath(): string {
  const candidates = [path.join(process.cwd(), "node_modules", "pg")];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
  }
  throw new Error(
    `Postgres bridge: 'pg' package not found at ${candidates.join(", ")} (cwd: ${process.cwd()}). ` +
      "The worker cannot start without it.",
  );
}
