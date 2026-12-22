/**
 * Usage-limit checker — plan-agnostic, pure, inert by default.
 *
 * What already exists and is NOT duplicated here: publish
 * entitlement + guest cap (src/features/access — passes, tiers
 * by cap) and the storage sum guard (src/lib/storage-quota).
 * What was missing: one checker for the other countable things
 * a SaaS account consumes (active events, team members,
 * automation rules, webhook endpoints, AI calls per period…)
 * so each future limit does not invent its own comparison,
 * warning threshold and grandfathering rule.
 *
 * Laws:
 * - No plans, no prices: the caller supplies `limit` from
 *   wherever the commercial decision lives (hybrid shape and
 *   EGP founding amounts approved 2026-12-22; final amounts open).
 *   This module
 *   knows arithmetic, never money.
 * - Inert unless wired: mode defaults to "off" (never blocks,
 *   still reports wouldBlock for shadow accounting). "shadow"
 *   allows and reports; only "enforce" blocks. Wiring a mode
 *   to an env flag needs a staged-flag registry entry first
 *   (src/lib/shared/flag-registry.ts) — deliberately not added
 *   here so no half-registered flag can engage anything.
 * - Guest/door never see a lock: those audiences always get
 *   allowed + no numbers, whatever the mode. Limits are an
 *   organizer/operator conversation only.
 * - Grandfathering: shrinking or holding (delta <= 0) is always
 *   allowed, even when already over — the storage-quota law,
 *   generalized. The guard refuses growth past the cap, it
 *   never traps an organizer with what they already have.
 * - Invalid input throws: a limit check that guesses at NaN
 *   would silently allow or block real customers.
 */

/** Countable account resources. Guest cap and photo bytes keep
 *  their existing owners (access cap, storage-quota); they may
 *  be mirrored here for a unified operator view, enforcement
 *  stays with the owner. */
export const USAGE_METERS = [
  "active_events",
  "team_members",
  "automation_rules",
  "webhook_endpoints",
  "ai_calls",
  "automation_runs",
  "webhook_deliveries",
  "storage_bytes",
] as const;
export type UsageMeter = (typeof USAGE_METERS)[number];

export type UsageMode = "off" | "shadow" | "enforce";
export type UsageAudience = "organizer" | "operator" | "guest" | "door";

export interface UsageCheckInput {
  meter: UsageMeter;
  /** Current consumption (integer >= 0). */
  used: number;
  /** Cap, or null for unlimited. Caller-owned commercial fact. */
  limit: number | null;
  /** Proposed change; negative = shrink (always allowed). */
  delta: number;
  mode?: UsageMode;
  audience?: UsageAudience;
}

export interface UsageVerdict {
  meter: UsageMeter;
  mode: UsageMode;
  allowed: boolean;
  /** True when enforce mode would refuse this growth. */
  wouldBlock: boolean;
  reason: "ok" | "limit_exceeded" | "not_applicable";
  level: "ok" | "warning" | "exhausted";
  /** Headroom after the proposed delta; null = unlimited/redacted. */
  remaining: number | null;
  /** used/limit in [0, ∞); null = unlimited/redacted. */
  utilization: number | null;
}

const METER_RE = /^[a-z][a-z0-9_]{1,63}$/;
export const USAGE_WARNING_RATIO = 0.8;

function assertCount(name: string, value: number, allowNegative = false): void {
  if (!Number.isInteger(value) || (!allowNegative && value < 0)) {
    throw new TypeError(
      `${name} must be an integer${allowNegative ? "" : " >= 0"}`);
  }
}

export function checkUsage(input: UsageCheckInput): UsageVerdict {
  const mode = input.mode ?? "off";
  const audience = input.audience ?? "organizer";
  if (!METER_RE.test(input.meter)) {
    throw new TypeError("meter must be a lowercase slug");
  }
  assertCount("used", input.used);
  assertCount("delta", input.delta, true);
  if (input.limit !== null) assertCount("limit", input.limit);

  if (audience === "guest" || audience === "door") {
    return {
      meter: input.meter, mode, allowed: true, wouldBlock: false,
      reason: "not_applicable", level: "ok",
      remaining: null, utilization: null,
    };
  }
  if (input.limit === null) {
    return {
      meter: input.meter, mode, allowed: true, wouldBlock: false,
      reason: "ok", level: "ok", remaining: null, utilization: null,
    };
  }
  const projected = input.used + input.delta;
  const wouldBlock = input.delta > 0 && projected > input.limit;
  const utilization = input.limit === 0
    ? (input.used > 0 ? Number.POSITIVE_INFINITY : 1)
    : input.used / input.limit;
  const level = utilization >= 1 ? "exhausted"
    : utilization >= USAGE_WARNING_RATIO ? "warning" : "ok";
  return {
    meter: input.meter, mode,
    allowed: !(wouldBlock && mode === "enforce"),
    wouldBlock,
    reason: wouldBlock ? "limit_exceeded" : "ok",
    level,
    remaining: Math.max(0, input.limit - projected),
    utilization,
  };
}

export interface UsageSnapshot {
  allowed: boolean;
  /** Meters that would block, sorted — deterministic reports. */
  blocking: UsageMeter[];
  results: UsageVerdict[];
}

/** Evaluate several meters at once; verdict = worst meter. */
export function checkUsageSnapshot(
  inputs: readonly Omit<UsageCheckInput, "mode">[],
  mode: UsageMode = "off",
): UsageSnapshot {
  const results = inputs
    .map((i) => checkUsage({ ...i, mode }))
    .sort((a, b) => a.meter.localeCompare(b.meter));
  return {
    allowed: results.every((r) => r.allowed),
    blocking: results.filter((r) => r.wouldBlock).map((r) => r.meter),
    results,
  };
}

export type UsagePeriod = "day" | "month";

/** UTC period bucket for period meters (ai_calls, runs, …). */
export function periodKey(date: Date, period: UsagePeriod): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  if (period === "month") return `${y}-${m}`;
  return `${y}-${m}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

/** First instant of the next UTC period (usage reset point). */
export function nextPeriodStart(date: Date, period: UsagePeriod): Date {
  if (period === "month") {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  }
  return new Date(Date.UTC(
    date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
}
