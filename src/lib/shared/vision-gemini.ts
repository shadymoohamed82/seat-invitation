/**
 * Gemini vision provider (v2.6, P0-6) — one file per provider.
 *
 * Default provider: Gemini 3.5 Flash-Lite (Google AI Studio).
 * - Model: `gemini-3.5-flash-lite` (Google's official replacement for
 *   Gemini 2.5 Flash, which was retired 1 Dec 2026 — the API answers
 *   404 for it). Override with the GEMINI_MODEL env var, so the next
 *   retirement is a config change, not a code change.
 * - Key: GEMINI_API_KEY. Create it at https://aistudio.google.com/apikey
 *   (Google account → "Create API key"), then set it as an environment
 *   variable on the deployment (Vercel → Project → Settings →
 *   Environment Variables → GEMINI_API_KEY). The key NEVER reaches the
 *   browser: this provider runs server-side only (the vision route).
 * - Cost: $0.30 input / $2.50 output per 1M tokens; a hall photo is
 *   ~258 tokens regardless of size, so one photo costs well under
 *   $0.001. Google AI Studio also has a free tier — the key is the
 *   only thing standing between the feature and a live proof.
 * - The call asks for strict JSON (responseMimeType application/json)
 *   with the prompt from vision.ts, then parses + validates the shape
 *   in code — a model that returns prose instead of JSON is a provider
 *   error with a clear reason, never a crash.
 *
 * No key in this environment: the provider throws VisionError NO_KEY
 * with the exact instructions above, and the route answers 503 with
 * the same text. Do NOT fake a key and do NOT invent credentials.
 */
// Shared (step 0e): promoted from src/lib/vision-gemini.ts — the
// Gemini vision client is used by the AI feature (4 importers)
// as well as the vision route, so it lives in shared, not seating.
import { VISION_PROMPT, VISION_TIMEOUT_MS, VisionError, type VisionLayout, type VisionProvider } from "./vision-provider";
import { recordGeminiUsage } from "../ai-cost";

export const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

/**
 * Cost bound (2026-12-23): vision was the last direct Gemini call
 * with no output cap (text provider capped in the parallel23
 * slice). Sized from the validated shape: a table row with a
 * short note is ~154 JSON chars, so 150 tables + features +
 * couldNotShow estimates ~6,745 tokens; 8,192 covers it with
 * headroom and bounds one call's output at 8,192 tokens
 * (~$0.0205 at the $2.50/1M output rate above). A truncated
 * reply lands in the existing honest fallback below.
 */
export const VISION_MAX_OUTPUT_TOKENS = 8192 as const;
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export function geminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY;
  return key && key.trim() ? key.trim() : null;
}

export const GEMINI_NO_KEY_MESSAGE =
  "Photo reading needs a Google AI Studio key (GEMINI_API_KEY). Create one free at https://aistudio.google.com/apikey and set it on the deployment — one photo costs well under $0.001. Until then, describe the hall instead.";

export class GeminiVisionProvider implements VisionProvider {
  name = "gemini";
  model = GEMINI_MODEL;

  async readPhoto(photoDataUrl: string, description?: string): Promise<VisionLayout> {
    const key = geminiApiKey();
    if (!key) {
      throw new VisionError("NO_KEY", GEMINI_NO_KEY_MESSAGE);
    }
    const match = /^data:(image\/[a-z]+);base64,(.+)$/.exec(photoDataUrl);
    if (!match) {
      throw new VisionError("BAD_PHOTO", "That photo could not be read — choose a JPG, PNG or WebP image.");
    }
    const [, mimeType, base64] = match;
    const prompt = description?.trim()
      ? `${VISION_PROMPT}\nThe host also described the hall in words — their words win over any guess: "${description.trim().slice(0, 500)}"`
      : VISION_PROMPT;
    let res: Response;
    try {
      // L-07: the Gemini call aborts at 30 s — a hung provider must
      // never hang the host's "read photo" step. AbortSignal.timeout
      // rejects with a DOMException named "TimeoutError".
      res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            // NOTE: temperature/top_p/top_k are deprecated and ignored
            // by Gemini 3.5+ models — responseMimeType is what matters.
            responseMimeType: "application/json",
            maxOutputTokens: VISION_MAX_OUTPUT_TOKENS,
          },
        }),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new VisionError(
          "TIMEOUT",
          "Photo reading took too long — pick the hall shape yourself.",
        );
      }
      throw new VisionError(
        "PROVIDER_ERROR",
        `Photo reading is unavailable right now (${err instanceof Error ? err.message : "network error"}) — describe the hall instead.`,
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new VisionError(
        "PROVIDER_ERROR",
        `Photo reading failed (${res.status}) — ${detail.slice(0, 200) || "the provider refused the request"}. Describe the hall instead.`,
      );
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new VisionError("PROVIDER_ERROR", "Photo reading returned an unreadable answer — describe the hall instead.");
    }
    const text = (json as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
      .candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new VisionError("PROVIDER_ERROR", "Photo reading returned an unreadable answer — describe the hall instead.");
    }
    recordGeminiUsage("ai.vision", GEMINI_MODEL, json);
    return parseVisionLayout(parsed);
  }
}

/** Validate the model's JSON in code — a wrong shape is a provider error, never a crash. */
export function parseVisionLayout(parsed: unknown): VisionLayout {
  if (typeof parsed !== "object" || parsed === null) {
    throw new VisionError("PROVIDER_ERROR", "Photo reading returned an unreadable answer — describe the hall instead.");
  }
  const p = parsed as Record<string, unknown>;
  const tablesRaw = p.tables;
  if (!Array.isArray(tablesRaw)) {
    throw new VisionError("PROVIDER_ERROR", "Photo reading returned an unreadable answer — describe the hall instead.");
  }
  const positions = new Set([
    "front-left", "front-centre", "front-right",
    "middle-left", "middle-centre", "middle-right",
    "back-left", "back-centre", "back-right",
  ]);
  const tables: VisionLayout["tables"] = [];
  for (const t of tablesRaw) {
    if (typeof t !== "object" || t === null) continue;
    const row = t as Record<string, unknown>;
    // Assumption honesty: a field the model did not validly report
    // is an ASSUMPTION, never an upgrade. The old defaults turned
    // a missing/invalid confidence into "clear" — the one value
    // that suppresses the host's check-this warning. Any defaulted
    // field downgrades the table to "guessed" (which warns) and
    // the note says what was assumed.
    const assumed: string[] = [];
    const kindValid =
      row.kind === "round" || row.kind === "long" ||
      row.kind === "row" || row.kind === "square" || row.kind === "oval";
    const kind = kindValid ? (row.kind as VisionLayout["tables"][number]["kind"]) : "round";
    if (!kindValid) assumed.push("table shape assumed round");
    const seatsValid = typeof row.seats === "number" && Number.isFinite(row.seats) && row.seats > 0;
    const seats = seatsValid ? Math.floor(row.seats as number) : 10;
    if (!seatsValid) assumed.push("seat count assumed 10");
    const positionValid = typeof row.position === "string" && positions.has(row.position);
    const position = positionValid
      ? (row.position as VisionLayout["tables"][number]["position"])
      : "middle-centre";
    if (!positionValid) assumed.push("position assumed centre");
    const confidenceValid =
      row.confidence === "clear" || row.confidence === "partial" || row.confidence === "guessed";
    const confidence =
      assumed.length > 0 || !confidenceValid
        ? "guessed"
        : (row.confidence as VisionLayout["tables"][number]["confidence"]);
    const modelNote = typeof row.note === "string" ? row.note.slice(0, 200) : undefined;
    tables.push({
      kind,
      seats,
      position,
      confidence,
      vip: row.vip === true,
      note: assumed.length > 0
        ? [modelNote, `Photo reading incomplete: ${assumed.join(", ")}.`]
            .filter(Boolean).join(" ").slice(0, 200)
        : modelNote,
      // v2.28: long-table orientation (vertical = front-to-back,
      // horizontal = side-to-side). Anything else stays vertical.
      ...(kind === "long" && row.orientation === "horizontal"
        ? { orientation: "horizontal" as const }
        : {}),
    });
  }
  const features: VisionLayout["features"] = [];
  if (Array.isArray(p.features)) {
    for (const f of p.features) {
      if (f === "stage" || f === "screen" || f === "dance-floor" || f === "head-table") features.push(f);
    }
  }
  const couldNotShow: string[] = Array.isArray(p.couldNotShow)
    ? (p.couldNotShow as unknown[]).filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 200))
    : [];
  return {
    tables,
    features,
    couldNotShow,
    peopleVisible: p.peopleVisible === true,
    provider: "gemini",
    model: GEMINI_MODEL,
  };
}

/** The default provider for the vision route. */
export function defaultVisionProvider(): VisionProvider {
  return new GeminiVisionProvider();
}
