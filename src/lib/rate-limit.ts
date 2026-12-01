/**
 * Rate limiting — sliding window, in-memory.
 *
 * BEST PRACTICE (researched): an in-memory counter is correct for a
 * single-server deployment, but it is WRONG on serverless: every function
 * instance keeps its own counter, so a limit of N/min becomes N/min *per
 * instance*. The production path is a shared store with an atomic
 * increment — Upstash Redis (`@upstash/ratelimit`, sliding window) is the
 * standard choice for Next.js. This module keeps the same interface so the
 * swap is one file: replace `check` with the Upstash limiter and keep every
 * call site unchanged.
 *
 * Behaviour: reject with HTTP 429 and a `Retry-After` header. The window
 * is a sliding window (timestamps pruned on each check), which prevents the
 * boundary burst a fixed window allows. Entries are pruned so the map
 * cannot grow forever on a long-lived instance.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  hits: number[]; // epoch ms of each allowed hit inside the window
}

const buckets = new Map<string, Bucket>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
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
