/**
 * Cost ledger (real cost measurement slice).
 *
 * Pins: AI calls aggregate by function/model/event with USD priced
 * by the existing estimateCostUsd table, deterministic ops count at
 * zero model cost, coarse DB/storage/network units accumulate,
 * raw event ids never appear (salted hash keys only), labels are
 * sanitised + cardinality-capped with overflow buckets, invalid
 * numbers cannot poison totals, and the operator composition
 * carries the cost summary while metrics.ts stays node:-free
 * (logger/client chain, CI340).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { estimateCostUsd } from "@/lib/agent-brain";
import {
  COST_MAX_EVENTS, COST_MAX_FUNCTIONS, costSnapshot,
  recordAiCall, recordDeterministicOp, recordResourceUnits,
  resetCostLedgerForTests,
} from "@/lib/cost-ledger";
import { metricsSnapshot, resetMetricsForTests } from "@/lib/metrics";

const EVENT_A = "83581d90-a4b0-488c-aacb-6af1fe345454";
const EVENT_B = "12ee962d-95fb-4043-9aa6-8048ec13b441";
const MODEL = "gemini-2.5-flash-lite";

beforeEach(() => {
  resetCostLedgerForTests(1_700_000_000_000);
  resetMetricsForTests(1_700_000_000_000);
});

describe("cost ledger", () => {
  it("aggregates AI calls by function, model and hashed event", () => {
    const usd = estimateCostUsd(MODEL, 1_000_000, 1_000_000);
    expect(usd).toBeCloseTo(0.5);
    recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: 1_000_000,
      outputTokens: 1_000_000, estimatedUsd: usd, eventId: EVENT_A });
    recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: 500,
      outputTokens: 250, estimatedUsd: estimateCostUsd(MODEL, 500, 250),
      eventId: EVENT_A });
    recordAiCall({ fn: "agent.design", model: MODEL, inputTokens: 100,
      outputTokens: 0, estimatedUsd: estimateCostUsd(MODEL, 100, 0),
      eventId: EVENT_B });

    const snap = costSnapshot();
    expect(snap.totals.aiCalls).toBe(3);
    expect(snap.totals.inputTokens).toBe(1_000_600);
    expect(snap.totals.outputTokens).toBe(1_000_250);
    expect(snap.totals.estimatedUsd).toBeCloseTo(0.50016, 5);
    expect(snap.byFunction["agent.plan"].aiCalls).toBe(2);
    expect(snap.byFunction["agent.design"].aiCalls).toBe(1);
    expect(snap.byModel[MODEL].calls).toBe(3);
    // Same event groups under one hashed key; raw ids never appear.
    expect(snap.topEvents).toHaveLength(2);
    expect(snap.topEvents[0].aiCalls).toBe(2);
    expect(snap.topEvents[0].eventKey).toMatch(/^ev_[0-9a-f]{16}$/);
    expect(snap.topEvents[0].eventKey).not.toBe(snap.topEvents[1].eventKey);
    const json = JSON.stringify(snap);
    expect(json).not.toContain(EVENT_A);
    expect(json).not.toContain(EVENT_B);
  });

  it("counts deterministic ops at zero model cost", () => {
    recordDeterministicOp({ fn: "agent.plan.deterministic", eventId: EVENT_A });
    recordDeterministicOp({ fn: "agent.plan.deterministic" });
    const snap = costSnapshot();
    expect(snap.totals.deterministicOps).toBe(2);
    expect(snap.totals.aiCalls).toBe(0);
    expect(snap.totals.estimatedUsd).toBe(0);
    expect(snap.byFunction["agent.plan.deterministic"].deterministicOps).toBe(2);
    expect(snap.topEvents).toHaveLength(1); // only the event-scoped op
  });

  it("accumulates coarse db/storage/network units per function and event", () => {
    recordResourceUnits({ fn: "events.list", kind: "db", units: 3, eventId: EVENT_A });
    recordResourceUnits({ fn: "photos.upload", kind: "storage", units: 512, eventId: EVENT_A });
    recordResourceUnits({ fn: "invite.render", kind: "network", units: 42 });
    const snap = costSnapshot();
    expect(snap.totals.dbUnits).toBe(3);
    expect(snap.totals.storageUnits).toBe(512);
    expect(snap.totals.networkUnits).toBe(42);
    expect(snap.totals.estimatedUsd).toBe(0);
    expect(snap.topEvents[0]).toMatchObject({ dbUnits: 3, storageUnits: 512 });
  });

  it("flags unpriced AI calls instead of silently costing $0", () => {
    // estimateCostUsd returns null for an unknown model: that null
    // must stay visible, not collapse into a priced zero.
    expect(estimateCostUsd("unknown-model-x", 10, 10)).toBeNull();
    recordAiCall({ fn: "agent.plan", model: "unknown-model-x",
      inputTokens: 10, outputTokens: 10, estimatedUsd: null });
    const snap = costSnapshot();
    expect(snap.totals.unpricedAiCalls).toBe(1);
    expect(snap.totals.estimatedUsd).toBe(0);
    expect(snap.byModel["unknown-model-x"].unpricedCalls).toBe(1);
  });

  it("clamps invalid numbers so totals cannot be poisoned", () => {
    recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: -5,
      outputTokens: Number.NaN, estimatedUsd: Number.POSITIVE_INFINITY });
    recordResourceUnits({ fn: "events.list", kind: "db", units: -3 });
    const snap = costSnapshot();
    expect(snap.totals.inputTokens).toBe(0);
    expect(snap.totals.outputTokens).toBe(0);
    expect(snap.totals.estimatedUsd).toBe(0);
    expect(snap.totals.unpricedAiCalls).toBe(1); // invalid USD = unpriced
    expect(snap.totals.dbUnits).toBe(0);
    expect(JSON.stringify(snap)).not.toContain("null");
  });

  it("sanitises hostile function/model labels into __other__", () => {
    recordAiCall({ fn: "guest hunter2 checked in", model: "x".repeat(200),
      inputTokens: 1, outputTokens: 1, estimatedUsd: 0.01 });
    const snap = costSnapshot();
    expect(snap.byFunction.__other__.aiCalls).toBe(1);
    expect(snap.byModel.__other__.calls).toBe(1);
    expect(JSON.stringify(snap)).not.toContain("hunter2");
  });

  it("caps function and event cardinality, preserving totals", () => {
    for (let i = 0; i < COST_MAX_FUNCTIONS + 40; i++) {
      recordDeterministicOp({ fn: `fn-${i}` });
    }
    for (let i = 0; i < COST_MAX_EVENTS + 40; i++) {
      recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: 10,
        outputTokens: 0, estimatedUsd: 0.001, eventId: `event-${i}` });
    }
    const snap = costSnapshot(5);
    expect(Object.keys(snap.byFunction).length)
      .toBeLessThanOrEqual(COST_MAX_FUNCTIONS + 1);
    expect(snap.byFunction.__other__.deterministicOps).toBeGreaterThan(0);
    expect(snap.totals.deterministicOps).toBe(COST_MAX_FUNCTIONS + 40);
    expect(snap.totals.aiCalls).toBe(COST_MAX_EVENTS + 40);
    expect(snap.totals.estimatedUsd)
      .toBeCloseTo((COST_MAX_EVENTS + 40) * 0.001, 6);
    expect(snap.topEvents).toHaveLength(5);
    // Overflow events fold into one __other__ bucket, still counted.
    const full = costSnapshot(COST_MAX_EVENTS + 100);
    expect(full.topEvents.length).toBeLessThanOrEqual(COST_MAX_EVENTS + 1);
    expect(full.topEvents.some((e) => e.eventKey === "__other__")).toBe(true);
    const eventCalls = full.topEvents.reduce((a, e) => a + e.aiCalls, 0);
    expect(eventCalls).toBe(COST_MAX_EVENTS + 40);
  });

  it("orders top events by estimated USD, then calls", () => {
    recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: 0,
      outputTokens: 0, estimatedUsd: 0.01, eventId: EVENT_B });
    recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: 0,
      outputTokens: 0, estimatedUsd: 0.5, eventId: EVENT_A });
    const snap = costSnapshot();
    expect(snap.topEvents[0].estimatedUsd).toBeCloseTo(0.5);
    expect(snap.topEvents[1].estimatedUsd).toBeCloseTo(0.01);
  });

  it("snapshot is a copy; mutating it cannot corrupt the ledger", () => {
    recordDeterministicOp({ fn: "agent.plan.deterministic" });
    const snap = costSnapshot();
    snap.totals.deterministicOps = 999;
    snap.byFunction["agent.plan.deterministic"].deterministicOps = 999;
    const again = costSnapshot();
    expect(again.totals.deterministicOps).toBe(1);
    expect(again.byFunction["agent.plan.deterministic"].deterministicOps).toBe(1);
  });

  it("operator composition carries cost; metrics stays node:-free (CI340)", () => {
    recordAiCall({ fn: "agent.plan", model: MODEL, inputTokens: 100,
      outputTokens: 50, estimatedUsd: estimateCostUsd(MODEL, 100, 50),
      eventId: EVENT_A });
    // The route composes { ...metricsSnapshot(), cost: costSnapshot() };
    // metrics.ts itself must not import cost-ledger (node:crypto
    // would reach client bundles through logger.ts).
    const snap = { ...metricsSnapshot(1_700_000_060_000), cost: costSnapshot() };
    expect(snap.cost.totals.aiCalls).toBe(1);
    expect(snap.cost.topEvents).toHaveLength(1);
    expect(JSON.stringify(snap)).not.toContain(EVENT_A);
    const metricsSrc = readFileSync("src/lib/metrics.ts", "utf8");
    expect(metricsSrc).not.toMatch(/from ["']node:/);
    expect(metricsSrc).not.toContain('from "./cost-ledger"');
    resetCostLedgerForTests(1_700_000_000_000);
    expect(costSnapshot().totals.aiCalls).toBe(0);
    expect(costSnapshot().topEvents).toHaveLength(0);
  });
});
