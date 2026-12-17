/**
 * Operational metrics basics (engineering-maturity slice D).
 *
 * Pins: counters count log events/health probes without payloads,
 * labels are sanitised + cardinality-capped (unbounded label growth
 * is the scale debt this guards), latency buckets are coarse and
 * exact at boundaries, the operator route refuses anonymous callers
 * flatly, and no secret-shaped value can appear in a snapshot.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { checkHealth } from "@/lib/health";
import { logError, logInfo } from "@/lib/logger";
import {
  METRICS_MAX_LABELS, metricsSnapshot, recordHealthProbe,
  recordLogEvent, resetMetricsForTests,
} from "@/lib/metrics";
import { GET, POST } from "@/app/api/operator/metrics/route";

beforeEach(() => {
  resetMetricsForTests(1_700_000_000_000);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("metrics registry", () => {
  it("counts log events and error codes, never messages", () => {
    logInfo("audit", { message: "guest hunter2 checked in" });
    logError("api.error", { code: "INTERNAL_ERROR", message: "boom hunter2" });
    logError("api.error", { code: "INTERNAL_ERROR" });
    const snap = metricsSnapshot(1_700_000_060_000);
    expect(snap.logCounts).toEqual({ "info:audit": 1, "error:api.error": 2 });
    expect(snap.errorCodes).toEqual({ INTERNAL_ERROR: 2 });
    expect(snap.uptimeSeconds).toBe(60);
    expect(JSON.stringify(snap)).not.toContain("hunter2");
  });

  it("sanitises hostile labels into the overflow bucket", () => {
    recordLogEvent("error", "x".repeat(500), "code with spaces / path");
    recordLogEvent("error", "ok.event", "FINE_CODE");
    const snap = metricsSnapshot();
    expect(snap.logCounts["error:__other__"]).toBe(1);
    expect(snap.logCounts["error:ok.event"]).toBe(1);
    expect(snap.errorCodes).toEqual({ __other__: 1, FINE_CODE: 1 });
  });

  it("caps distinct labels so memory cannot grow without bound", () => {
    for (let i = 0; i < METRICS_MAX_LABELS + 50; i++) {
      recordLogEvent("info", `event-${i}`);
    }
    const snap = metricsSnapshot();
    expect(Object.keys(snap.logCounts).length).toBeLessThanOrEqual(METRICS_MAX_LABELS + 1);
    expect(snap.logCounts["info:__other__"]).toBeGreaterThan(0);
    const total = Object.values(snap.logCounts).reduce((a, b) => a + b, 0);
    expect(total).toBe(METRICS_MAX_LABELS + 50);
  });

  it("buckets health latency at exact boundaries and tracks last status", () => {
    recordHealthProbe(true, 10, 1_700_000_001_000);
    recordHealthProbe(true, 11, 1_700_000_002_000);
    recordHealthProbe(false, 5_000, 1_700_000_003_000);
    const h = metricsSnapshot().health;
    expect(h).toMatchObject({ checks: 3, ok: 2, degraded: 1, lastStatus: "degraded" });
    expect(h.latencyBuckets.le_10).toBe(1);
    expect(h.latencyBuckets.le_50).toBe(1);
    expect(h.latencyBuckets.gt_2000).toBe(1);
    expect(h.lastCheckedAt).toBe(new Date(1_700_000_003_000).toISOString());
  });

  it("checkHealth records its probe while the public body stays minimal", async () => {
    const ok = await checkHealth(async () => {}, {});
    expect(Object.keys(ok.body).sort()).toEqual(["db", "status"]);
    const bad = await checkHealth(async () => { throw new Error("down"); }, {});
    expect(bad.statusCode).toBe(503);
    const h = metricsSnapshot().health;
    expect(h).toMatchObject({ checks: 2, ok: 1, degraded: 1 });
  });
});

describe("GET /api/operator/metrics", () => {
  it("refuses anonymous callers flatly (no shape leak)", async () => {
    const res = await GET(new NextRequest("http://localhost/api/operator/metrics", {
      headers: { "x-vercel-forwarded-for": "203.0.113.20" },
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe("OPERATOR_REQUIRED");
    expect(JSON.stringify(body)).not.toContain("logCounts");
  });

  it("answers 405 JSON for POST", async () => {
    const res = await POST();
    expect(res.status).toBe(405);
    expect((await res.json()).code).toBe("METHOD_NOT_ALLOWED");
  });
});
