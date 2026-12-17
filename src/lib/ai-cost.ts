/**
 * AI cost call-site wiring — one leaf every model caller records
 * through, so per-function/per-event spend is measured where the
 * tokens are actually spent (docs/cost-engineering.md).
 *
 * The provider response's own usageMetadata is the source of truth
 * for tokens; estimateCostUsd (agent-brain MODEL_COSTS) prices it.
 * Recording never throws into the caller: measurement must not
 * break the feature it measures. No prompt/response content, no
 * guest data — counts and a sanitised function label only
 * (cost-ledger enforces the shape).
 */
import { estimateCostUsd } from "./agent-brain";
import { recordAiCall } from "./cost-ledger";

interface UsageMetadata {
  promptTokenCount?: unknown;
  candidatesTokenCount?: unknown;
  thoughtsTokenCount?: unknown;
}

function count(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0
    ? Math.floor(v) : 0;
}

/** Record one model call with already-known token counts. */
export function recordModelUsage(
  fn: string, model: string,
  inputTokens: number, outputTokens: number, eventId?: string,
): void {
  try {
    const input = count(inputTokens);
    const output = count(outputTokens);
    recordAiCall({
      fn, model, inputTokens: input, outputTokens: output,
      estimatedUsd: estimateCostUsd(model, input, output),
      eventId,
    });
  } catch {
    // Measurement is best-effort; the feature result stands.
  }
}

/** Record one Gemini generateContent call from its raw JSON body. */
export function recordGeminiUsage(
  fn: string, model: string, json: unknown, eventId?: string,
): void {
  try {
    const usage = (json as { usageMetadata?: UsageMetadata } | null)
      ?.usageMetadata;
    const inputTokens = count(usage?.promptTokenCount);
    // Thinking tokens bill as output on Gemini; count them there.
    const outputTokens = count(usage?.candidatesTokenCount)
      + count(usage?.thoughtsTokenCount);
    recordModelUsage(fn, model, inputTokens, outputTokens, eventId);
  } catch {
    // Measurement is best-effort; the feature result stands.
  }
}
