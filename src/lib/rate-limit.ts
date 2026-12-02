/**
 * Rate limiting — sliding window, SHARED store (v2.5, B).
 *
 * The first version kept the counter in memory. That is correct on a
 * single server but WRONG on serverless: every function instance keeps
 * its own counter, so a limit of N/min becomes N/min *per instance*.
 * Live verification proved it — 70 rapid check-ins, zero 429s, the
 * burst spread across instances. So the counter now lives in the
 * database every instance already shares (table `rate_limit_hits`,
 * one row per allowed hit inside the window, pruned on each check).
 * No new vendor, no new env var: the same Postgres the product
 * already runs on. The in-memory map stays as a fallback — if the
 * database check itself throws, requests are still limited per
 * instance instead of failing open or 500ing.
 *
 * Exactness: prune → count → insert is three statements, so two
 * instances racing at the boundary can each admit one hit (off by
 * one or two in a race, never a bypass — the over-admitted rows
 * count against the same window). An atomic-increment store
 * (Upstash Redis) would be exact; this is the shared-store fix at
 * demo scale, with the same interface so a swap stays one file.
 *
 * Behaviour: reject with HTTP 429 and a `Retry-After` header. The
 * window is a sliding window (timestamps pruned on each check),
 * which prevents the boundary burst a fixed window allows.
 */
import { getDb, row } from "./db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  hits: number[]; // epoch ms of each allowed hit inside the window
}

const buckets = new Map<string, Bucket>();

/** Shared-store check: prune → count → insert, on the shared DB. */
function checkShared(
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): RateLimitResult {
  const db = getDb();
  const cutoff = now - windowMs;
  db.prepare(`DELETE FROM rate_limit_hits WHERE key = ? AND ts < ?`).run(
    key,
    cutoff,
  );
  const counted = row<{ n: number; oldest: number | null }>(
    db
      .prepare(
        `SELECT COUNT(*) AS n, MIN(ts) AS oldest FROM rate_limit_hits WHERE key = ?`,
      )
      .get(key),
  );
  const hits = counted?.n ?? 0;
  if (hits >= limit) {
    const oldest = counted?.oldest ?? now;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000),
      ),
    };
  }
  db.prepare(`INSERT INTO rate_limit_hits (key, ts) VALUES (?, ?)`).run(
    key,
    now,
  );
  return { allowed: true, remaining: limit - hits - 1, retryAfterSeconds: 0 };
}

/** In-memory check: the fallback when the database is unreachable. */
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

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  try {
    return checkShared(key, limit, windowMs, now);
  } catch {
    // The database is unreachable — limit per instance instead of
    // failing open or 500ing the request.
    return checkMemory(key, limit, windowMs, now);
  }
}

/** Per-route presets. Booking/check-in are the abuse-sensitive ones. */
export const LIMITS = {
  /** Guest hold/confirm/decline: 20 attempts per minute per identity. */
  booking: { limit: 20, windowMs: 60_000 },
  /** Check-in (scan or typed): 60 per minute per identity. */
  checkin: { limit: 60, windowMs: 60_000 },
  /** Guest-list import: 10 per minute per identity. */
  import: { limit: 10, windowMs: 60_000 },
  /** General read traffic: 120 per minute per identity. */
  read: { limit: 120, windowMs: 60_000 },
} as const;

export type RateLimitPresetName = keyof typeof LIMITS;

/**
 * Preset-based check used by API routes. Returns `{ limited, retryAfterSeconds }`
 * so the route can answer 429 + Retry-After. When the production store
 * replaces `checkRateLimit` (see module header), this signature stays.
 */
export function isRateLimited(
  key: string,
  preset: RateLimitPresetName,
): { limited: boolean; retryAfterSeconds: number } {
  const { limit, windowMs } = LIMITS[preset];
  const result = checkRateLimit(key, limit, windowMs);
  return { limited: !result.allowed, retryAfterSeconds: result.retryAfterSeconds };
}

/** Best-effort client identity: first hop of X-Forwarded-For, else "unknown". */
export function clientIdentity(req: Request, extra = ""): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  return `${ip}:${extra}`;
}
