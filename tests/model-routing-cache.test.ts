import { describe, expect, it } from "vitest";
import { MODEL_COSTS } from "@/lib/agent-brain";
import {
  MODEL_ROUTING, resolveRoute, routeCandidates,
} from "@/lib/model-routing";
import {
  FORBIDDEN_CACHE_KINDS, ResultCache, resultCacheKey,
} from "@/lib/result-cache";

describe("model routing: deterministic first, cheapest suitable", () => {
  it("deterministic never reaches a model, env cannot change that", () => {
    const r = resolveRoute("deterministic", {
      AGENT_MODEL_CLASSIFY: "gemini-3.5-flash-lite",
    });
    expect(r.model).toBeNull();
    expect(r.maxCostUsd).toBe(0);
    expect(routeCandidates("deterministic", {})).toEqual([]);
  });

  it("each model task maps cheapest-suitable with budget+fallback", () => {
    expect(resolveRoute("classify", {}).model?.modelId)
      .toBe("gemini-3.1-flash-lite");
    expect(resolveRoute("design-pick", {}).model?.modelId)
      .toBe("gemini-3.1-flash-lite");
    expect(resolveRoute("writing", {}).model?.modelId)
      .toBe("gemini-3.5-flash-lite");
    expect(resolveRoute("vision", {}).model?.modelId)
      .toBe("gemini-3.5-flash-lite");
    expect(routeCandidates("classify", {}).map((m) => m.modelId))
      .toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
    // Vision: no invented fallback capability.
    expect(routeCandidates("vision", {})).toHaveLength(1);
    for (const route of Object.values(MODEL_ROUTING)) {
      if (route.primary) {
        expect(route.maxInputTokens).toBeGreaterThan(0);
        expect(route.maxOutputTokens).toBeGreaterThan(0);
        expect(route.envOverride).toMatch(/^AGENT_MODEL_/);
      }
    }
  });

  it("retired 2.5 line is never routed to, despite lowest price", () => {
    const ids = Object.values(MODEL_ROUTING).flatMap((r) => [
      r.primary?.modelId, ...r.fallbacks.map((f) => f.modelId),
    ]);
    expect(ids).not.toContain("gemini-2.5-flash-lite");
  });

  it("prices equal the verified MODEL_COSTS table, none invented", () => {
    for (const route of Object.values(MODEL_ROUTING)) {
      for (const m of [route.primary, ...route.fallbacks]) {
        if (!m) continue;
        const verified = MODEL_COSTS.find((x) => x.id === m.modelId);
        expect(verified, m.modelId).toBeDefined();
        expect(m.inputUsdPer1M).toBe(verified?.input);
        expect(m.outputUsdPer1M).toBe(verified?.output);
        expect(m.freeTier).toBe(verified?.freeTier);
      }
    }
    // classify worst case: 2000*0.25 + 200*1.50 per 1M = $0.0008
    expect(resolveRoute("classify", {}).maxCostUsd).toBeCloseTo(0.0008);
  });

  it("per-task env override renames primary, budget unchanged", () => {
    const r = resolveRoute("classify", {
      AGENT_MODEL_CLASSIFY: "gemini-3.5-flash-lite",
      AGENT_MODEL_WRITING: "gemini-3.1-flash-lite",
    });
    expect(r.model?.modelId).toBe("gemini-3.5-flash-lite");
    expect(r.overridden).toBe(true);
    expect(r.maxOutputTokens).toBe(200);
    // Override dedupes against the fallback list.
    expect(routeCandidates("classify", {
      AGENT_MODEL_CLASSIFY: "gemini-3.5-flash-lite",
    }).map((m) => m.modelId)).toEqual(["gemini-3.5-flash-lite"]);
  });

  it("unknown override model is unpriced, never guessed", () => {
    const r = resolveRoute("writing", {
      AGENT_MODEL_WRITING: "some-future-model",
    });
    expect(r.model?.modelId).toBe("some-future-model");
    expect(r.priced).toBe(false);
    expect(r.maxCostUsd).toBeNull();
  });
});

describe("result cache: tenant-scoped, bounded, proposals only", () => {
  const input = { eventId: "e1", textHash: "abc" };

  it("hit/miss counters and deep-copy isolation", () => {
    const c = new ResultCache();
    expect(c.get("tenant-a", "ai-proposal", input)).toBeUndefined();
    expect(c.set("tenant-a", "ai-proposal", input,
      { tool: "events.stats", counts: { confirmed: 8 } }).ok).toBe(true);
    const hit = c.get<{ counts: { confirmed: number } }>(
      "tenant-a", "ai-proposal", input);
    expect(hit?.counts.confirmed).toBe(8);
    if (hit) hit.counts.confirmed = 999;
    expect(c.get<{ counts: { confirmed: number } }>(
      "tenant-a", "ai-proposal", input)?.counts.confirmed).toBe(8);
    expect(c.stats()).toMatchObject({ hits: 2, misses: 1, sets: 1 });
  });

  it("cross-tenant hit impossible; key retains no raw text/tenant", () => {
    const c = new ResultCache();
    c.set("tenant-a", "ai-proposal", input, { tool: "events.list" });
    expect(c.get("tenant-b", "ai-proposal", input)).toBeUndefined();
    const key = resultCacheKey("tenant-a", "ai-proposal",
      { text: "secret guest words" });
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("tenant-a");
    expect(resultCacheKey("tenant-a", "ai-proposal", input))
      .not.toBe(resultCacheKey("tenant-b", "ai-proposal", input));
    // Key order in input does not matter.
    expect(resultCacheKey("t", "ai-proposal", { a: 1, b: 2 }))
      .toBe(resultCacheKey("t", "ai-proposal", { b: 2, a: 1 }));
  });

  it("approvals/writes/sends/unknown kinds and missing tenant refused", () => {
    const c = new ResultCache();
    for (const kind of [...FORBIDDEN_CACHE_KINDS, "whatever"]) {
      expect(c.set("tenant-a", kind, input, { ok: true }))
        .toEqual({ ok: false, reason: "kind" });
      expect(c.get("tenant-a", kind, input)).toBeUndefined();
    }
    expect(c.set("", "ai-proposal", input, { ok: true }))
      .toEqual({ ok: false, reason: "tenant" });
    expect(c.stats().refusals).toBe(FORBIDDEN_CACHE_KINDS.length + 2);
    expect(c.stats().size).toBe(0);
  });

  it("PII-shaped values refused at any depth; oversize refused", () => {
    const c = new ResultCache();
    expect(c.set("t", "ai-proposal", input,
      { proposal: { guestName: "Someone" } }))
      .toEqual({ ok: false, reason: "pii" });
    expect(c.set("t", "ai-proposal", input,
      { contact: [{ email: "a@example.com" }] }))
      .toEqual({ ok: false, reason: "pii" });
    expect(c.set("t", "vision-layout", input,
      { blob: "x".repeat(20_000) }))
      .toEqual({ ok: false, reason: "size" });
    expect(c.stats().size).toBe(0);
  });

  it("TTL expiry is a miss; LRU evicts least-recently-used", () => {
    let now = 1_000;
    const c = new ResultCache({ maxEntries: 2, ttlMs: 100, now: () => now });
    c.set("t", "ai-proposal", { n: 1 }, { v: 1 });
    now += 101;
    expect(c.get("t", "ai-proposal", { n: 1 })).toBeUndefined();
    expect(c.stats().expirations).toBe(1);

    c.set("t", "ai-proposal", { n: 1 }, { v: 1 });
    c.set("t", "ai-proposal", { n: 2 }, { v: 2 });
    expect(c.get("t", "ai-proposal", { n: 1 })).toEqual({ v: 1 });
    c.set("t", "ai-proposal", { n: 3 }, { v: 3 }); // evicts n:2
    expect(c.get("t", "ai-proposal", { n: 2 })).toBeUndefined();
    expect(c.get("t", "ai-proposal", { n: 3 })).toEqual({ v: 3 });
    expect(c.stats()).toMatchObject({ size: 2, evictions: 1 });
  });

  it("invalidateTenant drops only that tenant", () => {
    const c = new ResultCache();
    c.set("tenant-a", "design-proposal", input, { pattern: "arch" });
    c.set("tenant-b", "design-proposal", input, { pattern: "arch" });
    expect(c.invalidateTenant("tenant-a")).toBe(1);
    expect(c.get("tenant-a", "design-proposal", input)).toBeUndefined();
    expect(c.get("tenant-b", "design-proposal", input))
      .toEqual({ pattern: "arch" });
  });
});
