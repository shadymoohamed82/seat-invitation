/**
 * Bounded TTL LRU cache for deterministic / AI PROPOSAL results.
 *
 * Safety by construction:
 * - Tenant-scoped keys are required: the key is
 *   sha256(tenantId \0 kind \0 stable(input)), so a cross-tenant
 *   hit is impossible — a different tenant hashes to a different
 *   key, there is no shared namespace to leak through.
 * - No raw text or PII is retained in keys (hash only) and values
 *   are refused if they carry PII-shaped keys (guest/name/email/
 *   phone/token/secret/password/pin) at any depth, or exceed the
 *   size bound. Callers cache proposals (ids/counts), not people.
 * - Only allowlisted proposal kinds may be cached. Approvals,
 *   writes and sends are refused outright — a cached approval
 *   would bypass human approval and business rules, and a cached
 *   send would break "no automatic sending, ever". Unknown kinds
 *   are refused too (allowlist, not denylist).
 * - Bounded: max entries with LRU eviction, per-entry TTL, hit /
 *   miss / refusal / eviction / expiration counters for honesty
 *   about whether the cache actually helps.
 *
 * In-memory per process only (no paid service, no new infra): a
 * restart simply cold-starts. Values are deep-copied through JSON
 * on set and get, so callers can never mutate a cached proposal
 * that another request will read.
 */
import { createHash } from "node:crypto";

export const CACHEABLE_KINDS = [
  "deterministic-proposal", "ai-proposal",
  "design-proposal", "vision-layout",
] as const;
export type CacheableKind = typeof CACHEABLE_KINDS[number];

export const FORBIDDEN_CACHE_KINDS = [
  "approval", "write", "send", "execution",
] as const;

const PII_KEYS = new Set([
  "guest", "guestname", "guest_name", "name", "email", "phone",
  "token", "secret", "password", "pin", "whatsapp",
]);
const MAX_VALUE_BYTES = 16_384;
const DEFAULT_MAX_ENTRIES = 256;
const DEFAULT_TTL_MS = 5 * 60_000;

export interface CacheStats {
  size: number; maxEntries: number;
  hits: number; misses: number; sets: number;
  refusals: number; evictions: number; expirations: number;
}

export type CacheSetResult =
  | { ok: true; key: string }
  | { ok: false; reason: "kind" | "tenant" | "pii" | "size" | "value" };

interface Entry {
  value: unknown;
  expiresAt: number;
  tenantHash: string;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  const keys = Object.keys(value as object).sort();
  const body = keys.map((k) => `${JSON.stringify(k)}:${
    stableStringify((value as Record<string, unknown>)[k])}`);
  return `{${body.join(",")}}`;
}

const sha256 = (s: string): string =>
  createHash("sha256").update(s, "utf8").digest("hex");

/** Hashed, tenant-scoped key. Raw tenant/input never appear in it. */
export function resultCacheKey(
  tenantId: string, kind: string, input: unknown,
): string {
  return sha256(`${tenantId}\0${kind}\0${stableStringify(input)}`);
}

function hasPiiKey(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== "object" || depth > 8) return false;
  if (Array.isArray(value)) {
    return value.some((v) => hasPiiKey(v, depth + 1));
  }
  return Object.entries(value as Record<string, unknown>).some(
    ([k, v]) => PII_KEYS.has(k.toLowerCase()) || hasPiiKey(v, depth + 1),
  );
}

export class ResultCache {
  private entries = new Map<string, Entry>();
  private maxEntries: number;
  private ttlMs: number;
  private now: () => number;
  private counters = {
    hits: 0, misses: 0, sets: 0,
    refusals: 0, evictions: 0, expirations: 0,
  };

  constructor(opts: {
    maxEntries?: number; ttlMs?: number; now?: () => number;
  } = {}) {
    this.maxEntries = Math.min(4096, Math.max(1,
      Math.floor(opts.maxEntries ?? DEFAULT_MAX_ENTRIES)));
    this.ttlMs = Math.min(60 * 60_000, Math.max(1,
      Math.floor(opts.ttlMs ?? DEFAULT_TTL_MS)));
    this.now = opts.now ?? Date.now;
  }

  private refuse(reason: "kind" | "tenant" | "pii" | "size" | "value"):
    CacheSetResult {
    this.counters.refusals += 1;
    return { ok: false, reason };
  }

  set(
    tenantId: string, kind: string, input: unknown, value: unknown,
  ): CacheSetResult {
    if (!(CACHEABLE_KINDS as readonly string[]).includes(kind)) {
      return this.refuse("kind");
    }
    if (!tenantId?.trim()) return this.refuse("tenant");
    if (hasPiiKey(value)) return this.refuse("pii");
    let serialized: string | undefined;
    try { serialized = JSON.stringify(value); } catch { serialized = undefined; }
    if (serialized === undefined) return this.refuse("value");
    if (serialized.length > MAX_VALUE_BYTES) return this.refuse("size");
    const key = resultCacheKey(tenantId, kind, input);
    this.entries.delete(key);
    this.entries.set(key, {
      value: JSON.parse(serialized) as unknown,
      expiresAt: this.now() + this.ttlMs,
      tenantHash: sha256(tenantId),
    });
    this.counters.sets += 1;
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
      this.counters.evictions += 1;
    }
    return { ok: true, key };
  }

  /** Returns a deep copy, or undefined on miss/expiry/refused kind. */
  get<T = unknown>(
    tenantId: string, kind: string, input: unknown,
  ): T | undefined {
    if (!tenantId?.trim()
      || !(CACHEABLE_KINDS as readonly string[]).includes(kind)) {
      this.counters.misses += 1;
      return undefined;
    }
    const key = resultCacheKey(tenantId, kind, input);
    const entry = this.entries.get(key);
    if (!entry) { this.counters.misses += 1; return undefined; }
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      this.counters.expirations += 1;
      this.counters.misses += 1;
      return undefined;
    }
    this.entries.delete(key); // LRU promotion
    this.entries.set(key, entry);
    this.counters.hits += 1;
    return JSON.parse(JSON.stringify(entry.value)) as T;
  }

  /** Drop every entry for one tenant (e.g. on erasure/rename). */
  invalidateTenant(tenantId: string): number {
    const hash = sha256(tenantId);
    let dropped = 0;
    for (const [key, entry] of this.entries) {
      if (entry.tenantHash === hash) {
        this.entries.delete(key);
        dropped += 1;
      }
    }
    return dropped;
  }

  clear(): void { this.entries.clear(); }

  stats(): CacheStats {
    return {
      size: this.entries.size, maxEntries: this.maxEntries,
      ...this.counters,
    };
  }
}

/** Shared process-local instance; construct your own in tests. */
export const proposalResultCache = new ResultCache();
