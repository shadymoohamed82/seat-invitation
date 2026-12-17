/**
 * Well-Architected slice A — concurrency/capacity/DB-network
 * resilience. Pins behaviour, not prose:
 * deadline/budget, idempotent-only retry, circuit breaker,
 * tenant-fair bulkhead, slow-op metrics, pg classification,
 * pool saturation/circuit/retry wiring, rate-limit store
 * deadline/bulkhead/memory bound.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  BulkheadFullError,
  CircuitBreaker,
  CircuitOpenError,
  RequestBudget,
  TenantFairBulkhead,
  TimeoutError,
  isReadOnlySql,
  isTransientPgError,
  operationMetricsSnapshot,
  recordOperation,
  resetResilienceMetricsForTests,
  sqlVerb,
  withRetry,
  withTimeout,
} from "@/lib/resilience";
import {
  PG_POOL_BUDGET,
  PoolSaturatedError,
  createPgPool,
  poolHealth,
} from "@/lib/pg-pool";
import {
  MAX_MEMORY_BUCKETS,
  __setRateLimitStoreForTests,
  checkRateLimit,
  isRateLimited,
  rateLimitStoreHealth,
} from "@/lib/rate-limit";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
afterEach(() => {
  __setRateLimitStoreForTests(null);
  resetResilienceMetricsForTests();
});

describe("request lifecycle: budget + timeout", () => {
  it("child timeout never exceeds the remaining budget", () => {
    let now = 1_000;
    const budget = new RequestBudget(5_000, () => now, now);
    now += 4_000;
    expect(budget.remainingMs()).toBe(1_000);
    expect(budget.childTimeoutMs(30_000)).toBe(1_000);
    expect(budget.childTimeoutMs(250)).toBe(250);
    now += 1_500;
    expect(budget.expired()).toBe(true);
    expect(() => budget.assertAlive("op")).toThrow(TimeoutError);
  });

  it("withTimeout rejects at the deadline and passes through fast work", async () => {
    await expect(withTimeout("fast", 1_000, async () => 42)).resolves.toBe(42);
    await expect(
      withTimeout("slow", 20, () => sleep(200).then(() => 1)),
    ).rejects.toBeInstanceOf(TimeoutError);
    await expect(withTimeout("zero", 0, async () => 1)).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe("retry: idempotent only, jittered, bounded", () => {
  it("never retries a non-idempotent operation", async () => {
    let calls = 0;
    await expect(
      withRetry(async () => { calls++; throw new Error("drop"); }, { maxAttempts: 5 }),
    ).rejects.toThrow("drop");
    expect(calls).toBe(1);
  });

  it("retries idempotent work with full-jitter backoff, then succeeds", async () => {
    let calls = 0;
    const delays: number[] = [];
    const result = await withRetry(
      async () => { calls++; if (calls < 3) throw new Error("blip"); return "ok"; },
      {
        idempotent: true, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 1_000,
        random: () => 0.5, sleep: async (ms) => { delays.push(ms); },
      },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(delays).toEqual([50, 100]); // 0.5 * [100, 200] ceilings
  });

  it("stops on non-retryable errors and on the elapsed ceiling", async () => {
    let calls = 0;
    await expect(withRetry(
      async () => { calls++; throw new Error("fatal"); },
      { idempotencyKey: "k1", maxAttempts: 5, isRetryable: () => false, sleep: async () => {} },
    )).rejects.toThrow("fatal");
    expect(calls).toBe(1);

    calls = 0;
    let now = 0;
    await expect(withRetry(
      async () => { calls++; now += 900; throw new Error("slow-fail"); },
      {
        idempotent: true, maxAttempts: 5, baseDelayMs: 100, maxElapsedMs: 1_000,
        random: () => 1, now: () => now, sleep: async () => {},
      },
    )).rejects.toThrow("slow-fail");
    expect(calls).toBe(2); // second failure would breach the ceiling
  });
});

describe("circuit breaker", () => {
  it("opens after threshold, fails fast, half-open probe closes it", async () => {
    let now = 0;
    const circuit = new CircuitBreaker("t", {
      failureThreshold: 3, resetTimeoutMs: 5_000, now: () => now,
    });
    const fail = async () => { throw new Error("down"); };
    for (let i = 0; i < 3; i++) await expect(circuit.run(fail)).rejects.toThrow("down");
    expect(circuit.state()).toBe("open");
    let ran = false;
    await expect(circuit.run(async () => { ran = true; })).rejects.toBeInstanceOf(CircuitOpenError);
    expect(ran).toBe(false);
    now += 5_000;
    expect(circuit.state()).toBe("half-open");
    await expect(circuit.run(async () => "up")).resolves.toBe("up");
    expect(circuit.state()).toBe("closed");
    expect(circuit.snapshot().consecutiveFailures).toBe(0);
  });

  it("non-failure errors (DB answered) do not open it; probe failure reopens", async () => {
    let now = 0;
    const circuit = new CircuitBreaker("t2", {
      failureThreshold: 2, resetTimeoutMs: 1_000, now: () => now,
      isFailure: (e) => (e as Error).message === "down",
    });
    const constraint = async () => { throw new Error("unique violation"); };
    await expect(circuit.run(constraint)).rejects.toThrow();
    await expect(circuit.run(constraint)).rejects.toThrow();
    expect(circuit.state()).toBe("closed");
    const down = async () => { throw new Error("down"); };
    await expect(circuit.run(down)).rejects.toThrow();
    await expect(circuit.run(down)).rejects.toThrow();
    expect(circuit.state()).toBe("open");
    now += 1_000;
    await expect(circuit.run(down)).rejects.toThrow("down"); // probe
    expect(circuit.state()).toBe("open");
  });
});

describe("tenant-fair bulkhead", () => {
  it("round-robin: a late tenant is not starved by a queued burst", async () => {
    const bulkhead = new TenantFairBulkhead("t", { maxConcurrent: 1, maxQueue: 10 });
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const jobs = [
      bulkhead.run("a", async () => { await gate; order.push("a1"); }),
      bulkhead.run("a", async () => { order.push("a2"); }),
      bulkhead.run("a", async () => { order.push("a3"); }),
      bulkhead.run("b", async () => { order.push("b1"); }),
    ];
    await sleep(10);
    release();
    await Promise.all(jobs);
    expect(order).toEqual(["a1", "b1", "a2", "a3"]);
  });

  it("per-tenant cap, queue-full shed, and queue timeout removal", async () => {
    const bulkhead = new TenantFairBulkhead("t2", {
      maxConcurrent: 2, maxQueue: 1, maxPerTenant: 1, queueTimeoutMs: 30,
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const a1 = bulkhead.run("a", () => gate);
    // Tenant a at cap: its second job queues even though a slot is free.
    const a2 = bulkhead.run("a", async () => "a2");
    const a2Rejected = expect(a2).rejects.toBeInstanceOf(TimeoutError);
    await sleep(5);
    expect(bulkhead.snapshot()).toMatchObject({ inFlight: 1, queued: 1 });
    // Queue full + tenant at cap: shed fast. (A different tenant
    // would legitimately take the free slot — utilisation, not
    // queue-jumping, since the queued job is cap-blocked.)
    await expect(bulkhead.run("a", async () => 1)).rejects.toBeInstanceOf(BulkheadFullError);
    // Queued job times out and is removed (no zombie execution).
    await a2Rejected;
    expect(bulkhead.snapshot().queued).toBe(0);
    expect(bulkhead.snapshot().queueTimeouts).toBe(1);
    release();
    await a1;
  });
});

describe("slow-op metrics + pg classification", () => {
  it("buckets durations, counts slow/errors, caps label cardinality", () => {
    recordOperation("pg.select", 5);
    recordOperation("pg.select", 1_500, { slowThresholdMs: 1_000 });
    recordOperation("pg.select", 20, { error: true });
    recordOperation("bad label with spaces!", 10);
    const snap = operationMetricsSnapshot();
    expect(snap["pg.select"]).toMatchObject({ count: 3, errors: 1, slow: 1, maxMs: 1_500 });
    expect(snap["pg.select"].buckets.le_10).toBe(1);
    expect(snap["pg.select"].buckets.le_2500).toBe(1);
    expect(snap["__other__"].count).toBe(1);
  });

  it("transient pg errors: connection class yes, constraint/timeout no", () => {
    const withCode = (code: string, msg = "x") => Object.assign(new Error(msg), { code });
    expect(isTransientPgError(withCode("08006"))).toBe(true);
    expect(isTransientPgError(withCode("57P03"))).toBe(true);
    expect(isTransientPgError(withCode("53300"))).toBe(true);
    expect(isTransientPgError(withCode("ECONNRESET"))).toBe(true);
    expect(isTransientPgError(withCode("23505"))).toBe(false); // unique violation
    expect(isTransientPgError(withCode("57014"))).toBe(false); // query canceled
    expect(isTransientPgError(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isTransientPgError(new Error("syntax error"))).toBe(false);
  });

  it("read-only detection is conservative", () => {
    expect(isReadOnlySql("SELECT 1")).toBe(true);
    expect(isReadOnlySql("  -- note\nSELECT * FROM events")).toBe(true);
    expect(isReadOnlySql("WITH x AS (SELECT 1) SELECT * FROM x")).toBe(true);
    expect(isReadOnlySql("WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x")).toBe(false);
    expect(isReadOnlySql("SELECT * FROM t FOR UPDATE")).toBe(false);
    expect(isReadOnlySql("INSERT INTO t VALUES (1)")).toBe(false);
    expect(isReadOnlySql("UPDATE t SET a = 1")).toBe(false);
    expect(sqlVerb("  insert into t values (1)")).toBe("insert");
  });
});

describe("pg-pool wiring (real pool, refused endpoint)", () => {
  it("budget carries the new bounds", () => {
    expect(PG_POOL_BUDGET.maxWaiting).toBe(24);
    expect(PG_POOL_BUDGET.requestQueryTimeoutMillis).toBe(60_000);
    expect(PG_POOL_BUDGET.slowQueryMillis).toBe(1_000);
  });

  it("sheds immediately when the wait queue is full", async () => {
    const pool = createPgPool("postgresql://u:p@127.0.0.1:1/db");
    try {
      Object.defineProperty(pool, "waitingCount", { get: () => PG_POOL_BUDGET.maxWaiting });
      await expect(pool.query("SELECT 1")).rejects.toBeInstanceOf(PoolSaturatedError);
      expect(poolHealth(pool).saturated).toBe(true);
    } finally {
      await pool.end().catch(() => undefined);
    }
  });

  it("retries a read-only statement once on transient failure; never a write", async () => {
    const pool = createPgPool("postgresql://u:p@127.0.0.1:1/db");
    try {
      await expect(pool.query("SELECT 1")).rejects.toThrow();
      expect(operationMetricsSnapshot()["pg.select"]?.count).toBe(2);
      await expect(pool.query("INSERT INTO t VALUES (1)")).rejects.toThrow();
      expect(operationMetricsSnapshot()["pg.insert"]?.count).toBe(1);
    } finally {
      await pool.end().catch(() => undefined);
    }
  });

  it("circuit opens after 5 transient failures and fails fast", async () => {
    const pool = createPgPool("postgresql://u:p@127.0.0.1:1/db");
    try {
      // Writes: one attempt each, so failure count is exact.
      for (let i = 0; i < 5; i++) {
        await expect(pool.query("INSERT INTO t VALUES (1)")).rejects.toThrow();
      }
      const startedAt = Date.now();
      await expect(pool.query("INSERT INTO t VALUES (1)")).rejects.toBeInstanceOf(CircuitOpenError);
      expect(Date.now() - startedAt).toBeLessThan(1_000);
      expect(poolHealth(pool).circuit).toMatchObject({ state: "open", consecutiveFailures: 5 });
    } finally {
      await pool.end().catch(() => undefined);
    }
  });
});

describe("rate-limit wiring", () => {
  it("store deadline: slow claim fails closed / falls back, never hangs", async () => {
    __setRateLimitStoreForTests(() => sleep(300).then(() => ({
      allowed: true, remaining: 1, retryAfterSeconds: 0,
    })));
    const startedAt = Date.now();
    const closed = await checkRateLimit("booking:x:1", 20, 60_000, {
      failClosed: true, storeBudgetMs: 30,
    });
    expect(Date.now() - startedAt).toBeLessThan(250);
    expect(closed).toMatchObject({ allowed: false, failedClosed: true });
    const open = await checkRateLimit("import:x:1", 10, 60_000, {
      failClosed: false, storeBudgetMs: 30,
    });
    expect(open.allowed).toBe(true); // memory fallback
  });

  it("bulkhead bounds concurrent claims; excess sheds to fail mode", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    __setRateLimitStoreForTests(async () => {
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      await sleep(40);
      inFlight--;
      return { allowed: true, remaining: 1, retryAfterSeconds: 0 };
    });
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        checkRateLimit(`booking:ev${i}:ip${i}`, 20, 60_000, { failClosed: true }),
      ),
    );
    expect(maxInFlight).toBeLessThanOrEqual(4);
    expect(results.every((r) => r.allowed)).toBe(true);
    // An abandoned (timed-out) claim from the previous test may
    // still hold its slot until it actually finishes — that is
    // correct accounting; wait for the bulkhead to drain.
    for (let i = 0; i < 50 && rateLimitStoreHealth().inFlight > 0; i++) await sleep(20);
    expect(rateLimitStoreHealth()).toMatchObject({ name: "rate-limit-store", inFlight: 0, queued: 0 });
  });

  it("memory buckets are hard-capped under key rotation", async () => {
    const first = "read:cap:first";
    for (let i = 0; i < 3; i++) {
      await checkRateLimit(first, 3, 60_000, { memoryFirst: true });
    }
    const limitedBefore = await checkRateLimit(first, 3, 60_000, { memoryFirst: true });
    expect(limitedBefore.allowed).toBe(false);
    for (let i = 0; i < MAX_MEMORY_BUCKETS + 5; i++) {
      await checkRateLimit(`read:cap:k${i}`, 3, 60_000, { memoryFirst: true });
    }
    // Oldest bucket was evicted to keep memory bounded: it counts fresh.
    const after = await checkRateLimit(first, 3, 60_000, { memoryFirst: true });
    expect(after.allowed).toBe(true);
  });

  it("isRateLimited records slow-check metrics by preset label", async () => {
    await isRateLimited("read:metrics:1", "read");
    expect(operationMetricsSnapshot()["ratelimit.read"]?.count).toBe(1);
  });
});
