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
 * - Results are capped at 4 MB of JSON per query (far above the
 *   largest payload in this app: the 120-seat hall map is ~100 KB).
 * - The worker is `unref()`d: it never keeps the process alive on
 *   its own, and `close()` terminates it for a clean shutdown.
 */
import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import path from "node:path";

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
const txClients = new Map();
const txBackups = new Map();
function init() {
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

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_BUFFER_BYTES = 4 * 1024 * 1024;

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
    this.worker = this.spawnWorker();
    this.dead = false;
    this.callOnce(this.worker, { type: "ping" }, 5000);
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

  /** One round trip. Throws on timeout, worker death, or a query error. */
  private callOnce(worker: Worker, msg: BridgeRequest, timeoutMs?: number): BridgeOkReply {
    const sab = new SharedArrayBuffer(this.bufferBytes);
    const view = new Int32Array(sab);
    worker.postMessage({ ...msg, sab });
    const status = Atomics.wait(view, 0, 0, timeoutMs ?? this.timeoutMs);
    // Atomics.wait returns 'ok' (woken by the worker's notify),
    // 'not-equal' (the worker already replied before we started
    // waiting — a fast query — so the reply is already there), or
    // 'timed-out'. Only the last one is a failure; treating
    // 'not-equal' as a timeout made fast queries fail at random.
    if (status === "timed-out") {
      this.killWorker();
      const detail =
        msg.type === "query" || msg.type === "txQuery"
          ? ` sql=${msg.sql.slice(0, 120)}`
          : "";
      throw new Error(
        `Postgres bridge timed out after ${timeoutMs ?? this.timeoutMs} ms waiting for ${msg.type}${detail} (last completed: ${this.lastCompleted}; worker: ${this.lastExit ?? "still alive"})`,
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
      return this.callOnce(worker, msg);
    } catch (err) {
      // One retry for a dead pooled connection, on plain statements
      // only (see the module header: every statement here is
      // idempotent, transactions are never retried).
      if (msg.type === "query" && isConnectionError(err)) {
        this.killWorker();
        return this.callOnce(this.ensureWorker(), msg);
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
  opts?: { timeoutMs?: number; bufferBytes?: number },
): SyncPgClient {
  return new SyncPgBridge(target, opts?.timeoutMs, opts?.bufferBytes);
}

/**
 * Absolute path of the installed `pg` package, for the worker to
 * require. `require.resolve` is tried first (correct under pnpm-style
 * layouts); the cwd fallback covers bundlers that mangle import.meta.
 */
export function resolvePgModulePath(): string {
  try {
    return createRequire(import.meta.url).resolve("pg");
  } catch {
    return path.join(process.cwd(), "node_modules", "pg");
  }
}
