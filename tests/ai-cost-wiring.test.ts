import { describe, expect, it } from "vitest";
import { recordGeminiUsage } from "@/lib/ai-cost";
import { costSnapshot, resetCostLedgerForTests } from "@/lib/cost-ledger";

describe("ai-cost wiring", () => {
  it("records tokens (thinking as output) priced from the table", () => {
    resetCostLedgerForTests();
    recordGeminiUsage("ai.text", "gemini-3.5-flash-lite", {
      usageMetadata: {
        promptTokenCount: 1_000_000,
        candidatesTokenCount: 100_000,
        thoughtsTokenCount: 100_000,
      },
    });
    const snap = costSnapshot();
    expect(snap.totals.aiCalls).toBe(1);
    expect(snap.totals.inputTokens).toBe(1_000_000);
    expect(snap.totals.outputTokens).toBe(200_000);
    // $0.30 in + 0.2M × $2.50 out = $0.80
    expect(snap.totals.estimatedUsd).toBeCloseTo(0.8, 8);
    expect(snap.byFunction["ai.text"]?.aiCalls).toBe(1);
  });

  it("missing/garbage usage still counts the call, never throws", () => {
    resetCostLedgerForTests();
    recordGeminiUsage("ai.vision", "unknown-model", null);
    recordGeminiUsage("ai.vision", "unknown-model", {
      usageMetadata: { promptTokenCount: "x", candidatesTokenCount: -3 },
    });
    const snap = costSnapshot();
    expect(snap.totals.aiCalls).toBe(2);
    expect(snap.totals.inputTokens).toBe(0);
    expect(snap.totals.unpricedAiCalls).toBe(2);
  });
});
