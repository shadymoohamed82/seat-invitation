/**
 * Transfer + isolation policy (Well-Architected slice B).
 *
 * One shared, pure policy for the things every list/export/heavy
 * route otherwise re-invents: bounded pagination, safe cache
 * headers, compression decisions, payload-size guards, heavy-work
 * admission (inline vs background), and per-tenant concurrency /
 * cost budgets so one noisy tenant cannot starve the rest.
 *
 * Laws:
 * - Bounded everything: page size, offset, cursor, payload bytes,
 *   tenant map cardinality, chunk count. Nothing unbounded rides
 *   a request path because a caller asked nicely.
 * - Private by default: cache headers are `no-store` unless the
 *   caller explicitly classifies the body public. Guest/door and
 *   credential-bearing bodies (entry codes, phones) are never
 *   public-cacheable through this helper.
 * - No automatic sending, no flag flips, no new infra: this module
 *   decides and measures; routes/jobs act. Compression uses the
 *   platform zlib only, and only above a size floor where it wins.
 * - Tenant keys are hashed before storage; raw ids never sit in
 *   limiter state or stats.
 */
import { createHash } from "node:crypto";
import { gzip } from "node:zlib";
import { promisify } from "node:util";

const gzipAsync = promisify(gzip);

/* Pagination */

export const PAGE_DEFAULT_LIMIT = 50;
export const PAGE_MAX_LIMIT = 200;
export const PAGE_MAX_OFFSET = 100_000;

export interface PageParams {
  limit: number;
  offset: number;
  /** Opaque keyset cursor (last seen sort key), or null. */
  cursor: string | null;
}

function clampInt(raw: string | number | null | undefined,
  fallback: number, min: number, max: number): number {
  const n = typeof raw === "number" ? raw
    : raw === null || raw === undefined || raw.trim() === ""
      ? NaN : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/**
 * Parse `?limit=&offset=&cursor=` from a query string or record.
 * Hostile values clamp, never throw and never widen: limit is
 * capped at PAGE_MAX_LIMIT, offset at PAGE_MAX_OFFSET (deep offset
 * scans are a DB cost attack; keyset cursor is the way past it).
 */
export function parsePageParams(
  input: URLSearchParams | Record<string, string | undefined>,
  opts: { defaultLimit?: number; maxLimit?: number } = {},
): PageParams {
  const get = (k: string): string | null =>
    input instanceof URLSearchParams ? input.get(k) : input[k] ?? null;
  const maxLimit = clampInt(opts.maxLimit, PAGE_MAX_LIMIT, 1, PAGE_MAX_LIMIT);
  const limit = clampInt(get("limit"),
    clampInt(opts.defaultLimit, PAGE_DEFAULT_LIMIT, 1, maxLimit),
    1, maxLimit);
  const offset = clampInt(get("offset"), 0, 0, PAGE_MAX_OFFSET);
  const rawCursor = get("cursor");
  const cursor = rawCursor !== null && decodeCursor(rawCursor) !== null
    ? rawCursor : null;
  return { limit, offset, cursor };
}

/** Opaque cursor: base64url of a versioned sort key. No ids in plain text beyond what the caller puts in the key. */
export function encodeCursor(sortKey: string): string {
  if (!sortKey || sortKey.length > 512) {
    throw new TypeError("cursor sortKey must be 1..512 chars");
  }
  return Buffer.from(JSON.stringify({ v: 1, k: sortKey }), "utf8")
    .toString("base64url");
}

export function decodeCursor(cursor: string): string | null {
  if (!cursor || cursor.length > 1024) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { v?: unknown; k?: unknown };
    return parsed.v === 1 && typeof parsed.k === "string"
      && parsed.k.length > 0 && parsed.k.length <= 512
      ? parsed.k : null;
  } catch {
    return null;
  }
}

export interface Page<T> {
  items: T[];
  limit: number;
  offset: number;
  /** Total when the caller counted it; null when unknown (keyset). */
  total: number | null;
  hasMore: boolean;
  nextCursor: string | null;
}

/**
 * Slice one page from an in-memory list. Fetches limit+1 logic
 * without a count query: hasMore is exact, nextCursor comes from
 * the last returned item's sort key when the caller supplies one.
 */
export function paginate<T>(
  all: readonly T[], params: PageParams,
  sortKeyOf?: (item: T) => string,
): Page<T> {
  const items = all.slice(params.offset, params.offset + params.limit);
  const hasMore = params.offset + items.length < all.length;
  const last = items[items.length - 1];
  return {
    items, limit: params.limit, offset: params.offset,
    total: all.length, hasMore,
    nextCursor: hasMore && last !== undefined && sortKeyOf
      ? encodeCursor(sortKeyOf(last)) : null,
  };
}

/** SQL fragment values for a bounded list query (parameterised by caller). */
export function pageSql(params: PageParams): { limit: number; offset: number } {
  // limit+1 lets the caller answer hasMore without COUNT(*).
  return { limit: params.limit + 1, offset: params.offset };
}

export function pageFromRows<T>(
  rows: readonly T[], params: PageParams,
  sortKeyOf?: (item: T) => string,
): Page<T> {
  const hasMore = rows.length > params.limit;
  const items = rows.slice(0, params.limit);
  const last = items[items.length - 1];
  return {
    items, limit: params.limit, offset: params.offset, total: null,
    hasMore,
    nextCursor: hasMore && last !== undefined && sortKeyOf
      ? encodeCursor(sortKeyOf(last)) : null,
  };
}

/* Cache headers + ETag */

export type CacheClass =
  /** Credential/PII-bearing or per-guest body. Never stored. */
  | "no-store"
  /** Authenticated but non-sensitive; browser-only, revalidate. */
  | "private"
  /** Public, changes often (openapi-style): short TTL + SWR. */
  | "public-short"
  /** Public, versioned/immutable URL only. */
  | "public-immutable";

const CACHE_CONTROL: Record<CacheClass, string> = {
  "no-store": "no-store",
  private: "private, max-age=0, must-revalidate",
  "public-short": "public, max-age=300, stale-while-revalidate=60",
  "public-immutable": "public, max-age=31536000, immutable",
};

export function cacheControlFor(cls: CacheClass): string {
  return CACHE_CONTROL[cls];
}

/**
 * Headers for a response body. `varyAcceptEncoding` is set when
 * compression may apply so a shared cache never serves gzip to a
 * client that did not ask for it.
 */
export function transferHeaders(opts: {
  cache: CacheClass;
  etag?: string;
  compressible?: boolean;
}): Record<string, string> {
  const headers: Record<string, string> = {
    "Cache-Control": cacheControlFor(opts.cache),
  };
  if (opts.etag) headers.ETag = opts.etag;
  if (opts.compressible) headers.Vary = "Accept-Encoding";
  return headers;
}

/** Strong ETag from body bytes (truncated sha256, quoted per RFC). */
export function etagForBody(body: string | Uint8Array): string {
  const digest = createHash("sha256").update(body).digest("hex");
  return `"${digest.slice(0, 32)}"`;
}

/** If-None-Match evaluation: `*`, lists, and weak validators. */
export function ifNoneMatchMatches(
  header: string | null | undefined, etag: string,
): boolean {
  if (!header) return false;
  const strip = (s: string) => s.trim().replace(/^W\//, "");
  const target = strip(etag);
  return header.split(",").some((part) => {
    const candidate = strip(part);
    return candidate === "*" || candidate === target;
  });
}

/* Compression decision */

export const COMPRESS_MIN_BYTES = 1_024;
export const COMPRESS_MAX_BYTES = 8 * 1024 * 1024;

const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|xhtml\+xml|csv)|image\/svg\+xml)/i;
const ALREADY_COMPRESSED = /^(image\/(png|jpeg|webp|avif|gif)|video\/|audio\/|application\/(zip|gzip|x-7z|pdf))/i;

export type CompressionDecision =
  | { compress: true; encoding: "gzip" }
  | { compress: false; reason:
      "too-small" | "too-large" | "incompressible-type"
      | "not-accepted" | "no-transform" | "range" };

/**
 * Decide gzip for a custom Response body (CSV/JSON exports).
 * Next's `compress: true` already covers framework responses;
 * this guards hand-built bodies and refuses where gzip loses:
 * tiny bodies, already-compressed media, range requests, and
 * `Cache-Control: no-transform` upstreams.
 */
export function compressionDecision(opts: {
  contentType: string;
  bytes: number;
  acceptEncoding: string | null | undefined;
  cacheControl?: string | null;
  range?: string | null;
}): CompressionDecision {
  if (opts.range) return { compress: false, reason: "range" };
  if (opts.cacheControl?.toLowerCase().includes("no-transform")) {
    return { compress: false, reason: "no-transform" };
  }
  if (!Number.isFinite(opts.bytes) || opts.bytes < COMPRESS_MIN_BYTES) {
    return { compress: false, reason: "too-small" };
  }
  if (opts.bytes > COMPRESS_MAX_BYTES) {
    return { compress: false, reason: "too-large" };
  }
  const type = opts.contentType.split(";")[0].trim();
  if (ALREADY_COMPRESSED.test(type) || !COMPRESSIBLE.test(type)) {
    return { compress: false, reason: "incompressible-type" };
  }
  const accepted = (opts.acceptEncoding ?? "").toLowerCase();
  const gzipOk = accepted.split(",").some((part) => {
    const [name, ...params] = part.trim().split(";");
    if (name !== "gzip" && name !== "*") return false;
    return !params.some((p) => /^q=0(\.0+)?$/.test(p.trim()));
  });
  if (!gzipOk) return { compress: false, reason: "not-accepted" };
  return { compress: true, encoding: "gzip" };
}

/** Async gzip (off the synchronous path), level 6, bounded input. */
export async function gzipBody(body: string | Uint8Array): Promise<Buffer> {
  const bytes = typeof body === "string" ? Buffer.byteLength(body) : body.length;
  if (bytes > COMPRESS_MAX_BYTES) {
    throw new TypeError(`body exceeds ${COMPRESS_MAX_BYTES} bytes; stream or background it`);
  }
  return gzipAsync(body, { level: 6 });
}

/* Payload + heavy-work admission */

export const INLINE_MAX_ROWS = 2_000;
export const INLINE_MAX_BYTES = 2 * 1024 * 1024;
export const BACKGROUND_MAX_ROWS = 200_000;
export const BACKGROUND_MAX_BYTES = 64 * 1024 * 1024;

export type WorkKind =
  | "read" | "export" | "import" | "backup" | "report"
  | "ai" | "vision" | "photo" | "seating" | "other";

const ALWAYS_BACKGROUND: ReadonlySet<WorkKind> = new Set([
  "backup", "vision",
]);

export type WorkPlan =
  | { mode: "inline"; reason: "small" }
  | { mode: "background"; reason: "heavy-kind" | "rows" | "bytes";
      chunks: number; chunkSize: number }
  | { mode: "reject"; reason: "too-large"; maxRows: number; maxBytes: number };

/**
 * Decide whether work may run on the request path. Small reads/
 * exports stay inline (a job round-trip would be slower and
 * worse UX); anything past the row/byte ceiling, and inherently
 * heavy kinds, go to a background job in bounded chunks; past
 * the background ceiling the answer is a plain reject, never an
 * unbounded run. Estimates are the caller's counts, not guesses
 * made here.
 */
export function planWork(opts: {
  kind: WorkKind;
  estimatedRows?: number;
  estimatedBytes?: number;
  chunkSize?: number;
}): WorkPlan {
  const rows = Math.max(0, Math.floor(opts.estimatedRows ?? 0));
  const bytes = Math.max(0, Math.floor(opts.estimatedBytes ?? 0));
  if (rows > BACKGROUND_MAX_ROWS || bytes > BACKGROUND_MAX_BYTES) {
    return { mode: "reject", reason: "too-large",
      maxRows: BACKGROUND_MAX_ROWS, maxBytes: BACKGROUND_MAX_BYTES };
  }
  const chunkSize = clampInt(opts.chunkSize, 500, 1, 5_000);
  const chunks = Math.max(1, Math.ceil(rows / chunkSize));
  if (ALWAYS_BACKGROUND.has(opts.kind)) {
    return { mode: "background", reason: "heavy-kind", chunks, chunkSize };
  }
  if (rows > INLINE_MAX_ROWS) {
    return { mode: "background", reason: "rows", chunks, chunkSize };
  }
  if (bytes > INLINE_MAX_BYTES) {
    return { mode: "background", reason: "bytes", chunks, chunkSize };
  }
  return { mode: "inline", reason: "small" };
}

/** Bounded [start, end) windows for chunked background processing. */
export function chunkWindows(
  total: number, chunkSize: number,
): Array<{ start: number; end: number }> {
  const n = Math.max(0, Math.floor(total));
  const size = clampInt(chunkSize, 500, 1, 5_000);
  const windows: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < n; start += size) {
    windows.push({ start, end: Math.min(n, start + size) });
  }
  return windows;
}

/* Noisy-neighbor isolation: per-tenant concurrency + cost budget */

const MAX_TRACKED_TENANTS = 4_096;
const tenantKey = (tenantId: string): string =>
  createHash("sha256").update(tenantId, "utf8").digest("hex").slice(0, 32);

export interface AcquireResult {
  allowed: boolean;
  reason: "ok" | "tenant-cap" | "global-cap" | "invalid-tenant";
  retryAfterSeconds: number;
  release: () => void;
}

export interface LimiterStats {
  inFlight: number;
  tenants: number;
  admitted: number;
  shedTenantCap: number;
  shedGlobalCap: number;
}

/**
 * Per-tenant concurrency gate for heavy work (export/import/AI/
 * photo). Rate limits bound request COUNT; this bounds simultaneous
 * expensive work, which is what actually starves neighbours on a
 * shared instance/DB pool. Reject-fast (shed with Retry-After)
 * rather than queue: an unbounded queue is just a slower outage,
 * and the caller can retry or background the job. Per-tenant cap
 * is strictly below the global cap, so no single tenant can hold
 * every slot. In-process by design (per instance, like metrics);
 * the DB-backed rate limiter remains the cross-instance bound.
 */
export class TenantConcurrencyLimiter {
  private perTenant = new Map<string, number>();
  private inFlight = 0;
  private admitted = 0;
  private shedTenant = 0;
  private shedGlobal = 0;
  readonly tenantCap: number;
  readonly globalCap: number;

  constructor(opts: { tenantCap?: number; globalCap?: number } = {}) {
    this.globalCap = clampInt(opts.globalCap, 8, 1, 256);
    this.tenantCap = Math.min(
      clampInt(opts.tenantCap, 2, 1, 64),
      Math.max(1, this.globalCap - 1),
    );
  }

  acquire(tenantId: string): AcquireResult {
    const noop = () => {};
    if (!tenantId?.trim()) {
      return { allowed: false, reason: "invalid-tenant",
        retryAfterSeconds: 0, release: noop };
    }
    if (this.inFlight >= this.globalCap) {
      this.shedGlobal += 1;
      return { allowed: false, reason: "global-cap",
        retryAfterSeconds: 5, release: noop };
    }
    const key = tenantKey(tenantId);
    const held = this.perTenant.get(key) ?? 0;
    if (held >= this.tenantCap) {
      this.shedTenant += 1;
      return { allowed: false, reason: "tenant-cap",
        retryAfterSeconds: 5, release: noop };
    }
    if (held === 0 && this.perTenant.size >= MAX_TRACKED_TENANTS) {
      // Cardinality guard: idle entries are pruned on release, so a
      // full map means real load; shed rather than grow unbounded.
      this.shedGlobal += 1;
      return { allowed: false, reason: "global-cap",
        retryAfterSeconds: 5, release: noop };
    }
    this.perTenant.set(key, held + 1);
    this.inFlight += 1;
    this.admitted += 1;
    let released = false;
    return {
      allowed: true, reason: "ok", retryAfterSeconds: 0,
      release: () => {
        if (released) return; // double-release never frees others
        released = true;
        this.inFlight = Math.max(0, this.inFlight - 1);
        const now = (this.perTenant.get(key) ?? 1) - 1;
        if (now <= 0) this.perTenant.delete(key);
        else this.perTenant.set(key, now);
      },
    };
  }

  /** Run fn under the gate; returns null when shed (caller 429s). */
  async run<T>(tenantId: string, fn: () => Promise<T>): Promise<T | null> {
    const slot = this.acquire(tenantId);
    if (!slot.allowed) return null;
    try { return await fn(); } finally { slot.release(); }
  }

  stats(): LimiterStats {
    return {
      inFlight: this.inFlight, tenants: this.perTenant.size,
      admitted: this.admitted, shedTenantCap: this.shedTenant,
      shedGlobalCap: this.shedGlobal,
    };
  }
}

/** Shared gate for heavy routes; construct your own in tests. */
export const heavyWorkLimiter = new TenantConcurrencyLimiter();

export interface CostDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Per-tenant weighted cost budget (token bucket): an export of
 * 5,000 rows costs more than a read, so count-based limits alone
 * under-price heavy tenants. Refills continuously; burst is the
 * bucket size. Deterministic given `nowMs` (injectable clock).
 */
export class TenantCostBudget {
  private buckets = new Map<string, { tokens: number; atMs: number }>();
  readonly capacity: number;
  readonly refillPerSecond: number;
  private now: () => number;

  constructor(opts: {
    capacity?: number; refillPerSecond?: number; now?: () => number;
  } = {}) {
    this.capacity = clampInt(opts.capacity, 100, 1, 100_000);
    this.refillPerSecond = Math.min(10_000,
      Math.max(0.001, opts.refillPerSecond ?? 100 / 60));
    this.now = opts.now ?? Date.now;
  }

  trySpend(tenantId: string, cost: number): CostDecision {
    if (!tenantId?.trim() || !Number.isFinite(cost) || cost <= 0) {
      return { allowed: false, remaining: 0, retryAfterSeconds: 0 };
    }
    const nowMs = this.now();
    const key = tenantKey(tenantId);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= MAX_TRACKED_TENANTS) this.prune(nowMs);
      bucket = { tokens: this.capacity, atMs: nowMs };
      this.buckets.set(key, bucket);
    }
    const elapsed = Math.max(0, nowMs - bucket.atMs) / 1_000;
    bucket.tokens = Math.min(this.capacity,
      bucket.tokens + elapsed * this.refillPerSecond);
    bucket.atMs = nowMs;
    if (cost > bucket.tokens) {
      const deficit = cost - bucket.tokens;
      return {
        allowed: false, remaining: Math.floor(bucket.tokens),
        retryAfterSeconds: Math.max(1,
          Math.ceil(deficit / this.refillPerSecond)),
      };
    }
    bucket.tokens -= cost;
    return { allowed: true, remaining: Math.floor(bucket.tokens),
      retryAfterSeconds: 0 };
  }

  private prune(nowMs: number): void {
    for (const [key, bucket] of this.buckets) {
      const refilled = bucket.tokens
        + ((nowMs - bucket.atMs) / 1_000) * this.refillPerSecond;
      if (refilled >= this.capacity) this.buckets.delete(key);
    }
  }

  stats(): { tenants: number; capacity: number; refillPerSecond: number } {
    return { tenants: this.buckets.size, capacity: this.capacity,
      refillPerSecond: this.refillPerSecond };
  }
}
