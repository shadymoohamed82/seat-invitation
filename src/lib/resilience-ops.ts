/**
 * Slow-operation metrics + Postgres classification
 * (Well-Architected slice A). Split from resilience.ts to keep
 * each module small; re-exported there so callers have one import.
 * Labels/durations only — never payloads, keys, SQL text or ids.
 */

/* ---- Slow-operation metrics hooks ---------------------------------- */

export const SLOW_OP_BUCKETS_MS = [10, 50, 100, 250, 500, 1_000, 2_500, 5_000] as const;
const MAX_OP_LABELS = 64;
const LABEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export interface OpStats {
  count: number;
  errors: number;
  slow: number;
  totalMs: number;
  maxMs: number;
  buckets: Record<string, number>;
}

const opStats = new Map<string, OpStats>();
type SlowHook = (label: string, durationMs: number) => void;
let slowHook: SlowHook | null = null;

/** Register the slow-op hook (e.g. a warn log). Label + duration only. */
export function onSlowOperation(hook: SlowHook | null): void {
  slowHook = hook;
}

function freshOpStats(): OpStats {
  const buckets: Record<string, number> = {};
  for (const b of SLOW_OP_BUCKETS_MS) buckets[`le_${b}`] = 0;
  buckets.gt_5000 = 0;
  return { count: 0, errors: 0, slow: 0, totalMs: 0, maxMs: 0, buckets };
}

/**
 * Record one operation's duration. Cardinality-capped like
 * metrics.ts: a hostile/buggy label stream lands in "__other__".
 */
export function recordOperation(
  label: string,
  durationMs: number,
  opts: { error?: boolean; slowThresholdMs?: number } = {},
): void {
  const key = LABEL_RE.test(label)
    ? opStats.has(label) || opStats.size < MAX_OP_LABELS
      ? label
      : "__other__"
    : "__other__";
  const stats = opStats.get(key) ?? freshOpStats();
  opStats.set(key, stats);
  const ms = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0;
  stats.count += 1;
  if (opts.error) stats.errors += 1;
  stats.totalMs += ms;
  stats.maxMs = Math.max(stats.maxMs, ms);
  const bound = SLOW_OP_BUCKETS_MS.find((b) => ms <= b);
  stats.buckets[bound === undefined ? "gt_5000" : `le_${bound}`] += 1;
  const slowThreshold = opts.slowThresholdMs ?? 1_000;
  if (ms >= slowThreshold) {
    stats.slow += 1;
    try {
      slowHook?.(key, Math.round(ms));
    } catch {
      /* a metrics hook must never fail the operation */
    }
  }
}

/** Time an operation, record it (success or error), rethrow as-is. */
export async function timedOperation<T>(
  label: string,
  slowThresholdMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now();
  try {
    const result = await fn();
    recordOperation(label, performance.now() - startedAt, { slowThresholdMs });
    return result;
  } catch (err) {
    recordOperation(label, performance.now() - startedAt, {
      error: true,
      slowThresholdMs,
    });
    throw err;
  }
}

export function operationMetricsSnapshot(): Record<string, OpStats> {
  const out: Record<string, OpStats> = {};
  for (const [label, stats] of opStats) {
    out[label] = { ...stats, buckets: { ...stats.buckets } };
  }
  return out;
}

/** Test seam. */
export function resetResilienceMetricsForTests(): void {
  opStats.clear();
  slowHook = null;
}

/* ---- Postgres error / statement classification ---------------------- */

/**
 * SQLSTATEs where the statement provably did not commit and a
 * retry can succeed: connection class 08*, too-many-connections
 * 53300, cannot-connect-now 57P03 (server starting/recovering),
 * serialization 40001 and deadlock 40P01 (the transaction was
 * rolled back by the server — but only retry those at the
 * TRANSACTION level, never a single statement inside a tx; the
 * pool wrapper only retries standalone read-only statements).
 * Deliberately excluded: 57014 query_canceled / statement timeout
 * (retrying a slow query doubles the load that made it slow) and
 * every constraint/data error (the DB answered; retry cannot help).
 */
const TRANSIENT_PG_CODES = new Set([
  "08000", "08001", "08003", "08004", "08006", "08007",
  "53300", "57P03", "40001", "40P01",
]);
const TRANSIENT_NODE_CODES = new Set([
  "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "EAI_AGAIN", "ENOTFOUND",
]);

export function isTransientPgError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string") {
    if (TRANSIENT_PG_CODES.has(code) || TRANSIENT_NODE_CODES.has(code)) return true;
    if (/^[0-9A-Z]{5}$/.test(code)) return false; // a real SQLSTATE we excluded
  }
  return /connection terminated|terminating connection|server closed the connection|timeout expired|connection timeout/i.test(
    err.message,
  );
}

/**
 * Conservative read-only check for retry eligibility: a plain
 * SELECT, or WITH … SELECT with no data-modifying CTE and no
 * locking clause. Anything unrecognised is treated as a write
 * (never retried) — false negatives cost a retry, false positives
 * could duplicate a write.
 */
export function isReadOnlySql(sql: string): boolean {
  const head = sql.replace(/^\s*(--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/g, "").trimStart();
  if (/^select\b/i.test(head)) {
    return !/\bfor\s+(update|share|no\s+key\s+update|key\s+share)\b/i.test(head)
      && !/\binto\b/i.test(head);
  }
  if (/^with\b/i.test(head)) {
    return /\bselect\b/i.test(head)
      && !/\b(insert|update|delete|merge)\b/i.test(head)
      && !/\bfor\s+(update|share)\b/i.test(head);
  }
  return false;
}

/** First SQL verb, for a metrics label. Never the SQL text itself. */
export function sqlVerb(sql: string): string {
  const match = /^\s*(?:--[^\n]*\n\s*)*([a-z]+)/i.exec(sql);
  const verb = match?.[1]?.toLowerCase() ?? "other";
  return LABEL_RE.test(verb) ? verb : "other";
}
