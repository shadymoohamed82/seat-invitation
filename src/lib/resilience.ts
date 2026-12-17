/**
 * Resilience primitives (Well-Architected slice A: concurrency,
 * capacity, DB/network resilience).
 *
 * One small, dependency-free module instead of a library: the
 * platform's hot paths need exactly five behaviours — a bounded
 * request lifecycle (deadline), retry that can never duplicate a
 * non-idempotent write, a circuit breaker so a dead dependency
 * fails fast instead of queueing, a tenant-fair bulkhead so one
 * noisy tenant cannot starve the rest, and slow-operation metrics
 * hooks. Everything here is in-process and per-instance (the
 * serverless reality: instances share the database, not memory),
 * so these bounds protect THIS instance's queue and the shared
 * pool behind it; they are not a distributed limiter.
 *
 * Wired live, not decorative: pg-pool.ts uses the circuit, retry
 * classifier and slow metrics on every pool query; rate-limit.ts
 * uses the deadline + tenant-fair bulkhead around the shared-store
 * counter claim. No payload, key, SQL text or identifier ever
 * reaches the metrics registry — sanitised labels only.
 */

export class TimeoutError extends Error {
  readonly code = "RESILIENCE_TIMEOUT";
  constructor(label: string, timeoutMs: number) {
    super(`${label} timed out after ${timeoutMs} ms`);
    this.name = "TimeoutError";
  }
}

export class CircuitOpenError extends Error {
  readonly code = "RESILIENCE_CIRCUIT_OPEN";
  constructor(
    readonly circuit: string,
    readonly retryAfterMs: number,
  ) {
    super(`Circuit '${circuit}' is open; retry after ${retryAfterMs} ms`);
    this.name = "CircuitOpenError";
  }
}

export class BulkheadFullError extends Error {
  readonly code = "RESILIENCE_BULKHEAD_FULL";
  constructor(readonly bulkhead: string) {
    super(`Bulkhead '${bulkhead}' queue is full; shedding load`);
    this.name = "BulkheadFullError";
  }
}

/**
 * A request-lifecycle budget: one deadline for the whole request,
 * child operations get whatever remains instead of each starting
 * a fresh full timeout (the classic N-operations × timeout pileup
 * that holds a serverless instance — and a pool client — long
 * after the caller has given up).
 */
export class RequestBudget {
  private readonly deadlineMs: number;
  constructor(
    readonly budgetMs: number,
    private readonly now: () => number = Date.now,
    startedAtMs: number = now(),
  ) {
    this.deadlineMs = startedAtMs + budgetMs;
  }
  remainingMs(): number {
    return Math.max(0, this.deadlineMs - this.now());
  }
  expired(): boolean {
    return this.remainingMs() <= 0;
  }
  /** Timeout for a child op: its own cap, never past the deadline. */
  childTimeoutMs(capMs: number): number {
    return Math.min(capMs, this.remainingMs());
  }
  assertAlive(label: string): void {
    if (this.expired()) throw new TimeoutError(label, this.budgetMs);
  }
}

/**
 * Race an operation against a timeout and an optional caller
 * abort. NOTE, honestly: this bounds how long the CALLER waits;
 * it cannot cancel work already submitted to Postgres or a socket
 * (that needs the driver's own timeout — pg-pool sets
 * query_timeout for exactly that). Abandoned work may still land,
 * so callers must only wrap operations whose late completion is
 * harmless or conservative (the rate-limit claim counts a hit —
 * conservative; a booking write would not be).
 */
export async function withTimeout<T>(
  label: string,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
  externalSignal?: AbortSignal,
): Promise<T> {
  if (timeoutMs <= 0) throw new TimeoutError(label, timeoutMs);
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) onExternalAbort();
  else externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort(new TimeoutError(label, timeoutMs));
          reject(new TimeoutError(label, timeoutMs));
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export interface RetryOptions {
  /** Total attempts including the first. Default 2 (one retry). */
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Wall-clock ceiling across all attempts + sleeps. */
  maxElapsedMs?: number;
  /**
   * Retry is REFUSED unless the operation is idempotent or carries
   * an idempotency key the downstream dedupes on. A connection
   * drop after a write commits is indistinguishable from one
   * before it; blind retry is how one booking becomes two.
   */
  idempotent?: boolean;
  idempotencyKey?: string;
  isRetryable?: (err: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref?.();
  });

/** Bounded retry with full-jitter exponential backoff. */
export async function withRetry<T>(
  run: (attempt: number) => Promise<T>,
  opts: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 2);
  const mayRetry = opts.idempotent === true || Boolean(opts.idempotencyKey);
  const attempts = mayRetry ? maxAttempts : 1;
  const base = opts.baseDelayMs ?? 50;
  const cap = opts.maxDelayMs ?? 1_000;
  const maxElapsed = opts.maxElapsedMs ?? 5_000;
  const sleep = opts.sleep ?? defaultSleep;
  const random = opts.random ?? Math.random;
  const now = opts.now ?? Date.now;
  const startedAt = now();
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await run(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= attempts) break;
      if (opts.isRetryable && !opts.isRetryable(err)) break;
      // Full jitter: uniform in [0, min(cap, base * 2^(attempt-1))].
      // Decorrelates instances retrying a recovering dependency in
      // lockstep (the thundering-herd second outage).
      const ceiling = Math.min(cap, base * 2 ** (attempt - 1));
      const delay = Math.floor(random() * ceiling);
      if (now() - startedAt + delay > maxElapsed) break;
      await sleep(delay);
    }
  }
  throw lastErr;
}

export type CircuitState = "closed" | "open" | "half-open";

export interface CircuitOptions {
  /** Consecutive counted failures that open the circuit. */
  failureThreshold?: number;
  /** How long it stays open before one probe is admitted. */
  resetTimeoutMs?: number;
  /** Only these errors count (default: all). A SQL constraint
   *  violation proves the DB is UP and must not open the circuit. */
  isFailure?: (err: unknown) => boolean;
  now?: () => number;
}

/**
 * Circuit breaker: after N consecutive dependency failures, calls
 * fail fast for resetTimeoutMs instead of each queueing behind a
 * 10 s connection timeout and piling requests into the instance.
 * Half-open admits exactly ONE probe; its outcome decides.
 */
export class CircuitBreaker {
  private failures = 0;
  private openedAtMs = 0;
  private probeInFlight = false;
  private readonly threshold: number;
  private readonly resetMs: number;
  private readonly isFailure: (err: unknown) => boolean;
  private readonly now: () => number;

  constructor(
    readonly name: string,
    opts: CircuitOptions = {},
  ) {
    this.threshold = opts.failureThreshold ?? 5;
    this.resetMs = opts.resetTimeoutMs ?? 5_000;
    this.isFailure = opts.isFailure ?? (() => true);
    this.now = opts.now ?? Date.now;
  }

  state(): CircuitState {
    if (this.failures < this.threshold) return "closed";
    return this.now() - this.openedAtMs >= this.resetMs ? "half-open" : "open";
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.state();
    if (state === "open") {
      throw new CircuitOpenError(
        this.name,
        Math.max(0, this.resetMs - (this.now() - this.openedAtMs)),
      );
    }
    if (state === "half-open") {
      if (this.probeInFlight) throw new CircuitOpenError(this.name, 250);
      this.probeInFlight = true;
    }
    try {
      const result = await fn();
      this.failures = 0;
      this.probeInFlight = false;
      return result;
    } catch (err) {
      this.probeInFlight = false;
      if (this.isFailure(err)) {
        this.failures += 1;
        if (this.failures >= this.threshold) this.openedAtMs = this.now();
      } else {
        // Dependency answered (e.g. constraint violation): it is up.
        this.failures = 0;
      }
      throw err;
    }
  }

  snapshot(): { name: string; state: CircuitState; consecutiveFailures: number } {
    return { name: this.name, state: this.state(), consecutiveFailures: this.failures };
  }
}

interface Queued<T> {
  tenant: string;
  run: () => Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
  settled: boolean;
}

export interface BulkheadOptions {
  maxConcurrent: number;
  maxQueue: number;
  /** Per-tenant in-flight cap: one tenant can never hold every slot. */
  maxPerTenant?: number;
  queueTimeoutMs?: number;
}

/**
 * Tenant-fair bulkhead: bounded concurrency + bounded queue
 * (backpressure: shed fast with BulkheadFullError instead of
 * queueing unboundedly), per-tenant in-flight cap, and
 * round-robin dequeue across tenants so a tenant that queued 100
 * jobs does not starve a tenant that queued 1 behind them.
 */
export class TenantFairBulkhead {
  private inFlight = 0;
  private readonly perTenant = new Map<string, number>();
  private readonly queue: Queued<unknown>[] = [];
  private lastServedTenant: string | null = null;
  private shed = 0;
  private queueTimeouts = 0;

  constructor(
    readonly name: string,
    private readonly opts: BulkheadOptions,
  ) {}

  async run<T>(
    tenant: string,
    fn: () => Promise<T>,
    opts?: { queueTimeoutMs?: number },
  ): Promise<T> {
    if (this.canAdmit(tenant)) return this.execute(tenant, fn);
    if (this.queue.length >= this.opts.maxQueue) {
      this.shed += 1;
      throw new BulkheadFullError(this.name);
    }
    return new Promise<T>((resolve, reject) => {
      const entry: Queued<unknown> = {
        tenant,
        run: fn as () => Promise<unknown>,
        resolve: resolve as (v: unknown) => void,
        reject,
        settled: false,
      };
      const timeoutMs = opts?.queueTimeoutMs ?? this.opts.queueTimeoutMs;
      if (timeoutMs !== undefined && timeoutMs > 0) {
        entry.timer = setTimeout(() => {
          if (entry.settled) return;
          entry.settled = true;
          const idx = this.queue.indexOf(entry);
          if (idx >= 0) this.queue.splice(idx, 1);
          this.queueTimeouts += 1;
          reject(new TimeoutError(`bulkhead:${this.name}:queue`, timeoutMs));
        }, timeoutMs);
        entry.timer.unref?.();
      }
      this.queue.push(entry);
    });
  }

  private canAdmit(tenant: string): boolean {
    if (this.inFlight >= this.opts.maxConcurrent) return false;
    const cap = this.opts.maxPerTenant;
    if (cap !== undefined && (this.perTenant.get(tenant) ?? 0) >= cap) return false;
    // Fairness: a new arrival may not jump a queued tenant that is
    // itself admissible — only bypass when every queued entry is
    // blocked by its own per-tenant cap.
    return this.queue.every((q) => !this.tenantHasRoom(q.tenant));
  }

  private tenantHasRoom(tenant: string): boolean {
    const cap = this.opts.maxPerTenant;
    return cap === undefined || (this.perTenant.get(tenant) ?? 0) < cap;
  }

  private async execute<T>(tenant: string, fn: () => Promise<T>): Promise<T> {
    this.lastServedTenant = tenant;
    this.inFlight += 1;
    this.perTenant.set(tenant, (this.perTenant.get(tenant) ?? 0) + 1);
    try {
      return await fn();
    } finally {
      this.inFlight -= 1;
      const left = (this.perTenant.get(tenant) ?? 1) - 1;
      if (left <= 0) this.perTenant.delete(tenant);
      else this.perTenant.set(tenant, left);
      this.drain();
    }
  }

  private drain(): void {
    while (this.inFlight < this.opts.maxConcurrent && this.queue.length > 0) {
      const idx = this.nextFairIndex();
      if (idx < 0) return; // every queued tenant is at its cap
      const [entry] = this.queue.splice(idx, 1);
      if (entry.settled) continue;
      entry.settled = true;
      if (entry.timer) clearTimeout(entry.timer);
      this.lastServedTenant = entry.tenant;
      void this.execute(entry.tenant, entry.run).then(entry.resolve, entry.reject);
    }
  }

  /** First queued entry of the next tenant in round-robin order. */
  private nextFairIndex(): number {
    const tenantsInOrder: string[] = [];
    for (const q of this.queue) {
      if (!tenantsInOrder.includes(q.tenant)) tenantsInOrder.push(q.tenant);
    }
    const start = this.lastServedTenant
      ? tenantsInOrder.indexOf(this.lastServedTenant)
      : -1;
    for (let i = 1; i <= tenantsInOrder.length; i++) {
      const tenant = tenantsInOrder[(start + i) % tenantsInOrder.length];
      if (!this.tenantHasRoom(tenant)) continue;
      return this.queue.findIndex((q) => q.tenant === tenant);
    }
    return -1;
  }

  snapshot(): {
    name: string; inFlight: number; queued: number;
    tenantsInFlight: number; shed: number; queueTimeouts: number;
  } {
    return {
      name: this.name,
      inFlight: this.inFlight,
      queued: this.queue.length,
      tenantsInFlight: this.perTenant.size,
      shed: this.shed,
      queueTimeouts: this.queueTimeouts,
    };
  }
}

export * from "./resilience-ops";
