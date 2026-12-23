/**
 * Cost lane (2026-12-23): every Gemini text call carries a
 * maxOutputTokens bound. Before this slice the provider sent no
 * cap at all, so one runaway/abused call could generate (and bill,
 * and burn free-tier quota) without a code-level ceiling — the
 * model-routing budgets existed but no caller consumed them.
 * Caps are sized from each caller's own validated output shape,
 * never below it: guest answer <=60 words prompt / 600-char slice,
 * phrasing rewords a bounded body, organize returns <=60 JSON
 * suggestions scaled by the rows actually sent.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiTextProvider, phraseOrganizerAnswer } from "@/features/ai";
import type { TextProvider } from "@/lib/ai-types";

interface SentBody {
  generationConfig: { responseMimeType: string; maxOutputTokens?: number };
}

function stubFetchOk(): { sent: SentBody[] } {
  const sent: SentBody[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body) as SentBody);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"text":"ok"}' }] } }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
      }),
      text: async () => "",
    };
  });
  return { sent };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
});

describe("GeminiTextProvider output-token cap (cost bound)", () => {
  it("bounds a caller that forgets: default cap is sent, JSON shape kept", async () => {
    process.env.GEMINI_API_KEY = "test-key-not-real";
    const { sent } = stubFetchOk();
    const out = await new GeminiTextProvider().generateText("hello");
    expect(out.text).toBe('{"text":"ok"}');
    expect(sent).toHaveLength(1);
    expect(sent[0].generationConfig.responseMimeType).toBe("application/json");
    expect(sent[0].generationConfig.maxOutputTokens).toBe(1024);
  });

  it("honours an explicit per-call cap", async () => {
    process.env.GEMINI_API_KEY = "test-key-not-real";
    const { sent } = stubFetchOk();
    await new GeminiTextProvider().generateText("hello", { maxOutputTokens: 512 });
    expect(sent[0].generationConfig.maxOutputTokens).toBe(512);
  });

  it("clamps an absurd cap to the ceiling and a tiny cap to the floor", async () => {
    process.env.GEMINI_API_KEY = "test-key-not-real";
    const { sent } = stubFetchOk();
    const p = new GeminiTextProvider();
    await p.generateText("hello", { maxOutputTokens: 100_000 });
    await p.generateText("hello", { maxOutputTokens: 1 });
    expect(sent[0].generationConfig.maxOutputTokens).toBe(4096);
    expect(sent[1].generationConfig.maxOutputTokens).toBe(64);
  });
});

describe("phrasing cap scales with the body it rewords", () => {
  it("passes a bounded cap sized to the deterministic body", async () => {
    const seen: Array<number | undefined> = [];
    const provider: TextProvider = {
      name: "fake",
      model: "fake",
      generateText: async (_prompt, opts) => {
        seen.push(opts?.maxOutputTokens);
        return { text: "Confirmed: 4 guests.", latencyMs: 1 };
      },
    };
    const body = "Confirmed: 4 guests.";
    const out = await phraseOrganizerAnswer(
      { text: body, body, sources: [], protectedTerms: [] },
      "en",
      provider,
    );
    expect(out.phrased).toBe(true);
    // 256 thinking/headroom + body chars, floored at 384.
    expect(seen).toEqual([384]);
  });
});
