/**
 * Rate limiting — FIXED-WINDOW atomic counters, SHARED store (v2.8, backend wave Phase 1).
 *
 * The first version kept the counter in memory. That is correct on a
 * single server but WRONG on serverless: every function instance keeps
 * its own counter, so a limit of N/min becomes N/min *per instance*.
 * Live verification proved it — 70 rapid check-ins, zero 429s, the
 * burst spread across instances. v2.5 moved the counter into the
 * database every instance already shares (table `rate_limit_hits`,
 * one row per allowed hit inside the window, pruned on each check) —
 * but that check was three statements (prune → count → insert), so
 * two instances racing at the boundary could each admit one hit
 * (off by one or two, never a bypass).
 *
 * This version is exact at the boundary: one row per key in
 * `rate_limit_counters (key, window_start, count)`, claimed with a
 * SINGLE-statement upsert (`INSERT … ON CONFLICT DO UPDATE …
 * RETURNING`) whose window rollover is in the same statement as the
 * increment — one row lock, so two racing instances cannot reset
 * each other's counts. The same SQL runs on both stores (SQLite
 * dialect, `?` placeholders translated to `$n` for Postgres by
 * db.ts); the column references are table-qualified
 * (`rate_limit_counters.window_start`) because pg-mem treats the
 * unqualified names as ambiguous in the upsert — real Postgres
 * would accept either, but the qualified form is valid on both.
 *
 * Window semantics CHANGED with this rewrite: the old check was a
 * sliding window (timestamps pruned on each check); the atomic
 * counter is a FIXED window starting at the first hit. A fixed
 * window admits a boundary burst (up to 2× the limit across two
 * adjacent windows) that the sliding window prevented. That is the
 * accepted trade for exactness at the boundary (proposal 3, A).
 *
 * Failure mode is per preset (see LIMITS): abuse-sensitive presets
 * (`auth`, `authEvent`, `booking`, `checkin`, `checkinGlobal`, `doorPin`,
 * `resendEvent`) FAIL CLOSED — when the database is unreachable
 * the request is 429'd instead of letting an attacker through
 * during exactly the outage they'd exploit. `import` fails OPEN
 * onto the in-memory fallback, so host work degrades to
 * per-instance limiting instead of 500ing.
 *
 * X2 (Phase 2, option A — SEC-B approved, conditions 1–5): the
 * `read` preset is MEMORY-FIRST — it is served from the in-memory
 * limiter without ever touching the shared store, so a version /
 * dashboard poll no longer pays a counter upsert on the same
 * writer queue (SQLite mutex / pg pool) that holds and confirms
 * queue on. Same limit (120/min), same window (60 s), same keying
 * (`read:<scope>:<identity>`, including the `account:<id>`
 * identity) as on the store; only the store changes. The accepted
 * trade is per-instance buckets (N instances × 120/min instead of
 * 120/min shared) — the read cap protects AVAILABILITY (writer
 * queue + DB load), not confidentiality, and authorisation on
 * every read route is enforced independently of the limit, so
 * weakening read-limit exactness cannot disclose anything.
 * ONLY `read` is memory-first: every other preset stays on the
 * shared store, fail-closed where marked. `import` also stays
 * DB-backed (it guards a host write path). The in-memory map is
 * therefore the primary store for `read` and the outage fallback
 * for `import`; its existing 10k-key pruning stays.
 *
 * X2 does NOT fix the NAT 429s: seven viewers behind one NAT
 * still share one IP-keyed bucket per instance and still 429 at
 * the 7th viewer (that is X4's territory, and only for signed-in
 * viewers). Option B (batch/flush counter writes) was NOT
 * approved and is not built here.
 *
 * Table creation: `rate_limit_counters` arrives as migration
 * `migrations/002-rate-limit-counters.sql` (the durable record).
 * Because the migration runner lands in parallel with this change,
 * the table is ALSO created lazily here (`CREATE TABLE IF NOT
 * EXISTS`, once per database adapter) so a database that has never
 * run the migration still works — applying 002 afterwards is a
 * no-op. The old `rate_limit_hits` table was deliberately NOT
 * dropped here; it stayed until the new counter was proven live.
 * Migration 006 (S-11) is the drop — nothing in this file reads
 * the old table, and the drop itself is a versioned migration, not
 * a lazy DDL here.
 *
 * Keys: `{preset}:{scope}:{identity}`, where identity today is the
 * client IP from a Vercel-written header only (`x-vercel-forwarded-for`,
 * then `x-real-ip`, then — on Vercel only — the edge-overwritten
 * `x-forwarded-for`; a bare client-supplied X-Forwarded-For is never
 * trusted, see clientIdentity) plus an optional extra.
 * Per-account keying comes with host accounts (Phase 3): the key
 * format is extensible — pass `account:<id>` as the identity extra
 * (or extend clientIdentity) and the same presets, table and
 * statement work unchanged; no key-format migration is needed.
 *
 * Behaviour: reject with HTTP 429 and a `Retry-After` header.
 */
import crypto from "node:crypto";
import { getDb, type DbAdapter } from "./db";
import {
  RequestBudget,
  TenantFairBulkhead,
  recordOperation,
  withTimeout,
} from "./resilience";

/**
 * Hash a credential before it enters a rate-limit scope (eng-B):
 * scopes become rate_limit_counters.key rows (DB-backed presets)
 * and therefore backup content — a raw invite token there is a
 * live guest credential at rest outside the guests table. The
 * login/reset/resend routes already hash their scopes this way;
 * invite-token routes use this helper so the rule is one place.
 */
export function rateLimitScopeHash(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  /** True when the request was refused because the store was unreachable (fail-closed), not because the limit was hit. */
  failedClosed?: boolean;
}

interface Bucket {
  hits: number[]; // epoch ms of each allowed hit inside the window
}

const buckets = new Map<string, Bucket>();
export const MAX_MEMORY_BUCKETS = 10_000;

/** DDL for the counters table — identical to migrations/002-rate-limit-counters.sql
 * as widened by migrations/004-rate-limit-window-bigint.sql: window_start
 * is BIGINT (epoch milliseconds are ~1.8e12, far past the 32-bit INTEGER
 * ceiling — an INTEGER column made every upsert fail on real Postgres
 * while SQLite/pg-mem silently accepted it). */
const COUNTERS_DDL = `CREATE TABLE IF NOT EXISTS rate_limit_counters (
  key TEXT PRIMARY KEY,
  window_start BIGINT NOT NULL,
  count INTEGER NOT NULL
)`;

/** Adapters that already have the counters table (per adapter: tests swap adapters in-process). */
const countersTableReady = new WeakSet<DbAdapter>();

/** Idempotent, once per adapter. Throws when the database is unreachable — the caller decides fail-closed vs fallback. */
async function ensureCountersTable(db: DbAdapter): Promise<void> {
  if (countersTableReady.has(db)) return;
  // Probe first, create only when missing: pg-mem cannot parse
  // `CREATE TABLE IF NOT EXISTS` with column constraints when the
  // table already exists (it throws "parts have not been read by the
  // query planner"), while the same statement is a silent no-op on
  // SQLite and real Postgres. The probe is one cheap SELECT per
  // adapter; when it throws because the table is missing, the DDL
  // runs (and works — pg-mem accepts it when the table is absent).
  // When the probe throws because the store is unreachable, the DDL
  // throws too, and the failure propagates to the caller.
  try {
    await db.prepare(`SELECT 1 FROM rate_limit_counters LIMIT 1`).get();
  } catch {
    await db.exec(COUNTERS_DDL);
  }
  countersTableReady.add(db);
}

/**
 * Single-statement atomic claim. `cutoff = now - windowMs`: when the
 * stored window started before the cutoff, the counter resets to 1
 * and the window restarts at `now` — in the SAME statement as the
 * increment, under the same row lock. Returns the post-claim count
 * and window start, so the allow/deny decision and the Retry-After
 * come from the same atomic read.
 */
const CLAIM_SQL = `INSERT INTO rate_limit_counters (key, window_start, count) VALUES (?, ?, 1)
ON CONFLICT(key) DO UPDATE SET count = CASE WHEN rate_limit_counters.window_start < ? THEN 1 ELSE rate_limit_counters.count + 1 END, window_start = CASE WHEN rate_limit_counters.window_start < ? THEN ? ELSE rate_limit_counters.window_start END
RETURNING rate_limit_counters.count, rate_limit_counters.window_start`;

/**
 * Stale rows are pruned opportunistically, at most once a minute
 * per process — best effort, never affects the result.
 *
 * The cutoff is the LONGEST window of any preset (today the 24 h
 * daily cap), never the calling preset's own window. A 60 s check
 * used to delete every row older than 60 s, which wiped the 24 h
 * daily buckets, the 10 min injection-burst buckets and the
 * day-keyed AI budget counter (window_start = UTC midnight) on
 * nearly every request — so none of those guards could ever trip
 * (caught by tests/ai/budget.test.ts: a vision call reset a
 * 9-count budget row to 1). A row is only stale when it is older
 * than every preset's window; the atomic claim already resets a
 * stale window in-statement, so the prune is hygiene only and may
 * lag by up to a day.
 */
let lastPruneAt = 0;
async function pruneStaleCounters(db: DbAdapter, now: number): Promise<void> {
  if (now - lastPruneAt < 60_000) return;
  lastPruneAt = now;
  try {
    const longestWindowMs = Math.max(...Object.values(LIMITS).map((l) => l.windowMs));
    await db.prepare(`DELETE FROM rate_limit_counters WHERE window_start < ?`).run(
      now - longestWindowMs,
    );
  } catch {
    // Best effort only — a failed prune must never fail a request.
  }
}

/**
 * Well-Architected A bounds for the shared-store claim. The claim
 * used to wait unboundedly behind a hung DB (pool query_timeout
 * was the only bound: 120 s of request lifecycle spent deciding a
 * 429). Now: one 5 s budget covering queue + claim (long enough
 * for a Neon scale-to-zero resume, short enough to fail closed
 * usefully), and a tenant-fair bulkhead so counter claims can
 * never occupy the whole pool queue ahead of booking/door work:
 * at most 4 claims in flight per instance (pool max is 2, so at
 * most 2 claimants queue in the pool), at most 2 per bucket,
 * queue 64, then shed to the preset's fail mode. Fairness unit
 * is the bucket key (hashed — the raw key carries IP/account and
 * is never logged); aggregate per-account fairness needs uniform
 * account identity from routes and is named as follow-up in
 * docs/well-architected-a.md. The claim is NEVER retried: the
 * upsert increments, a retry would double-count.
 */
export const RATE_LIMIT_STORE_BUDGET_MS = 5_000;
export const RATE_LIMIT_SLOW_MS = 500;
const storeBulkhead = new TenantFairBulkhead("rate-limit-store", {
  maxConcurrent: 4,
  maxQueue: 64,
  maxPerTenant: 2,
});
export function rateLimitStoreHealth() {
  return storeBulkhead.snapshot();
}

type SharedCheck = (
  key: string,
  limit: number,
  windowMs: number,
  now: number,
) => Promise<RateLimitResult>;
let sharedCheckOverride: SharedCheck | null = null;
/** Test seam (the __setDbForTests precedent): swap the store claim. */
export function __setRateLimitStoreForTests(fn: SharedCheck | null): void {
  sharedCheckOverride = fn;
}

/** Shared-store check: one atomic upsert on the shared DB. */
async function checkShared(
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): Promise<RateLimitResult> {
  const db = await getDb();
  await ensureCountersTable(db);
  const cutoff = now - windowMs;
  const claimed = await db
    .prepare(CLAIM_SQL)
    .get(key, now, cutoff, cutoff, now) as
    | { count: number; window_start: number }
    | undefined;
  if (!claimed) {
    // The upsert returned no row — the store did not claim the hit.
    // Treat it as a store failure so the caller can fail closed.
    throw new Error("Rate-limit counter claim returned no row");
  }
  await pruneStaleCounters(db, now);
  const count = Number(claimed.count);
  const windowStart = Number(claimed.window_start);
  if (count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((windowStart + windowMs - now) / 1000),
      ),
    };
  }
  return { allowed: true, remaining: limit - count, retryAfterSeconds: 0 };
}

/** In-memory check: the fallback when the database is unreachable (read/import only — see checkRateLimit). */
function checkMemory(
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): RateLimitResult {
  const cutoff = now - windowMs;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { hits: [] };
    buckets.set(key, bucket);
  }
  bucket.hits = bucket.hits.filter((t) => t > cutoff);
  if (bucket.hits.length >= limit) {
    const oldest = bucket.hits[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000),
    );
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  bucket.hits.push(now);
  // Hard memory bound (Well-Architected A): the old prune only
  // removed EXPIRED buckets, so key rotation (fresh IP/scope per
  // request) grew the map without bound inside one window — a
  // memory-exhaustion vector on the memory-first presets. Now:
  // expired buckets first, then oldest-inserted until at cap.
  // Evicting a live bucket resets its count (the accepted trade:
  // bounded memory over perfect per-instance counting, and only
  // under >10k distinct live buckets on one instance).
  if (buckets.size > MAX_MEMORY_BUCKETS) {
    for (const [k, b] of buckets) {
      if (buckets.size <= MAX_MEMORY_BUCKETS) break;
      if (b.hits.length === 0 || b.hits[b.hits.length - 1] < cutoff) {
        buckets.delete(k);
      }
    }
    for (const k of buckets.keys()) {
      if (buckets.size <= MAX_MEMORY_BUCKETS) break;
      if (k !== key) buckets.delete(k);
    }
  }
  return {
    allowed: true,
    remaining: limit - bucket.hits.length,
    retryAfterSeconds: 0,
  };
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  opts?: {
    failClosed?: boolean;
    memoryFirst?: boolean;
    /** Test/override seam for the store budget; routes use the default. */
    storeBudgetMs?: number;
  },
): Promise<RateLimitResult> {
  const now = Date.now();
  if (opts?.memoryFirst) {
    // X2 (Phase 2, option A): the `read` preset never touches the
    // shared store — polls are served from the per-instance
    // in-memory limiter (same limit, window and key as the store;
    // sliding-window shape, which can only be stricter than the
    // store's fixed window at a boundary, never looser). No DB
    // call is made here at all, so a booking burst cannot slow a
    // poll and a poll cannot slow a booking. The failClosed flag
    // is irrelevant on this path: the memory limiter is always
    // available, so there is no outage mode to fail in.
    return checkMemory(key, limit, windowMs, now);
  }
  try {
    // One budget for queue + claim. On timeout the underlying
    // upsert may still land and count the hit — conservative
    // (never under-counts abuse), and the preset fail mode below
    // decides the response. Bulkhead shed/timeout lands in the
    // same catch: fail-closed presets 429, `import` degrades to
    // the memory limiter. No retry (increment is not idempotent).
    const budget = new RequestBudget(opts?.storeBudgetMs ?? RATE_LIMIT_STORE_BUDGET_MS);
    const claim = sharedCheckOverride ?? checkShared;
    return await withTimeout("rate-limit-store", budget.remainingMs(), () =>
      storeBulkhead.run(
        rateLimitScopeHash(key).slice(0, 16),
        () => {
          budget.assertAlive("rate-limit-store");
          return claim(key, limit, windowMs, now);
        },
        // Queue wait is bounded by the same budget, and the entry
        // is REMOVED on timeout — no zombie claim executing later.
        { queueTimeoutMs: budget.remainingMs() },
      ),
    );
  } catch {
    if (opts?.failClosed) {
      // Abuse-sensitive preset + unreachable store: refuse rather
      // than let the request through uncounted. Retry-After is the
      // full window — the caller retries after the outage may pass.
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
        failedClosed: true,
      };
    }
    // The database is unreachable — limit per instance instead of
    // failing open or 500ing the request.
    return checkMemory(key, limit, windowMs, now);
  }
}

/**
 * Per-route presets. `failClosed` is the DB-unreachable behaviour:
 * true refuses (429) for abuse-sensitive presets, false falls back
 * to the per-instance in-memory limiter so the public site stays
 * readable during an outage.
 */
export const LIMITS = {
  /** Guest hold/confirm/decline: 20 attempts per minute per identity. Fail-closed. */
  booking: { limit: 20, windowMs: 60_000, failClosed: true },
  /** Check-in (scan or typed): 60 per minute per identity. Fail-closed.
   * X5 follow-up (Q1 decision (i)): this preset is now the PER-EVENT
   * tier only. The global tier moved to `checkinGlobal` (120/min)
   * below — do NOT raise this limit to 120, that would raise the
   * per-event tier too and silently drop the per-event isolation. */
  checkin: { limit: 60, windowMs: 60_000, failClosed: true },
  /** Check-in GLOBAL backstop (X5 follow-up, Q1 decision (i)): 120 per
   * minute per identity. Fail-closed. Used ONLY by the global tier of
   * POST /api/checkin and POST /api/checkin/manual, scope `checkin`
   * (key `checkinGlobal:checkin:<identity>`). With global 120 /
   * per-event 60, the per-event tier binds first for any single event
   * and the global tier binds only on aggregate across events plus
   * unscoped scans (120 = two full events) — two venues sharing one
   * NAT at realistic pace (80/min combined) no longer 429 each
   * other, while the aggregate cap survives. */
  checkinGlobal: { limit: 120, windowMs: 60_000, failClosed: true },
  /** Check-in with a VERIFIED door credential (perf slice
   * 2026-12-19): 300/min per event + identity, fail-closed. The
   * 60/min `checkin` tier is an abuse guard for anonymous entry-code
   * guessing (codes carry ~29.7 bits), NOT a product limit — but it
   * also capped a real multi-lane door behind one venue NAT at
   * 1 scan/sec. A verified 256-bit door credential is a different
   * trust class: guessing it is infeasible, so its budget is sized
   * for the door itself (300/min = 5/sec sustained per event, ~8-10
   * lanes at human scan pace). Only a credential that verifies
   * FOR THIS EVENT earns this tier; absent/wrong/cross-event stays
   * on the anonymous 60/120 tiers exactly as before. */
  checkinDoor: { limit: 300, windowMs: 60_000, failClosed: true },
  /** Verified-door GLOBAL backstop: 600/min per identity (two large
   * events sharing one venue NAT at full door pace), fail-closed. */
  checkinDoorGlobal: { limit: 600, windowMs: 60_000, failClosed: true },
  /** Guest-list import and other host mutations: 10 per minute per identity.
   * DB-backed (X2: stays on the shared store — it guards a host write path;
   * fail-open to the memory fallback only when the store is unreachable). */
  import: { limit: 10, windowMs: 60_000, failClosed: false },
  /** General read traffic: 120 per minute per identity. MEMORY-FIRST (X2):
   * served from the per-instance in-memory limiter, never the shared store —
   * polls stop paying a counter upsert on the booking writer's queue.
   * Same limit/window/keying as before; only the store changed. */
  read: { limit: 120, windowMs: 60_000, failClosed: false },
  /** Expensive reads (SaaS-eng slice): full CSV export, operator
   * aggregates/queues/search (each also writes an audit row), and
   * private photo decode. These rode `read` — memory-first, so the
   * effective cap was 120/min PER INSTANCE and grew with scale-out,
   * exactly backwards for the heaviest queries. 30/min on the shared
   * store, fail-closed (the data needs the DB anyway); a human
   * exporting or operating never approaches it, no UI polls these. */
  expensiveRead: { limit: 30, windowMs: 60_000, failClosed: true },
  /** Public asset bytes (venue photo, OpenAPI contract, provider
   * status): cacheable and guest-facing, so the bound is generous
   * (a venue NAT full of guests first-loading one photo must not
   * 429) and MEMORY-FIRST like `read` — no DB counter on a cache
   * asset, and no account lookup. It exists to bound cache-bypass
   * origin hits (random query strings forcing DB + base64 decode),
   * not to meter guests. */
  asset: { limit: 600, windowMs: 60_000, failClosed: false },
  /** Auth-sensitive endpoints that are NOT per-event (deputy provisioning): 10 per minute per identity. Fail-closed. */
  auth: { limit: 10, windowMs: 60_000, failClosed: true },
  /** Auth-sensitive endpoints keyed per event (host-secret provision/regenerate, recovery-code use): 5 per minute per event + identity. Fail-closed. */
  authEvent: { limit: 5, windowMs: 60_000, failClosed: true },
  /** Door-PIN guessing on the PIN-gated read endpoints (S-8 / P2-1):
   * 10 wrong PINs per minute per event + identity. Fail-closed.
   * Only FAILED PIN attempts consume this budget (the routes count
   * a hit after doorPinMatches says no) — the door's 3 s poll sends
   * the correct PIN on every tick, so legitimate polling never
   * touches it and a real door team can never be locked out by
   * polling. The two PIN-gated read endpoints share one scope per
   * event (`door-pin:<eventId>`), so guessing through either one
   * spends the same 10/min. */
  doorPin: { limit: 10, windowMs: 60_000, failClosed: true },
  /** Verified-credential door reads: 300/min/event+identity (~15 NAT polling lanes), memory-first like `read`. */
  doorRead: { limit: 300, windowMs: 60_000, failClosed: false },
  /** Successful resend-my-link requests, per event (S-9 / P2-2):
   * 10 per minute per event + identity. Fail-closed. This is the
   * second tier — the global authEvent pre-limit still gates the
   * lookup first, so one event's rush cannot starve another's. */
  resendEvent: { limit: 10, windowMs: 60_000, failClosed: true },
  /** AI writing assistant (Direction 3, stage 1): 10 drafts per minute
   * per scope. Fail-closed (abuse-sensitive: model cost + injection
   * surface). The chat route (assistant panel, 2026-12-11) claims
   * the same preset on its own scope string (`ai-chat:<scopeHash>`),
   * so the panel and the kept-alive write route do not share a
   * bucket. */
  aiWrite: { limit: 10, windowMs: 60_000, failClosed: true },
  /** AI guest Q&A (Direction 3, stage 2): 20 questions per minute
   * per guest token. Fail-closed. Wired by the chat route's shedding
   * order (D-AI2) from the shell step; the stage-2 route lands later. */
  aiGuestQa: { limit: 20, windowMs: 60_000, failClosed: true },
  /** AI organizer data-query (Direction 3, stage 3): 30 queries per
   * minute per account. Fail-closed. Wired by the chat route's
   * shedding order (D-AI2) from the shell step; the stage-3 route
   * lands later. */
  aiOrgQuery: { limit: 30, windowMs: 60_000, failClosed: true },
  /** AI guest Q&A daily cap (D-AI9): 20 questions per day per guest
   * token. Fail-closed. */
  aiGuestQaDaily: { limit: 20, windowMs: 86_400_000, failClosed: true },
  /** AI writing assistant daily cap: 100 drafts per day per scope.
   * Fail-closed. Hitting it is R-QUOTA with "tomorrow" wording. */
  aiWriteDaily: { limit: 100, windowMs: 86_400_000, failClosed: true },
  /** AI injection burst: 3 R-INJ refusals per 10 min per scope, then
   * R-QUOTA. Fail-closed. */
  aiInjBurst: { limit: 3, windowMs: 600_000, failClosed: true },
} as const;

export type RateLimitPresetName = keyof typeof LIMITS;

/**
 * Preset-based check used by API routes. Returns `{ limited, retryAfterSeconds, failedClosed }`
 * so the route can answer 429 + Retry-After. `failedClosed` is true
 * only when the store was unreachable and the preset refuses on
 * that basis — the 429 response is the same either way.
 */
export async function isRateLimited(
  key: string,
  preset: RateLimitPresetName,
): Promise<{
  limited: boolean;
  retryAfterSeconds: number;
  failedClosed: boolean;
}> {
  const { limit, windowMs, failClosed } = LIMITS[preset];
  // X2: `read` (and `asset`/`doorRead`, same rationale) is memory-first. Every other preset
  // (booking, checkin, checkinGlobal, auth, authEvent, doorPin,
  // resendEvent, and import) keeps the shared-store path with its
  // fail-closed / fail-open behaviour unchanged.
  const startedAt = performance.now();
  const result = await checkRateLimit(key, limit, windowMs, {
    failClosed,
    memoryFirst: preset === "read" || preset === "asset" || preset === "doorRead",
  });
  // Slow-check metrics hook: preset label + duration only, never the key.
  recordOperation(`ratelimit.${preset}`, performance.now() - startedAt, {
    error: result.failedClosed === true,
    slowThresholdMs: RATE_LIMIT_SLOW_MS,
  });
  return {
    limited: !result.allowed,
    retryAfterSeconds: result.retryAfterSeconds,
    failedClosed: result.failedClosed ?? false,
  };
}

/**
 * Best-effort client identity — trust ONLY a proxy-written value
 * (Wave 5, P2-13). The old code took the FIRST hop of
 * X-Forwarded-For, but that header is client-supplied text: anyone
 * could send `X-Forwarded-For: <fresh-ip>` per request and get a
 * fresh rate-limit bucket each time, or sit in another IP's bucket.
 *
 * Vercel's own docs (Request headers, 2026-12-03) say the edge
 * OVERWRITES X-Forwarded-For and "do[es] not forward external IPs
 * ... to prevent IP spoofing", that `x-vercel-forwarded-for` is
 * identical to it but survives a proxy on top of Vercel, and that
 * `x-real-ip` is identical too. So the trust order is:
 *   1. `x-vercel-forwarded-for` (Vercel-set, single IP) — first,
 *      because it survives a proxy-on-top rewriting X-Forwarded-For;
 *   2. `x-real-ip` (Vercel-set, single IP);
 *   3. `x-forwarded-for` ONLY when actually running on Vercel
 *      (`VERCEL` env set), where the edge overwrote it;
 *   4. otherwise "unknown" — one shared bucket. Off Vercel there is
 *      no trusted proxy in front (local dev, self-hosted, tests), so
 *      a bare X-Forwarded-For is untrusted input and is ignored
 *      entirely. "unknown" is fail-SAFE: every direct client shares
 *      one bucket, so the limit can only get stricter, never looser.
 * A value is accepted only when it is a SINGLE IP literal — a
 * comma-separated chain is never trusted as-is.
 * The `extra` slot is where per-account keying plugs in (Phase 3):
 * pass `account:<id>` and the key becomes per-account instead of
 * per-IP, with no change to the presets, table or statement.
 *
 * Test harnesses simulate the Vercel edge by sending
 * `x-vercel-forwarded-for` (see tests/rate-limit-spoof.test.ts and
 * the req() helpers in auth-matrix / change-booking): setting
 * X-Forwarded-For alone no longer identifies a caller.
 */
const IPV4_RE =
  /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** A single IP literal, or null when the value is absent, chained, or not an IP. */
function singleIp(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value || value.includes(",") || /\s/.test(value)) return null;
  const bare = value.toLowerCase().startsWith("::ffff:")
    ? value.slice("::ffff:".length)
    : value;
  if (IPV4_RE.test(bare)) return bare;
  if (bare.includes(":") && /^[0-9a-fA-F:.]+$/.test(bare)) return bare.toLowerCase();
  return null;
}

export function clientIdentity(req: Request, extra = ""): string {
  const onVercel = process.env.VERCEL !== undefined && process.env.VERCEL !== "";
  const ip =
    singleIp(req.headers.get("x-vercel-forwarded-for")) ??
    singleIp(req.headers.get("x-real-ip")) ??
    (onVercel ? singleIp(req.headers.get("x-forwarded-for")) : null) ??
    "unknown";
  return `${ip}:${extra}`;
}
