/**
 * Cost lane (2026-12-23): the Gemini vision call carries a
 * maxOutputTokens bound. The text provider was capped in the
 * parallel23 output-cap slice, but vision — the other direct
 * Gemini fetch — sent no cap, so one runaway/abused photo read
 * could generate (and bill, and burn free-tier quota) with no
 * code-level ceiling. Cap sized from the validated shape, never
 * below it: one table row with a short note is ~154 JSON chars
 * (~44 tokens at 3.5 chars/token), so 150 tables + features +
 * couldNotShow is ~6,745 tokens estimated; 8,192 covers that
 * with headroom. A truncated reply lands in the existing honest
 * fallback (unreadable answer -> describe the hall instead).
 * Normal-call saving is ~0 honestly; this removes the tail.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GeminiVisionProvider,
  VISION_MAX_OUTPUT_TOKENS,
} from "@/lib/shared/vision-gemini";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQ";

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
        candidates: [
          {
            content: {
              parts: [
                {
                  text: '{"tables":[],"features":[],"couldNotShow":[],"peopleVisible":false}',
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 20 },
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

describe("GeminiVisionProvider output-token cap (cost bound)", () => {
  it("sends the cap and keeps the strict-JSON shape", async () => {
    process.env.GEMINI_API_KEY = "test-key-not-real";
    const { sent } = stubFetchOk();
    const out = await new GeminiVisionProvider().readPhoto(PHOTO);
    expect(out.tables).toEqual([]);
    expect(sent).toHaveLength(1);
    expect(sent[0].generationConfig.responseMimeType).toBe("application/json");
    expect(sent[0].generationConfig.maxOutputTokens).toBe(8192);
    expect(VISION_MAX_OUTPUT_TOKENS).toBe(8192);
  });
});
