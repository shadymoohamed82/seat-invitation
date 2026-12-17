/**
 * Operational metrics basics (engineering-maturity slice D).
 *
 * In-process counters only: no vendor, no account, no paid service,
 * nothing sent anywhere. The registry answers "is this instance
 * healthy and how much has it errored since it started?" for the
 * operator-gated GET /api/operator/metrics; public uptime checks
 * keep using the minimal GET /api/health (no counts leak there).
 *
 * Honest limits, by design:
 * - Per-instance and reset on every deploy/restart (serverless
 *   instances each count their own traffic). This is a smoke signal
 *   beside the structured logs, never a billing/analytics source.
 * - Counts and coarse latency buckets only — never messages, ids,
 *   routes with parameters, or any payload. Event/code labels are
 *   sanitised to a strict shape and each map is cardinality-capped
 *   with an "__other__" overflow bucket, so a buggy or hostile
 *   label stream cannot grow memory without bound (scale debt).
 * - Alerting stays prepare-only: Sentry DSN + uptime monitor were
 *   deferred by Shady until development finishes
 *   (docs/observability-setup.md); this module pages nobody.
 * - The snapshot also carries the cost-ledger summary (cost-ledger.ts:
 *   AI/deterministic/resource cost units, hashed event keys only) —
 *   same per-instance smoke-signal limits, operator-only surface.
 */
import {
  costSnapshot, resetCostLedgerForTests, type CostSnapshot,
} from "./cost-ledger";

export const METRICS_MAX_LABELS = 64;
const OTHER = "__other__";
const LABEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

/** Health-probe latency buckets (upper bounds in ms, last = overflow). */
export const HEALTH_LATENCY_BUCKETS_MS = [10, 50, 100, 250, 500, 1_000, 2_000] as const;

interface HealthStats {
  checks: number;
  ok: number;
  degraded: number;
  lastStatus: "ok" | "degraded" | null;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  latencyBuckets: Record<string, number>;
}

interface Registry {
  startedAtMs: number;
  logCounts: Map<string, number>;
  errorCodes: Map<string, number>;
  health: HealthStats;
}

function freshHealth(): HealthStats {
  const latencyBuckets: Record<string, number> = {};
  for (const bound of HEALTH_LATENCY_BUCKETS_MS) latencyBuckets[`le_${bound}`] = 0;
  latencyBuckets.gt_2000 = 0;
  return {
    checks: 0, ok: 0, degraded: 0,
    lastStatus: null, lastCheckedAt: null, lastLatencyMs: null,
    latencyBuckets,
  };
}

function freshRegistry(nowMs: number): Registry {
  return { startedAtMs: nowMs, logCounts: new Map(), errorCodes: new Map(), health: freshHealth() };
}

let registry: Registry = freshRegistry(Date.now());

function sanitiseLabel(label: string | undefined): string {
  return label !== undefined && LABEL_RE.test(label) ? label : OTHER;
}

function bump(map: Map<string, number>, label: string, overflow: string = OTHER): void {
  const key = map.has(label) || map.size < METRICS_MAX_LABELS ? label : overflow;
  map.set(key, (map.get(key) ?? 0) + 1);
}

/**
 * Count one structured log event (called from logger.ts, the single
 * funnel). Level + event name + error code only; the message and
 * meta never reach the registry.
 */
export function recordLogEvent(level: string, event: string, code?: string): void {
  const lvl = sanitiseLabel(level);
  bump(registry.logCounts, `${lvl}:${sanitiseLabel(event)}`, `${lvl}:${OTHER}`);
  if (level === "error" && code !== undefined) bump(registry.errorCodes, sanitiseLabel(code));
}

/** Count one /api/health database probe outcome with its latency. */
export function recordHealthProbe(ok: boolean, latencyMs: number, nowMs: number = Date.now()): void {
  const h = registry.health;
  const latency = Number.isFinite(latencyMs) && latencyMs >= 0 ? latencyMs : 0;
  h.checks += 1;
  if (ok) h.ok += 1; else h.degraded += 1;
  h.lastStatus = ok ? "ok" : "degraded";
  h.lastCheckedAt = new Date(nowMs).toISOString();
  h.lastLatencyMs = Math.round(latency);
  const bound = HEALTH_LATENCY_BUCKETS_MS.find((b) => latency <= b);
  h.latencyBuckets[bound === undefined ? "gt_2000" : `le_${bound}`] += 1;
}

export interface MetricsSnapshot {
  /** Instance start (ISO); counters cover only the span since then. */
  startedAt: string;
  uptimeSeconds: number;
  logCounts: Record<string, number>;
  errorCodes: Record<string, number>;
  health: HealthStats;
  /** Cost summary (cost-ledger.ts); hashed event keys, no raw ids. */
  cost: CostSnapshot;
}

export function metricsSnapshot(nowMs: number = Date.now()): MetricsSnapshot {
  return {
    startedAt: new Date(registry.startedAtMs).toISOString(),
    uptimeSeconds: Math.max(0, Math.floor((nowMs - registry.startedAtMs) / 1_000)),
    logCounts: Object.fromEntries(registry.logCounts),
    errorCodes: Object.fromEntries(registry.errorCodes),
    health: { ...registry.health, latencyBuckets: { ...registry.health.latencyBuckets } },
    cost: costSnapshot(),
  };
}

/** Test seam: reset counters, cost ledger, and the instance clock. */
export function resetMetricsForTests(nowMs: number = Date.now()): void {
  registry = freshRegistry(nowMs);
  resetCostLedgerForTests(nowMs);
}
