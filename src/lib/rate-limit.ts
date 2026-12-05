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
 * (`auth`, `authEvent`, `booking`, `checkin`, `doorPin`,
 * `resendEvent`) FAIL CLOSED — when the database is unreachable
 * the request is 429'd instead of letting an attacker through
 * during exactly the outage they'd exploit. `read` and `import`
 * fail OPEN onto the in-memory fallback, so the public site stays
 * readable and host work degrades to per-instance limiting
 * instead of 500ing. The in-memory map stays as that fallback
 * only.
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
import { getDb, type DbAdapter } from "./db";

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

/** Stale rows are pruned opportunistically, at most once a minute per process — best effort, never affects the result. */
let lastPruneAt = 0;
async function pruneStaleCounters(db: DbAdapter, now: number, windowMs: number): Promise<void> {
  if (now - lastPruneAt < 60_000) return;
  lastPruneAt = now;
  try {
    await db.prepare(`DELETE FROM rate_limit_counters WHERE window_start < ?`).run(
      now - windowMs,
    );
  } catch {
    // Best effort only — a failed prune must never fail a request.
  }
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
  await pruneStaleCounters(db, now, windowMs);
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
  // Opportunistic pruning so the map stays bounded.
  if (buckets.size > 10000) {
    for (const [k, b] of buckets) {
      if (b.hits.length === 0 || b.hits[b.hits.length - 1] < cutoff) {
        buckets.delete(k);
      }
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
  opts?: { failClosed?: boolean },
): Promise<RateLimitResult> {
  const now = Date.now();
  try {
    return await checkShared(key, limit, windowMs, now);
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
  /** Check-in (scan or typed): 60 per minute per identity. Fail-closed. */
  checkin: { limit: 60, windowMs: 60_000, failClosed: true },
  /** Guest-list import and other host mutations: 10 per minute per identity. Fail-open (memory fallback). */
  import: { limit: 10, windowMs: 60_000, failClosed: false },
  /** General read traffic: 120 per minute per identity. Fail-open (memory fallback). */
  read: { limit: 120, windowMs: 60_000, failClosed: false },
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
  /** Successful resend-my-link requests, per event (S-9 / P2-2):
   * 10 per minute per event + identity. Fail-closed. This is the
   * second tier — the global authEvent pre-limit still gates the
   * lookup first, so one event's rush cannot starve another's. */
  resendEvent: { limit: 10, windowMs: 60_000, failClosed: true },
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
  const result = await checkRateLimit(key, limit, windowMs, { failClosed });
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
