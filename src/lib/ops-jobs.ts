/**
 * Shared job retry / dead-letter policy — pure, deterministic.
 *
 * Why this exists beside automation: the automation engine
 * (src/lib/automation) already owns ITS outbox/run retry —
 * bounded attempts, exponential backoff capped at one hour,
 * lease recovery, dead letters surfaced to a human. That engine
 * is not touched here. What was missing is one shared policy
 * for every OTHER background job shape the platform will grow
 * (webhook delivery first): error classification, jitter that
 * spreads a thundering herd without randomness, human-only
 * redrive rules, and a queue-health verdict for the operator.
 * Future jobs adopt this instead of inventing a fourth backoff.
 *
 * Laws:
 * - Deterministic: jitter derives from a caller seed (the job's
 *   idempotency key) via sha256, never Math.random — the same
 *   job always computes the same delay, tests and replays agree,
 *   and different jobs spread across the window.
 * - Bounded: attempts, base and cap are validated; a poison job
 *   dead-letters, it never retries forever and never blocks.
 * - Dead letters are a human decision: redrive is human-only,
 *   count-bounded and cooled down. No agent/system auto-redrive.
 * - Counts and codes only: health verdicts carry no ids/payloads.
 */
import { createHash } from "node:crypto";

export const JOB_MAX_ATTEMPTS_LIMIT = 10;
export const JOB_BACKOFF_CAP_MS = 3_600_000; // one hour, automation parity
export const JOB_REDRIVE_LIMIT = 3;
export const JOB_REDRIVE_COOLDOWN_MS = 5 * 60 * 1000;

function assertInt(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new TypeError(`${name} must be an integer in [${min}, ${max}]`);
  }
}

export type RetryDecision =
  | { action: "retry"; delayMs: number; nextAttemptAtMs: number }
  | { action: "dead_letter"; reason: "exhausted" | "permanent" };

/**
 * Decide the next step after attempt `attempt` (1-based: the
 * attempt that just failed) of at most `maxAttempts`.
 * Delay = half-to-full of the exponential window
 * min(cap, base * 2^(attempt-1)) — "equal jitter", seeded.
 */
export function nextRetry(input: {
  attempt: number;
  maxAttempts: number;
  baseMs: number;
  seed: string;
  nowMs: number;
  retryable?: boolean;
  capMs?: number;
}): RetryDecision {
  assertInt("attempt", input.attempt, 1, JOB_MAX_ATTEMPTS_LIMIT);
  assertInt("maxAttempts", input.maxAttempts, 1, JOB_MAX_ATTEMPTS_LIMIT);
  assertInt("baseMs", input.baseMs, 100, JOB_BACKOFF_CAP_MS);
  const capMs = input.capMs ?? JOB_BACKOFF_CAP_MS;
  assertInt("capMs", capMs, 100, JOB_BACKOFF_CAP_MS);
  if (!input.seed) throw new TypeError("seed is required");
  if (!Number.isFinite(input.nowMs) || input.nowMs < 0) {
    throw new TypeError("nowMs must be a non-negative timestamp");
  }
  if (input.retryable === false) {
    return { action: "dead_letter", reason: "permanent" };
  }
  if (input.attempt >= input.maxAttempts) {
    return { action: "dead_letter", reason: "exhausted" };
  }
  const windowMs = Math.min(capMs, input.baseMs * 2 ** (input.attempt - 1));
  const digest = createHash("sha256")
    .update(`${input.seed}:${input.attempt}`).digest();
  const fraction = digest.readUInt32BE(0) / 0x1_0000_0000; // [0, 1)
  const delayMs = Math.round(windowMs / 2 + fraction * (windowMs / 2));
  return {
    action: "retry", delayMs,
    nextAttemptAtMs: Math.round(input.nowMs) + delayMs,
  };
}

export type FailureClass = "retryable" | "permanent";

/** HTTP outcome classification for delivery-style jobs. */
export function classifyHttpStatus(status: number): FailureClass {
  assertInt("status", status, 100, 599);
  if (status === 408 || status === 425 || status === 429) return "retryable";
  if (status >= 500) return "retryable";
  // Other 4xx will fail identically on replay; 2xx/3xx are not
  // failures and must not reach here — treat as permanent so a
  // caller bug dead-letters visibly instead of looping.
  return "permanent";
}

const RETRYABLE_CODES: ReadonlySet<string> = new Set([
  "ECONNRESET", "ECONNREFUSED", "ECONNABORTED", "ETIMEDOUT",
  "EAI_AGAIN", "ENETUNREACH", "EPIPE", "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "RATE_LIMITED",
  "SERVICE_UNAVAILABLE", "DEADLOCK", "SERIALIZATION_FAILURE",
]);
const PERMANENT_CODES: ReadonlySet<string> = new Set([
  "VALIDATION_FAILED", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND",
  "CONFLICT_PERMANENT", "PAYLOAD_TOO_LARGE", "UNSUPPORTED",
]);

/**
 * Error-code classification. Unknown codes retry (bounded by
 * maxAttempts): a transient we failed to name must not lose
 * work, and the attempt bound still guarantees termination.
 */
export function classifyErrorCode(code: string): FailureClass {
  if (PERMANENT_CODES.has(code)) return "permanent";
  if (RETRYABLE_CODES.has(code)) return "retryable";
  return "retryable";
}

export interface RedriveDecision {
  allowed: boolean;
  reason:
    | "ok" | "not_dead_letter" | "human_only"
    | "redrive_limit" | "cooldown";
}

/** A dead letter returns to the queue only by a human's hand. */
export function redriveDecision(input: {
  status: string;
  actorKind: "human" | "agent" | "system";
  redriveCount: number;
  deadLetteredAtMs: number;
  nowMs: number;
}): RedriveDecision {
  assertInt("redriveCount", input.redriveCount, 0, 100);
  if (input.status !== "dead_letter") {
    return { allowed: false, reason: "not_dead_letter" };
  }
  if (input.actorKind !== "human") {
    return { allowed: false, reason: "human_only" };
  }
  if (input.redriveCount >= JOB_REDRIVE_LIMIT) {
    return { allowed: false, reason: "redrive_limit" };
  }
  if (input.nowMs - input.deadLetteredAtMs < JOB_REDRIVE_COOLDOWN_MS) {
    return { allowed: false, reason: "cooldown" };
  }
  return { allowed: true, reason: "ok" };
}

/** A claim older than its lease belongs to a dead worker. */
export function isLeaseStale(
  claimedAtMs: number, nowMs: number, leaseMs: number,
): boolean {
  assertInt("leaseMs", leaseMs, 1, 24 * 60 * 60 * 1000);
  return nowMs - claimedAtMs > leaseMs;
}

export interface QueueHealth {
  level: "ok" | "warning" | "critical";
  reasons: string[];
}

const PENDING_WARN_MS = 15 * 60 * 1000;
const PENDING_CRITICAL_MS = 2 * 60 * 60 * 1000;
const DEAD_WARN_MS = 24 * 60 * 60 * 1000;
const BACKLOG_CRITICAL = 200;
const DEAD_CRITICAL = 25;

/**
 * Operator-facing queue verdict from counts/ages only. Any dead
 * letter is at least a warning (a human owes it a decision);
 * stale pending means the worker/scheduler is not sweeping.
 */
export function assessQueueHealth(input: {
  pending: number;
  dispatching: number;
  deadLetters: number;
  oldestPendingAgeMs: number | null;
  oldestDeadLetterAgeMs: number | null;
}): QueueHealth {
  for (const [name, v] of Object.entries({
    pending: input.pending, dispatching: input.dispatching,
    deadLetters: input.deadLetters,
  })) assertInt(name, v, 0, 10_000_000);
  const reasons: string[] = [];
  let level: QueueHealth["level"] = "ok";
  const raise = (to: QueueHealth["level"], reason: string) => {
    reasons.push(reason);
    if (to === "critical" || level === "ok") level = to;
  };
  if (input.deadLetters > 0) raise("warning", "dead_letters_present");
  if (input.deadLetters >= DEAD_CRITICAL) raise("critical", "dead_letters_many");
  if (input.oldestDeadLetterAgeMs !== null
    && input.oldestDeadLetterAgeMs > DEAD_WARN_MS) {
    raise("critical", "dead_letters_stale");
  }
  if (input.oldestPendingAgeMs !== null
    && input.oldestPendingAgeMs > PENDING_WARN_MS) {
    raise("warning", "pending_stale");
  }
  if (input.oldestPendingAgeMs !== null
    && input.oldestPendingAgeMs > PENDING_CRITICAL_MS) {
    raise("critical", "pending_very_stale");
  }
  if (input.pending >= BACKLOG_CRITICAL) raise("critical", "backlog_large");
  return { level, reasons };
}

/* ------------------------------------------------------------------ */
/* Background admission + fairness (Well-Architected slice B)          */
/* ------------------------------------------------------------------ */

export const JOB_TENANT_INFLIGHT_CAP = 2;
export const JOB_GLOBAL_INFLIGHT_CAP = 16;
export const JOB_CLAIM_BATCH_MAX = 50;
/** Checkpoint progress at least this often in a long job. */
export const JOB_CHECKPOINT_EVERY_MS = 30_000;
/** Aging: +1 effective priority per this wait, capped. */
export const JOB_AGING_STEP_MS = 5 * 60 * 1000;
export const JOB_AGING_CAP = 10;

export type JobAdmission =
  | { action: "admit" }
  | { action: "queue"; reason: "tenant-cap" | "global-cap" }
  | { action: "shed"; reason: "queue-full"; retryAfterSeconds: number };

/**
 * Noisy-neighbor admission for background work: one tenant may
 * hold at most JOB_TENANT_INFLIGHT_CAP running slots and never
 * every global slot, so a bulk import/export flood queues behind
 * itself instead of starving other tenants' jobs. Queueing is
 * bounded too — past maxQueued the caller sheds with Retry-After
 * instead of growing an unbounded backlog.
 */
export function admitJob(input: {
  tenantInFlight: number;
  globalInFlight: number;
  queued: number;
  tenantCap?: number;
  globalCap?: number;
  maxQueued?: number;
}): JobAdmission {
  const tenantCap = input.tenantCap ?? JOB_TENANT_INFLIGHT_CAP;
  const globalCap = input.globalCap ?? JOB_GLOBAL_INFLIGHT_CAP;
  const maxQueued = input.maxQueued ?? 500;
  assertInt("tenantInFlight", input.tenantInFlight, 0, 1_000_000);
  assertInt("globalInFlight", input.globalInFlight, 0, 1_000_000);
  assertInt("queued", input.queued, 0, 1_000_000);
  assertInt("tenantCap", tenantCap, 1, 64);
  assertInt("globalCap", globalCap, 1, 1_024);
  assertInt("maxQueued", maxQueued, 0, 100_000);
  const effectiveTenantCap = Math.min(tenantCap, Math.max(1, globalCap - 1));
  if (input.tenantInFlight < effectiveTenantCap
    && input.globalInFlight < globalCap) {
    return { action: "admit" };
  }
  if (input.queued >= maxQueued) {
    return { action: "shed", reason: "queue-full", retryAfterSeconds: 60 };
  }
  return {
    action: "queue",
    reason: input.tenantInFlight >= effectiveTenantCap
      ? "tenant-cap" : "global-cap",
  };
}

/** Claim batch size, clamped: a worker never claims a flood at once. */
export function claimBatchSize(requested: number): number {
  if (!Number.isFinite(requested)) return 1;
  return Math.min(JOB_CLAIM_BATCH_MAX, Math.max(1, Math.floor(requested)));
}

export interface QueuedJobRef {
  id: string;
  /** Hashed tenant key (never a raw id in ordering/logs). */
  tenantKey: string;
  priority: number;
  enqueuedAtMs: number;
}

/** Priority + waiting-time aging, so low priority never starves. */
export function effectivePriority(
  job: QueuedJobRef, nowMs: number,
): number {
  const waited = Math.max(0, nowMs - job.enqueuedAtMs);
  const aging = Math.min(JOB_AGING_CAP,
    Math.floor(waited / JOB_AGING_STEP_MS));
  return job.priority + aging;
}

/**
 * Fair dispatch order: round-robin across tenants (each tenant's
 * jobs first sorted by effective priority, then oldest), so one
 * tenant's 200 queued jobs interleave with everyone else's
 * instead of running as a single blocking block. Deterministic:
 * ties break by enqueuedAt then id. Pure — input is not mutated.
 */
export function fairDispatchOrder(
  jobs: readonly QueuedJobRef[], nowMs: number, limit?: number,
): QueuedJobRef[] {
  const byTenant = new Map<string, QueuedJobRef[]>();
  for (const job of jobs) {
    const list = byTenant.get(job.tenantKey) ?? [];
    list.push(job);
    byTenant.set(job.tenantKey, list);
  }
  for (const list of byTenant.values()) {
    list.sort((a, b) =>
      effectivePriority(b, nowMs) - effectivePriority(a, nowMs)
      || a.enqueuedAtMs - b.enqueuedAtMs
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  // Tenant order: by their head job's effective priority/age.
  const tenants = [...byTenant.values()].sort((a, b) =>
    effectivePriority(b[0], nowMs) - effectivePriority(a[0], nowMs)
    || a[0].enqueuedAtMs - b[0].enqueuedAtMs);
  const out: QueuedJobRef[] = [];
  const cap = limit === undefined ? jobs.length : claimBatchSize(limit);
  let progressed = true;
  while (out.length < cap && progressed) {
    progressed = false;
    for (const list of tenants) {
      if (out.length >= cap) break;
      const next = list.shift();
      if (next) { out.push(next); progressed = true; }
    }
  }
  return out;
}

/**
 * Long-job checkpoint rule: persist progress when either the
 * chunk count or the time budget since the last checkpoint is
 * reached, so a crashed worker resumes near where it died
 * instead of restarting a 200k-row job from zero.
 */
export function shouldCheckpoint(input: {
  chunksSinceCheckpoint: number;
  lastCheckpointAtMs: number;
  nowMs: number;
  everyChunks?: number;
  everyMs?: number;
}): boolean {
  const everyChunks = input.everyChunks ?? 10;
  const everyMs = input.everyMs ?? JOB_CHECKPOINT_EVERY_MS;
  assertInt("everyChunks", everyChunks, 1, 10_000);
  assertInt("everyMs", everyMs, 1_000, 3_600_000);
  return input.chunksSinceCheckpoint >= everyChunks
    || input.nowMs - input.lastCheckpointAtMs >= everyMs;
}

/**
 * Lease + heartbeat sizing for a job kind's expected runtime:
 * lease = 3× heartbeat, heartbeat well under the attempt budget,
 * so a dead worker is detected in bounded time (isLeaseStale).
 */
export function leasePlan(expectedRuntimeMs: number): {
  heartbeatMs: number; leaseMs: number; attemptBudgetMs: number;
} {
  assertInt("expectedRuntimeMs", Math.round(expectedRuntimeMs),
    1_000, 3_600_000);
  const heartbeatMs = Math.min(60_000,
    Math.max(5_000, Math.round(expectedRuntimeMs / 10)));
  return {
    heartbeatMs,
    leaseMs: heartbeatMs * 3,
    attemptBudgetMs: Math.min(3_600_000,
      Math.max(60_000, Math.round(expectedRuntimeMs * 2))),
  };
}
