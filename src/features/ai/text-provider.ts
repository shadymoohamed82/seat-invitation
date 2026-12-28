/**
 * AI Gemini text-provider leaf (feature-boundaries row 7; was
 * section 4 of the ai index god module). The guest-Q&A test seam
 * lives in shared `@/lib/ai-test-seam`, not the public index.
 */
import {
  AI_TEXT_DEFAULT_MAX_OUTPUT_TOKENS,
  AI_TEXT_MAX_OUTPUT_TOKENS_CEILING,
  AI_TEXT_MIN_OUTPUT_TOKENS,
  AI_TEXT_TIMEOUT_MS,
  AiError,
  type TextProvider,
} from "@/lib/ai-types";
import { GEMINI_MODEL, geminiApiKey } from "@/lib/shared/vision-gemini";
import { guestQaTestProvider, orgQueryTestProvider } from "@/lib/ai-test-seam";
import { recordGeminiUsage } from "@/lib/ai-cost";
import { aiOrgQueryPhrasingEnabled } from "@/lib/shared/ai-phrasing-mode";

// ---------------------------------------------------------------------------
// (4) Gemini text provider — raw fetch, the vision pattern
// ---------------------------------------------------------------------------

/**
 * Gemini text provider (Direction 3, stage 1) — raw `fetch`, the
 * vision pattern (`src/lib/shared/vision-gemini.ts`) reused verbatim where
 * it fits: shared `geminiApiKey()` and `GEMINI_MODEL` (one model for
 * all text stages, D-AI3 — never a second model var), the `?key=`
 * call shape, strict-JSON `responseMimeType`, validate-in-code.
 *
 * Differences from vision: no image handling, no photo cap, no
 * layout vocabulary — and a 15 s timeout, not 30 s.
 * The key NEVER reaches the browser: this provider runs server-side
 * only (the write route).
 */


const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export const AI_NO_KEY_MESSAGE =
  "Writing help needs a Google AI Studio key (GEMINI_API_KEY). Create one free at https://aistudio.google.com/apikey and set it on the deployment. Until then, write it yourself.";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Draft generation is idempotent — a retry just regenerates an
 * unapproved draft. Retry RPM/TPM 429s max 3 attempts, exponential
 * backoff 1s → 2s → 4s. NEVER retry an RPD (daily) 429 — it cannot
 * succeed until midnight Pacific.
 */
export class GeminiTextProvider implements TextProvider {
  name = "gemini";
  model = GEMINI_MODEL;

  async generateText(
    prompt: string,
    opts?: { maxOutputTokens?: number },
  ): Promise<{ text: string; latencyMs: number }> {
    // Cost bound: every call carries maxOutputTokens, clamped to
    // [floor, ceiling] whatever the caller asked for. Callers size
    // it to their validated output shape; the default bounds a
    // caller that forgets. A truncated reply lands in the callers'
    // existing honest fallbacks (deterministic answer/card stands).
    const requested = opts?.maxOutputTokens;
    const maxOutputTokens = Math.min(
      AI_TEXT_MAX_OUTPUT_TOKENS_CEILING,
      Math.max(
        AI_TEXT_MIN_OUTPUT_TOKENS,
        Number.isFinite(requested)
          ? Math.floor(requested as number)
          : AI_TEXT_DEFAULT_MAX_OUTPUT_TOKENS,
      ),
    );
    const key = geminiApiKey();
    if (!key) {
      throw new AiError("NO_KEY", AI_NO_KEY_MESSAGE);
    }
    const started = Date.now();
    let lastErr: AiError | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      let res: Response;
      try {
        res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(key)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(AI_TEXT_TIMEOUT_MS),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              // temperature/top_p/top_k are deprecated and ignored by
              // Gemini 3.5+ — responseMimeType is what matters.
              responseMimeType: "application/json",
              maxOutputTokens,
            },
          }),
        });
      } catch (err) {
        if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
          throw new AiError("TIMEOUT", "Writing took too long — nothing was written. Try again, or write it yourself.");
        }
        throw new AiError(
          "PROVIDER_ERROR",
          "Writing help is unavailable right now — write it yourself.",
        );
      }
      if (res.status === 429) {
        const detail = await res.text().catch(() => "");
        const daily = /per\s*day|rpd|daily/i.test(detail);
        if (daily || attempt === 3) {
          throw new AiError(
            "PROVIDER_ERROR",
            "Writing help has reached the free limit for today — it will be back tomorrow. Your invitation is still yours to write.",
            { quota: daily },
          );
        }
        // Transient RPM/TPM burst: back off 1s → 2s → 4s, then give up.
        await sleep(1000 * 2 ** attempt);
        lastErr = new AiError("PROVIDER_ERROR", "The assistant is busy right now — try again in a few seconds.");
        continue;
      }
      if (!res.ok) {
        if (res.status === 404) {
          // Model retired/renamed: a config change, never a silent
          // empty draft. Surface it clearly (D-AI3).
          throw new AiError(
            "PROVIDER_ERROR",
            `The writing model (${GEMINI_MODEL}) is not available right now — write it yourself.`,
          );
        }
        // Never echo the provider body: an error detail can embed
        // prompt/guest data (privacy slice A). Status only.
        throw new AiError(
          "PROVIDER_ERROR",
          `Writing failed (${res.status}) — the provider refused the request. Write it yourself.`,
        );
      }
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        throw new AiError("BAD_RESPONSE", "Writing returned an unreadable answer — write it yourself.");
      }
      const text =
        (json as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
          .candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (!text.trim()) {
        throw new AiError("BAD_RESPONSE", "Writing returned an empty draft — write it yourself.");
      }
      recordGeminiUsage("ai.text", GEMINI_MODEL, json);
      return { text, latencyMs: Date.now() - started };
    }
    throw lastErr ?? new AiError("PROVIDER_ERROR", "Writing help is unavailable right now — write it yourself.");
  }
}

/** The default provider for the write route. */
export function defaultTextProvider(): TextProvider {
  return new GeminiTextProvider();
}

/** Guest Q&A provider: the test seam when set, else the same
 * Gemini provider (Stage 2 — no live quota burns in tests). */
export function guestQaProvider(): TextProvider {
  return guestQaTestProvider() ?? defaultTextProvider();
}

/** Organizer-query phrasing provider: test seam when set; in
 * production default ON (AI_ORG_QUERY_PHRASING unset/on; explicit
 * off disables — activation round 2026-12-17) with
 * a key present. Otherwise null and the query answers from the
 * deterministic template (numbers still cited). Same free-tier
 * model (D-AI3). */
export function orgQueryPhrasingProvider(): TextProvider | null {
  const test = orgQueryTestProvider();
  if (test) return test;
  if (!aiOrgQueryPhrasingEnabled()) return null;
  return geminiApiKey() ? defaultTextProvider() : null;
}
