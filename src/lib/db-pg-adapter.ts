/**
 * Postgres adapter — extracted verbatim from db.ts (check10
 * slice B, god-file split; db-guards/db-sql-translate precedent).
 * db.ts re-exports createPgAdapter/lockOperationId unchanged and
 * owns the singleton/transaction orchestration. Type-only import
 * from ./db (erased at compile time, no runtime cycle).
 */
import { translateSqliteToPg } from "./db-sql-translate";
import { validateParams } from "./db-guards";
import { recordDbQuery } from "./metrics";
import type {
  DbAdapter,
  PgClientLike,
  PgPoolLike,
  PgTxHooks,
  Statement,
} from "./db";

/** Postgres adapter: translates SQL, runs it on the pool (or one tx client). */
export class PgAdapter implements DbAdapter {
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
    const bound = validateParams(sql, params, "pg");
    const started = Date.now();
    try {
      const res = this.client
        ? await this.client.query(translated, bound)
        : await this.pool.query(translated, bound);
      recordDbQuery({ operation: `pg.${sql.trim().split(/\s+/)[0]?.toLowerCase() ?? "query"}`, durationMs: Date.now() - started, ok: true });
      return { rows: res.rows, rowCount: res.rowCount ?? 0 };
    } catch (err) {
      recordDbQuery({ operation: `pg.${sql.trim().split(/\s+/)[0]?.toLowerCase() ?? "query"}`, durationMs: Date.now() - started, ok: false });
      throw err;
    }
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
