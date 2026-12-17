/**
 * Well-Architected slice C — pure helpers for the load/failure
 * harness (scripts/wellarch-load-failure.ts). No product imports
 * beyond the poll schedule + latency summary, so
 * tests/wellarch-c-load-failure.test.ts pins them directly.
 */
import os from "node:os";
import path from "node:path";
import type { DbAdapter } from "../src/lib/db";
import { nextPollDelayMs } from "../src/lib/shared/poll-schedule";
import { summarize, type LatencySummary } from "./premarketing/plan";

/* Pure helpers (unit-tested in tests/wellarch-c-load-failure.test.ts) */
/* ------------------------------------------------------------------ */

export interface LevelResult extends LatencySummary {
  concurrency: number;
  wallMs: number;
  opsPerSec: number;
}

/** Run `ops` units of work through `concurrency` workers, timed. */
export async function runConcurrent(
  concurrency: number,
  ops: number,
  fn: (i: number) => Promise<unknown>,
): Promise<LevelResult> {
  const latencies: number[] = [];
  let errors = 0;
  let next = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: Math.max(1, concurrency) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= ops) return;
        const start = performance.now();
        try {
          await fn(i);
          latencies.push(performance.now() - start);
        } catch {
          errors++;
          latencies.push(performance.now() - start);
        }
      }
    }),
  );
  const wallMs = performance.now() - t0;
  return {
    concurrency,
    wallMs,
    opsPerSec: wallMs > 0 ? (ops / wallMs) * 1000 : 0,
    ...summarize(latencies, errors),
  };
}

/**
 * The saturation knee: first level whose p95 exceeds `budgetMs`, or
 * where throughput gained <10% over the previous level while p95 at
 * least doubled (queueing, not scaling). Null = no knee in range —
 * which means "raise the sweep", never "unlimited".
 */
export function findKnee(
  levels: LevelResult[],
  budgetMs: number,
): { concurrency: number; reason: string } | null {
  for (let i = 0; i < levels.length; i++) {
    const cur = levels[i]!;
    if (cur.p95 > budgetMs) {
      return {
        concurrency: cur.concurrency,
        reason: `p95 ${Math.round(cur.p95)}ms > budget ${budgetMs}ms`,
      };
    }
    const prev = levels[i - 1];
    // Below c=25 the flat-throughput signal is noise on a shared-CPU
    // box (one GC/WAL stall doubles a single-digit p95); the budget
    // branch above still fires at any level.
    if (
      prev &&
      cur.concurrency >= 25 &&
      cur.opsPerSec < prev.opsPerSec * 1.1 &&
      cur.p95 >= prev.p95 * 2 &&
      cur.p95 >= 20
    ) {
      return {
        concurrency: cur.concurrency,
        reason:
          `throughput flat (${Math.round(prev.opsPerSec)}→${Math.round(cur.opsPerSec)} ops/s) ` +
          `while p95 doubled (${Math.round(prev.p95)}→${Math.round(cur.p95)}ms)`,
      };
    }
  }
  return null;
}

/**
 * Retry `fn` on the product poll backoff schedule until it succeeds
 * or attempts run out. `baseMs` is the schedule's base cadence —
 * the product poll uses 3000; tests/stub runs scale it down and say
 * so. Jitter source injectable for determinism.
 */
export async function retryWithBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  opts: { baseMs: number; maxAttempts: number; random?: () => number },
): Promise<{ value: T; attempts: number; totalMs: number; delaysMs: number[] }> {
  const t0 = performance.now();
  const delaysMs: number[] = [];
  let failures = 0;
  for (let attempt = 1; ; attempt++) {
    try {
      const value = await fn(attempt);
      return { value, attempts: attempt, totalMs: performance.now() - t0, delaysMs };
    } catch (err) {
      failures++;
      if (attempt >= opts.maxAttempts) throw err;
      const delay = nextPollDelayMs(
        opts.baseMs,
        failures,
        30_000,
        opts.random ?? Math.random,
      );
      delaysMs.push(delay);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

/** Scratch-only guard: refuse live-shaped targets before any I/O. */
export function assertScratchEnv(
  env: Record<string, string | undefined>,
  tmpDir: string = os.tmpdir(),
): void {
  if (env.DATABASE_URL) {
    throw new Error(
      "Refusing: DATABASE_URL is set. This harness is scratch-SQLite only; " +
        "unset it so a live connection string can never be picked up.",
    );
  }
  const configured = env.DATABASE_PATH;
  if (configured) {
    const resolved = path.resolve(configured);
    const underTmp =
      resolved === tmpDir || resolved.startsWith(tmpDir + path.sep);
    if (!underTmp || !/(scratch|wellarch|test)/i.test(path.basename(resolved))) {
      throw new Error(
        `Refusing DATABASE_PATH=${configured}: must live under ${tmpDir} ` +
          "and be named *scratch*/*wellarch*/*test*. Unset it for a fresh temp DB.",
      );
    }
  }
}

/**
 * Fault-injecting DbAdapter wrapper: per-statement delay and/or
 * hard failure, switchable at runtime so one run can go
 * healthy → slow → down → recovered against the same database.
 * Delegates everything else to the real adapter untouched.
 */
export class FaultAdapter implements DbAdapter {
  readonly kind: DbAdapter["kind"];
  delayMs = 0;
  failWith: Error | null = null;
  statements = 0;

  constructor(private inner: DbAdapter) {
    this.kind = inner.kind;
  }

  private async gate(): Promise<void> {
    this.statements++;
    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs));
    }
    if (this.failWith) throw this.failWith;
  }

  prepare(sql: string) {
    const stmt = this.inner.prepare(sql);
    return {
      run: async (...p: unknown[]) => {
        await this.gate();
        return stmt.run(...p);
      },
      get: async (...p: unknown[]) => {
        await this.gate();
        return stmt.get(...p);
      },
      all: async (...p: unknown[]) => {
        await this.gate();
        return stmt.all(...p);
      },
    };
  }

  async exec(sql: string): Promise<void> {
    await this.gate();
    return this.inner.exec(sql);
  }

  async close(): Promise<void> {
    return this.inner.close();
  }
}

