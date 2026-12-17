/**
 * Well-Architected slice B — background / transfer / isolation /
 * monitoring. Pins: bounded pagination + opaque cursors, safe
 * cache headers (private by default), compression only where it
 * wins, heavy work off the request path, per-tenant noisy-neighbor
 * limits (concurrency, cost, cache quota, job fairness), and
 * request/DB metrics that never leak ids or payloads.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  TenantConcurrencyLimiter, TenantCostBudget, cacheControlFor,
  chunkWindows, compressionDecision, decodeCursor, encodeCursor,
  etagForBody, gzipBody, ifNoneMatchMatches, pageFromRows, pageSql,
  paginate, parsePageParams, planWork, transferHeaders,
  PAGE_MAX_LIMIT,
} from "@/lib/transfer";
import {
  metricsSnapshot, recordDbQuery, recordRequest, resetMetricsForTests,
  sanitiseRouteLabel, DB_SLOW_MS,
} from "@/lib/metrics";
import {
  admitJob, claimBatchSize, effectivePriority, fairDispatchOrder,
  leasePlan, shouldCheckpoint,
} from "@/lib/ops-jobs";
import { ResultCache } from "@/lib/result-cache";

describe("pagination: bounded, cursor-opaque", () => {
  it("clamps hostile limit/offset, defaults sanely", () => {
    expect(parsePageParams(new URLSearchParams("")))
      .toEqual({ limit: 50, offset: 0, cursor: null });
    expect(parsePageParams({ limit: "99999", offset: "-5" }).limit)
      .toBe(PAGE_MAX_LIMIT);
    expect(parsePageParams({ limit: "abc", offset: "1e9" }))
      .toMatchObject({ limit: 50, offset: 100_000 });
    expect(parsePageParams({ limit: "0" }).limit).toBe(1);
  });

  it("cursor round-trips and garbage cursors are dropped, not trusted", () => {
    const cursor = encodeCursor("2026-12-17T00:00:00Z|g-42");
    expect(decodeCursor(cursor)).toBe("2026-12-17T00:00:00Z|g-42");
    expect(decodeCursor("not-a-cursor!!")).toBeNull();
    expect(decodeCursor("")).toBeNull();
    expect(parsePageParams({ cursor: "garbage" }).cursor).toBeNull();
    expect(parsePageParams({ cursor }).cursor).toBe(cursor);
    expect(() => encodeCursor("")).toThrow(TypeError);
  });

  it("paginate + pageFromRows answer hasMore without a count query", () => {
    const all = Array.from({ length: 120 }, (_, i) => ({ id: i }));
    const page = paginate(all, { limit: 50, offset: 50, cursor: null },
      (x) => String(x.id));
    expect(page.items).toHaveLength(50);
    expect(page.hasMore).toBe(true);
    expect(decodeCursor(page.nextCursor as string)).toBe("99");
    const last = paginate(all, { limit: 50, offset: 100, cursor: null });
    expect(last.hasMore).toBe(false);
    expect(last.nextCursor).toBeNull();

    expect(pageSql({ limit: 50, offset: 0, cursor: null }))
      .toEqual({ limit: 51, offset: 0 });
    const rows = pageFromRows(all.slice(0, 51),
      { limit: 50, offset: 0, cursor: null }, (x) => String(x.id));
    expect(rows.items).toHaveLength(50);
    expect(rows.total).toBeNull();
    expect(rows.hasMore).toBe(true);
  });
});

describe("cache headers + etag: private by default", () => {
  it("only explicit public classes are shared-cacheable", () => {
    expect(cacheControlFor("no-store")).toBe("no-store");
    expect(cacheControlFor("private")).toContain("private");
    expect(cacheControlFor("private")).not.toContain("public");
    expect(cacheControlFor("public-short")).toContain("max-age=300");
    expect(cacheControlFor("public-immutable")).toContain("immutable");
    expect(transferHeaders({ cache: "no-store", compressible: true }))
      .toEqual({ "Cache-Control": "no-store", Vary: "Accept-Encoding" });
  });

  it("etag is stable, quoted, and If-None-Match handles weak/list/*", () => {
    const etag = etagForBody("hello");
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
    expect(etagForBody("hello")).toBe(etag);
    expect(etagForBody("hellp")).not.toBe(etag);
    expect(ifNoneMatchMatches(etag, etag)).toBe(true);
    expect(ifNoneMatchMatches(`W/${etag}`, etag)).toBe(true);
    expect(ifNoneMatchMatches(`"other", ${etag}`, etag)).toBe(true);
    expect(ifNoneMatchMatches("*", etag)).toBe(true);
    expect(ifNoneMatchMatches('"nope"', etag)).toBe(false);
    expect(ifNoneMatchMatches(null, etag)).toBe(false);
  });
});

describe("compression: only where it wins", () => {
  const base = {
    contentType: "text/csv; charset=utf-8", bytes: 50_000,
    acceptEncoding: "gzip, deflate",
  };
  it("accepts large text/json/csv with gzip accepted", () => {
    expect(compressionDecision(base))
      .toEqual({ compress: true, encoding: "gzip" });
    expect(compressionDecision({ ...base, contentType: "application/json" })
      .compress).toBe(true);
  });
  it("refuses small, media, range, no-transform, q=0", () => {
    expect(compressionDecision({ ...base, bytes: 100 }))
      .toEqual({ compress: false, reason: "too-small" });
    expect(compressionDecision({ ...base, contentType: "image/png" }))
      .toEqual({ compress: false, reason: "incompressible-type" });
    expect(compressionDecision({ ...base, range: "bytes=0-99" }))
      .toEqual({ compress: false, reason: "range" });
    expect(compressionDecision({ ...base, cacheControl: "no-transform" }))
      .toEqual({ compress: false, reason: "no-transform" });
    expect(compressionDecision({ ...base, acceptEncoding: "gzip;q=0" }))
      .toEqual({ compress: false, reason: "not-accepted" });
    expect(compressionDecision({ ...base, acceptEncoding: null }))
      .toEqual({ compress: false, reason: "not-accepted" });
    expect(compressionDecision({ ...base, bytes: 99_000_000 }))
      .toEqual({ compress: false, reason: "too-large" });
  });
  it("gzipBody actually shrinks repetitive CSV and bounds input", async () => {
    const csv = "name,status\n".repeat(5_000);
    const gz = await gzipBody(csv);
    expect(gz.length).toBeLessThan(csv.length / 5);
    await expect(gzipBody("x".repeat(9 * 1024 * 1024)))
      .rejects.toThrow(TypeError);
  });
});

describe("heavy work off the request path", () => {
  it("small stays inline; heavy kinds/rows/bytes go background chunked", () => {
    expect(planWork({ kind: "read", estimatedRows: 100 }))
      .toEqual({ mode: "inline", reason: "small" });
    expect(planWork({ kind: "export", estimatedRows: 500 }).mode)
      .toBe("inline");
    expect(planWork({ kind: "backup", estimatedRows: 10 }))
      .toMatchObject({ mode: "background", reason: "heavy-kind" });
    expect(planWork({ kind: "export", estimatedRows: 50_000 }))
      .toMatchObject({ mode: "background", reason: "rows", chunks: 100 });
    expect(planWork({ kind: "report", estimatedBytes: 10_000_000 }))
      .toMatchObject({ mode: "background", reason: "bytes" });
  });
  it("past the background ceiling it rejects, never runs unbounded", () => {
    expect(planWork({ kind: "import", estimatedRows: 10_000_000 }))
      .toMatchObject({ mode: "reject", reason: "too-large" });
  });
  it("chunk windows are exact and bounded", () => {
    expect(chunkWindows(1_200, 500)).toEqual([
      { start: 0, end: 500 }, { start: 500, end: 1_000 },
      { start: 1_000, end: 1_200 },
    ]);
    expect(chunkWindows(0, 500)).toEqual([]);
  });
});

describe("noisy-neighbor: tenant concurrency + cost", () => {
  it("one tenant cannot hold every slot; release is idempotent", () => {
    const limiter = new TenantConcurrencyLimiter(
      { tenantCap: 2, globalCap: 4 });
    const a1 = limiter.acquire("tenant-a");
    const a2 = limiter.acquire("tenant-a");
    const a3 = limiter.acquire("tenant-a");
    expect(a1.allowed && a2.allowed).toBe(true);
    expect(a3).toMatchObject({ allowed: false, reason: "tenant-cap" });
    // Neighbour still gets in — that is the whole point.
    const b1 = limiter.acquire("tenant-b");
    expect(b1.allowed).toBe(true);
    a1.release(); a1.release(); // double-release frees nothing extra
    expect(limiter.stats().inFlight).toBe(2);
    expect(limiter.acquire("tenant-a").allowed).toBe(true);
    expect(limiter.stats()).toMatchObject({ shedTenantCap: 1 });
    expect(limiter.acquire("").reason).toBe("invalid-tenant");
  });

  it("global cap sheds with retry-after; tenantCap < globalCap always", () => {
    const limiter = new TenantConcurrencyLimiter(
      { tenantCap: 99, globalCap: 3 });
    expect(limiter.tenantCap).toBeLessThan(limiter.globalCap);
    limiter.acquire("a"); limiter.acquire("b"); limiter.acquire("c");
    expect(limiter.acquire("d")).toMatchObject({
      allowed: false, reason: "global-cap", retryAfterSeconds: 5,
    });
  });

  it("run() sheds to null instead of queueing unboundedly", async () => {
    const limiter = new TenantConcurrencyLimiter(
      { tenantCap: 1, globalCap: 2 });
    const held = limiter.acquire("a");
    await expect(limiter.run("a", async () => "x")).resolves.toBeNull();
    held.release();
    await expect(limiter.run("a", async () => "x")).resolves.toBe("x");
    expect(limiter.stats().inFlight).toBe(0);
  });

  it("cost budget prices heavy tenants and refills over time", () => {
    let now = 1_000_000;
    const budget = new TenantCostBudget({
      capacity: 100, refillPerSecond: 1, now: () => now,
    });
    expect(budget.trySpend("a", 60).allowed).toBe(true);
    expect(budget.trySpend("a", 60))
      .toMatchObject({ allowed: false, remaining: 40 });
    // Neighbour's bucket is untouched.
    expect(budget.trySpend("b", 60).allowed).toBe(true);
    now += 30_000; // +30 tokens
    const retry = budget.trySpend("a", 60);
    expect(retry.allowed).toBe(true);
    expect(budget.trySpend("a", 0).allowed).toBe(false);
    expect(budget.trySpend("", 1).allowed).toBe(false);
  });
});

describe("noisy-neighbor: job admission + fair dispatch", () => {
  it("tenant cap queues, queue-full sheds, admit when slots free", () => {
    expect(admitJob({ tenantInFlight: 0, globalInFlight: 0, queued: 0 }))
      .toEqual({ action: "admit" });
    expect(admitJob({ tenantInFlight: 2, globalInFlight: 3, queued: 0 }))
      .toEqual({ action: "queue", reason: "tenant-cap" });
    expect(admitJob({ tenantInFlight: 0, globalInFlight: 16, queued: 0 }))
      .toEqual({ action: "queue", reason: "global-cap" });
    expect(admitJob({ tenantInFlight: 2, globalInFlight: 3, queued: 500 }))
      .toMatchObject({ action: "shed", reason: "queue-full" });
    expect(claimBatchSize(10_000)).toBe(50);
    expect(claimBatchSize(0)).toBe(1);
  });

  it("fair order interleaves tenants; aging prevents starvation", () => {
    const now = 10_000_000;
    const jobs = [
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `a${i}`, tenantKey: "a", priority: 5,
        enqueuedAtMs: now - 1_000,
      })),
      { id: "b0", tenantKey: "b", priority: 5, enqueuedAtMs: now - 1_000 },
      { id: "c0", tenantKey: "c", priority: 0,
        enqueuedAtMs: now - 60 * 60 * 1000 }, // waited 1h: aged +10 cap
    ];
    const order = fairDispatchOrder(jobs, now).map((j) => j.id);
    // c's aged job leads its tenant and the round; b is not buried
    // behind all five of a's jobs.
    expect(order.indexOf("b0")).toBeLessThan(order.indexOf("a1"));
    expect(order[0]).toBe("c0");
    expect(order).toHaveLength(7);
    expect(effectivePriority(jobs[6], now)).toBe(10);
    expect(fairDispatchOrder(jobs, now, 2)).toHaveLength(2);
    // Input not mutated.
    expect(jobs[0].id).toBe("a0");
  });

  it("checkpoint + lease sizing are bounded", () => {
    expect(shouldCheckpoint({
      chunksSinceCheckpoint: 10, lastCheckpointAtMs: 0, nowMs: 1,
    })).toBe(true);
    expect(shouldCheckpoint({
      chunksSinceCheckpoint: 1, lastCheckpointAtMs: 0, nowMs: 31_000,
    })).toBe(true);
    expect(shouldCheckpoint({
      chunksSinceCheckpoint: 1, lastCheckpointAtMs: 0, nowMs: 1_000,
    })).toBe(false);
    const plan = leasePlan(120_000);
    expect(plan.leaseMs).toBe(plan.heartbeatMs * 3);
    expect(plan.attemptBudgetMs).toBeGreaterThanOrEqual(120_000);
  });
});

describe("noisy-neighbor: result cache quota + SWR", () => {
  it("a flooding tenant evicts its own entries, not neighbours'", () => {
    const c = new ResultCache({ maxEntries: 16, maxEntriesPerTenant: 4 });
    c.set("neighbour", "ai-proposal", { n: 0 }, { v: "keep" });
    for (let i = 0; i < 20; i++) {
      c.set("flood", "ai-proposal", { n: i }, { v: i });
    }
    expect(c.get("neighbour", "ai-proposal", { n: 0 }))
      .toEqual({ v: "keep" });
    expect(c.stats().size).toBeLessThanOrEqual(5);
    expect(c.stats().maxEntriesPerTenant).toBe(4);
  });

  it("byte budget bounds total retained memory", () => {
    const c = new ResultCache({ maxBytes: 20_000 });
    for (let i = 0; i < 10; i++) {
      c.set(`t${i}`, "ai-proposal", { n: i }, { blob: "x".repeat(4_000) });
    }
    expect(c.stats().bytes).toBeLessThanOrEqual(20_000);
    expect(c.stats().evictions).toBeGreaterThan(0);
  });

  it("stale-while-revalidate serves flagged stale inside grace only", () => {
    let now = 1_000;
    const c = new ResultCache({
      ttlMs: 100, staleGraceMs: 500, now: () => now,
    });
    c.set("t", "ai-proposal", { n: 1 }, { v: 1 });
    expect(c.getStale("t", "ai-proposal", { n: 1 }))
      .toEqual({ value: { v: 1 }, stale: false });
    now += 200; // past TTL, inside grace
    expect(c.get("t", "ai-proposal", { n: 1 })).toBeUndefined();
    // get() dropped it on expiry; re-set to exercise the stale path.
    c.set("t", "ai-proposal", { n: 1 }, { v: 1 });
    now += 200;
    expect(c.getStale("t", "ai-proposal", { n: 1 }))
      .toEqual({ value: { v: 1 }, stale: true });
    now += 1_000; // past grace
    expect(c.getStale("t", "ai-proposal", { n: 1 })).toBeUndefined();
    expect(c.stats().staleHits).toBe(1);
  });
});

describe("metrics: latency / throughput / error / DB / slow", () => {
  beforeEach(() => resetMetricsForTests(1_700_000_000_000));

  it("request histogram, error rate, bytes, per-route stats", () => {
    const t = 1_700_000_000_000;
    recordRequest({ route: "/api/events/:id", status: 200,
      durationMs: 40, bytesOut: 1_000, nowMs: t });
    recordRequest({ route: "/api/events/:id", status: 500,
      durationMs: 1_500, bytesOut: 100, nowMs: t + 1_000 });
    recordRequest({ route: "/api/health", status: 404,
      durationMs: 5, nowMs: t + 2_000 });
    const snap = metricsSnapshot(t + 60_000);
    expect(snap.requests.total).toBe(3);
    expect(snap.requests.errors5xx).toBe(1);
    expect(snap.requests.clientErrors4xx).toBe(1);
    expect(snap.requests.errorRate).toBeCloseTo(1 / 3);
    expect(snap.requests.slow).toBe(1);
    expect(snap.requests.bytesOut).toBe(1_100);
    expect(snap.requests.latencyBuckets.le_50).toBe(1);
    expect(snap.requests.latencyBuckets.le_2500).toBe(1);
    expect(snap.requests.routes["/api/events/:id"].requests).toBe(2);
    expect(snap.requests.p50MsApprox).not.toBeNull();
  });

  it("throughput ring: lastMinute ages out honestly", () => {
    const t = 1_700_000_000_000;
    recordRequest({ route: "/api/health", status: 200,
      durationMs: 5, nowMs: t });
    recordRequest({ route: "/api/health", status: 200,
      durationMs: 5, nowMs: t + 30_000 });
    expect(metricsSnapshot(t + 30_000).requests.lastMinute).toBe(2);
    expect(metricsSnapshot(t + 61_000).requests.lastMinute).toBe(1);
    expect(metricsSnapshot(t + 300_000).requests.lastMinute).toBe(0);
    expect(metricsSnapshot(t + 60_000).requests.perMinuteAvg).toBe(2);
  });

  it("route labels collapse ids and never leak them", () => {
    expect(sanitiseRouteLabel(
      "/api/events/83581d90-a4b0-488c-aacb-6af1fe345454/export"))
      .toBe("/api/events/:id/export");
    expect(sanitiseRouteLabel("/api/guests/12345")).toBe("/api/guests/:id");
    expect(sanitiseRouteLabel("not a route")).toBe("__other__");
    recordRequest({
      route: "/api/events/83581d90-a4b0-488c-aacb-6af1fe345454",
      status: 200, durationMs: 10, nowMs: 1_700_000_000_000,
    });
    expect(JSON.stringify(metricsSnapshot()))
      .not.toContain("83581d90");
  });

  it("route cardinality is capped with overflow bucket", () => {
    for (let i = 0; i < 200; i++) {
      recordRequest({ route: `/api/r${i}`, status: 200, durationMs: 1,
        nowMs: 1_700_000_000_000 });
    }
    const routes = metricsSnapshot().requests.routes;
    expect(Object.keys(routes).length).toBeLessThanOrEqual(65);
    expect(routes.__other__.requests).toBeGreaterThan(0);
  });

  it("DB queries: histogram, slow per operation, errors, max", () => {
    recordDbQuery({ operation: "guests.list", durationMs: 3 });
    recordDbQuery({ operation: "guests.list", durationMs: DB_SLOW_MS + 50 });
    recordDbQuery({ operation: "export.csv", durationMs: 900, ok: false });
    recordDbQuery({ operation: "bad label with spaces", durationMs: 999 });
    const db = metricsSnapshot().db;
    expect(db.queries).toBe(4);
    expect(db.errors).toBe(1);
    expect(db.slow).toBe(3);
    expect(db.maxLatencyMs).toBe(999);
    expect(db.slowByOperation["guests.list"]).toBe(1);
    expect(db.slowByOperation.__other__).toBe(1);
    expect(db.latencyBuckets.le_5).toBe(1);
  });

  it("metrics module stays free of node: imports (client-bundle law)", () => {
    const src = readFileSync("src/lib/metrics.ts", "utf8");
    expect(src).not.toMatch(/from "node:/);
    expect(src).not.toMatch(/from "crypto"/);
  });
});
