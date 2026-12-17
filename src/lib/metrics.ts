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
 * - The cost-ledger summary (cost-ledger.ts) is composed into the
 *   operator response by the route, NOT imported here: logger.ts
 *   imports this module and logger is reachable from client
 *   bundles, while cost-ledger is server-only (node:crypto).
 *   Importing it here broke the production build (CI340) — this
 *   module must stay free of node: imports, transitively.
 */
import { APP_VERSION } from "./version";

export const METRICS_MAX_LABELS = 64;
const OTHER = "__other__";
const LABEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

/** Health-probe latency buckets (upper bounds in ms, last = overflow). */
export const HEALTH_LATENCY_BUCKETS_MS = [10, 50, 100, 250, 500, 1_000, 2_000] as const;

/** Request latency buckets (upper bounds in ms, last = overflow). */
export const REQUEST_LATENCY_BUCKETS_MS =
  [10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000] as const;
/** DB query latency buckets (upper bounds in ms, last = overflow). */
export const DB_LATENCY_BUCKETS_MS =
  [1, 5, 10, 25, 50, 100, 250, 500, 1_000] as const;
/** A DB query at/over this is counted slow (operator smoke signal). */
export const DB_SLOW_MS = 250;
/** A request at/over this is counted slow. */
export const REQUEST_SLOW_MS = 1_000;

interface HealthStats {
  checks: number;
  ok: number;
  degraded: number;
  lastStatus: "ok" | "degraded" | null;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  latencyBuckets: Record<string, number>;
}

export interface RouteStats {
  requests: number;
  errors5xx: number;
  clientErrors4xx: number;
  slow: number;
  bytesOut: number;
  latencyBuckets: Record<string, number>;
}

export interface DbStats {
  queries: number;
  errors: number;
  slow: number;
  maxLatencyMs: number;
  latencyBuckets: Record<string, number>;
  /** Slow/error counts per sanitised operation label, capped. */
  slowByOperation: Record<string, number>;
}

interface Registry {
  startedAtMs: number;
  logCounts: Map<string, number>;
  errorCodes: Map<string, number>;
  health: HealthStats;
  requests: number;
  errors5xx: number;
  clientErrors4xx: number;
  slowRequests: number;
  bytesOut: number;
  requestLatency: Record<string, number>;
  routes: Map<string, RouteStats>;
  /** Ring of per-second request counts (60 slots) for throughput. */
  perSecond: number[];
  perSecondEpoch: number;
  db: DbStats;
  dbSlowByOp: Map<string, number>;
}

function freshBuckets(bounds: readonly number[]): Record<string, number> {
  const buckets: Record<string, number> = {};
  for (const bound of bounds) buckets[`le_${bound}`] = 0;
  buckets[`gt_${bounds[bounds.length - 1]}`] = 0;
  return buckets;
}

function bucketInto(
  buckets: Record<string, number>, bounds: readonly number[], ms: number,
): void {
  const bound = bounds.find((b) => ms <= b);
  buckets[bound === undefined ? `gt_${bounds[bounds.length - 1]}` : `le_${bound}`] += 1;
}

/** Approx percentile = upper bound of the bucket containing it. */
function percentileApprox(
  buckets: Record<string, number>, bounds: readonly number[], p: number,
): number | null {
  const total = Object.values(buckets).reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const target = Math.ceil(total * p);
  let seen = 0;
  for (const bound of bounds) {
    seen += buckets[`le_${bound}`] ?? 0;
    if (seen >= target) return bound;
  }
  return null; // in overflow bucket: honestly unknown, not invented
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
  return {
    startedAtMs: nowMs, logCounts: new Map(), errorCodes: new Map(),
    health: freshHealth(),
    requests: 0, errors5xx: 0, clientErrors4xx: 0, slowRequests: 0,
    bytesOut: 0,
    requestLatency: freshBuckets(REQUEST_LATENCY_BUCKETS_MS),
    routes: new Map(),
    perSecond: new Array(60).fill(0),
    perSecondEpoch: Math.floor(nowMs / 1_000),
    db: {
      queries: 0, errors: 0, slow: 0, maxLatencyMs: 0,
      latencyBuckets: freshBuckets(DB_LATENCY_BUCKETS_MS),
      slowByOperation: {},
    },
    dbSlowByOp: new Map(),
  };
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

const ID_SEGMENT_RE =
  /^([0-9]+|[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{16,}|[A-Za-z0-9_-]{24,})$/;

/**
 * Normalise a route to its template shape before it becomes a
 * label: id-like segments (numeric, UUID, long token) collapse to
 * ":id", so a caller passing a raw path cannot leak ids or blow
 * up label cardinality. Anything unrecognisable is "__other__".
 */
export function sanitiseRouteLabel(route: string | undefined): string {
  if (!route || route.length > 200 || !route.startsWith("/")) return OTHER;
  const segments = route.split("?")[0].split("/").filter(Boolean);
  if (segments.length === 0 || segments.length > 8) return OTHER;
  const out = segments.map((seg) => {
    if (seg.startsWith(":") || seg.startsWith("[")) return ":id";
    if (ID_SEGMENT_RE.test(seg)) return ":id";
    return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,40}$/.test(seg) ? seg : OTHER;
  });
  return `/${out.join("/")}`;
}

/**
 * Count one finished request: latency histogram, error class,
 * bytes out, per-route stats (cardinality-capped), and the
 * per-second ring behind requestsLastMinute. Route TEMPLATE only
 * (sanitised regardless); no ids, query strings, or payloads.
 */
export function recordRequest(input: {
  route: string;
  status: number;
  durationMs: number;
  bytesOut?: number;
  nowMs?: number;
}): void {
  const nowMs = input.nowMs ?? Date.now();
  const duration = Number.isFinite(input.durationMs) && input.durationMs >= 0
    ? input.durationMs : 0;
  const bytes = Number.isFinite(input.bytesOut) && (input.bytesOut ?? 0) > 0
    ? Math.floor(input.bytesOut as number) : 0;
  const is5xx = input.status >= 500 && input.status <= 599;
  const is4xx = input.status >= 400 && input.status <= 499;
  const slow = duration >= REQUEST_SLOW_MS;

  registry.requests += 1;
  if (is5xx) registry.errors5xx += 1;
  if (is4xx) registry.clientErrors4xx += 1;
  if (slow) registry.slowRequests += 1;
  registry.bytesOut += bytes;
  bucketInto(registry.requestLatency, REQUEST_LATENCY_BUCKETS_MS, duration);

  const epoch = Math.floor(nowMs / 1_000);
  const slot = ((epoch % 60) + 60) % 60;
  if (epoch !== registry.perSecondEpoch) {
    // Zero slots that have aged out since the last write.
    const gap = Math.min(60, Math.max(0, epoch - registry.perSecondEpoch));
    for (let i = 1; i <= gap; i++) {
      registry.perSecond[(((registry.perSecondEpoch + i) % 60) + 60) % 60] = 0;
    }
    registry.perSecondEpoch = epoch;
  }
  registry.perSecond[slot] += 1;

  let label = sanitiseRouteLabel(input.route);
  if (!registry.routes.has(label) && registry.routes.size >= METRICS_MAX_LABELS) {
    label = OTHER;
  }
  let route = registry.routes.get(label);
  if (!route) {
    route = {
      requests: 0, errors5xx: 0, clientErrors4xx: 0, slow: 0,
      bytesOut: 0, latencyBuckets: freshBuckets(REQUEST_LATENCY_BUCKETS_MS),
    };
    registry.routes.set(label, route);
  }
  route.requests += 1;
  if (is5xx) route.errors5xx += 1;
  if (is4xx) route.clientErrors4xx += 1;
  if (slow) route.slow += 1;
  route.bytesOut += bytes;
  bucketInto(route.latencyBuckets, REQUEST_LATENCY_BUCKETS_MS, duration);
}

/**
 * Count one DB query outcome. Operation is a coarse caller label
 * ("guests.list"), sanitised + capped; SQL text and parameters
 * never enter the registry. Slow queries (>= DB_SLOW_MS) are
 * counted per operation so the operator sees WHERE time goes.
 */
export function recordDbQuery(input: {
  operation?: string;
  durationMs: number;
  ok?: boolean;
}): void {
  const duration = Number.isFinite(input.durationMs) && input.durationMs >= 0
    ? input.durationMs : 0;
  const db = registry.db;
  db.queries += 1;
  if (input.ok === false) db.errors += 1;
  db.maxLatencyMs = Math.max(db.maxLatencyMs, Math.round(duration));
  bucketInto(db.latencyBuckets, DB_LATENCY_BUCKETS_MS, duration);
  if (duration >= DB_SLOW_MS) {
    db.slow += 1;
    bump(registry.dbSlowByOp, sanitiseLabel(input.operation));
  }
}

export interface MetricsSnapshot {
  /** Product release version (docs/versioning.md), not the API contract. */
  appVersion: string;
  /** Instance start (ISO); counters cover only the span since then. */
  startedAt: string;
  uptimeSeconds: number;
  logCounts: Record<string, number>;
  errorCodes: Record<string, number>;
  health: HealthStats;
  /** Request throughput/latency/errors since instance start. */
  requests: {
    total: number;
    errors5xx: number;
    clientErrors4xx: number;
    /** 5xx / total, 0 when no requests yet. */
    errorRate: number;
    slow: number;
    bytesOut: number;
    /** Requests in the trailing 60 s window (per-second ring). */
    lastMinute: number;
    /** Mean requests/minute since start (smoke signal only). */
    perMinuteAvg: number;
    latencyBuckets: Record<string, number>;
    /** Bucket-upper-bound approximations; null in overflow/none. */
    p50MsApprox: number | null;
    p95MsApprox: number | null;
    routes: Record<string, RouteStats>;
  };
  db: DbStats & {
    p50MsApprox: number | null;
    p95MsApprox: number | null;
  };
}

export function metricsSnapshot(nowMs: number = Date.now()): MetricsSnapshot {
  const uptimeSeconds = Math.max(0,
    Math.floor((nowMs - registry.startedAtMs) / 1_000));
  // Trailing-minute throughput: slots older than 60 s read as zero
  // even if no request has arrived to zero them.
  const epoch = Math.floor(nowMs / 1_000);
  const age = epoch - registry.perSecondEpoch;
  let lastMinute = 0;
  if (age < 60) {
    for (let i = 0; i < 60; i++) {
      const slotEpoch = registry.perSecondEpoch - i;
      if (epoch - slotEpoch >= 60) break;
      lastMinute += registry.perSecond[((slotEpoch % 60) + 60) % 60];
    }
  }
  const routes: Record<string, RouteStats> = {};
  for (const [label, stats] of registry.routes) {
    routes[label] = { ...stats, latencyBuckets: { ...stats.latencyBuckets } };
  }
  return {
    appVersion: APP_VERSION,
    startedAt: new Date(registry.startedAtMs).toISOString(),
    uptimeSeconds,
    logCounts: Object.fromEntries(registry.logCounts),
    errorCodes: Object.fromEntries(registry.errorCodes),
    health: { ...registry.health, latencyBuckets: { ...registry.health.latencyBuckets } },
    requests: {
      total: registry.requests,
      errors5xx: registry.errors5xx,
      clientErrors4xx: registry.clientErrors4xx,
      errorRate: registry.requests === 0
        ? 0 : registry.errors5xx / registry.requests,
      slow: registry.slowRequests,
      bytesOut: registry.bytesOut,
      lastMinute,
      perMinuteAvg: uptimeSeconds === 0
        ? registry.requests
        : Math.round((registry.requests / uptimeSeconds) * 60 * 100) / 100,
      latencyBuckets: { ...registry.requestLatency },
      p50MsApprox: percentileApprox(
        registry.requestLatency, REQUEST_LATENCY_BUCKETS_MS, 0.5),
      p95MsApprox: percentileApprox(
        registry.requestLatency, REQUEST_LATENCY_BUCKETS_MS, 0.95),
      routes,
    },
    db: {
      ...registry.db,
      latencyBuckets: { ...registry.db.latencyBuckets },
      slowByOperation: Object.fromEntries(registry.dbSlowByOp),
      p50MsApprox: percentileApprox(
        registry.db.latencyBuckets, DB_LATENCY_BUCKETS_MS, 0.5),
      p95MsApprox: percentileApprox(
        registry.db.latencyBuckets, DB_LATENCY_BUCKETS_MS, 0.95),
    },
  };
}

/** Test seam: reset counters and the instance clock. */
export function resetMetricsForTests(nowMs: number = Date.now()): void {
  registry = freshRegistry(nowMs);
}
