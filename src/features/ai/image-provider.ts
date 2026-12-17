/**
 * AI image generation — Gemini image model (imagefix slice,
 * 2026-12-17). Root cause of "the model does not produce images":
 * no image-generation path existed at all. Every Gemini call in
 * the platform used the text/vision model (`GEMINI_MODEL`,
 * gemini-3.5-flash-lite) with `responseMimeType:
 * application/json`, and the parsers only read `parts[].text` —
 * a text model cannot return an image, and an image part would
 * have been silently dropped even if one arrived. Image
 * generation was also on the killed-ideas list
 * (docs/leftovers-audit.md), so nothing was ever wired.
 *
 * This module is the real path, built honestly:
 * - Dedicated image model `gemini-2.5-flash-image` (override:
 *   GEMINI_IMAGE_MODEL), `generationConfig.responseModalities:
 *   ["IMAGE"]`, optional `imageConfig.aspectRatio`.
 * - Parses `candidates[].content.parts[].inlineData` (and the
 *   snake_case `inline_data` spelling), validates MIME + base64
 *   size, and returns a data URL. A text-only answer is a typed
 *   NO_IMAGE error — never a fake/placeholder image.
 * - COST TRUTH: this model has NO free API tier (Google pricing
 *   lists ~$0.039 per 1024px image; free-tier projects get quota
 *   limit 0, which answers 429 RESOURCE_EXHAUSTED). Enabling it
 *   for real therefore needs billing linked on the Google
 *   project — Shady's decision, not assumed here (no paid
 *   services constant). Until then the honest fallback is the
 *   host's own photo or the occasion imagery, and the error
 *   copy says exactly that.
 * - The key travels in the `x-goog-api-key` header, never in the
 *   URL query (URLs get logged), and never reaches the browser.
 */
import { geminiApiKey } from "@/lib/shared/vision-gemini";

export const GEMINI_IMAGE_MODEL =
  process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-2.5-flash-image";

export const IMAGE_GEN_TIMEOUT_MS = 60_000;
export const IMAGE_PROMPT_MAX = 1000;
/** ~6 MB of base64 ≈ 4.5 MB image — far above a 1024px output. */
const IMAGE_BASE64_MAX = 6_000_000;
const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
export const IMAGE_ASPECTS = ["1:1", "3:4", "4:3", "9:16", "16:9"] as const;
export type ImageAspect = (typeof IMAGE_ASPECTS)[number];

export type ImageGenCode =
  | "NO_KEY"
  | "BAD_PROMPT"
  | "QUOTA"
  | "MODEL_UNAVAILABLE"
  | "SAFETY"
  | "NO_IMAGE"
  | "TIMEOUT"
  | "PROVIDER_ERROR";

export class ImageGenError extends Error {
  code: ImageGenCode;
  constructor(code: ImageGenCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface GeneratedImage {
  /** data:image/...;base64,... — ready for the existing photo fields. */
  dataUrl: string;
  mimeType: string;
  model: string;
  /** Any text the model returned beside the image (may be ""). */
  note: string;
}

export const IMAGE_NO_KEY_MESSAGE =
  "Image generation needs a Google AI Studio key (GEMINI_API_KEY) set on the deployment. Until then, upload your own photo or keep the occasion picture.";
export const IMAGE_QUOTA_MESSAGE =
  "Image generation is not available on the free Gemini tier — Google gives free projects no image quota, so this needs billing linked on the Google project (about $0.04 per image). Nothing was generated; upload your own photo or keep the occasion picture instead.";
const FALLBACK = "Nothing was generated — upload your own photo or keep the occasion picture.";

/** Build the generateContent body. Pure, so tests pin the shape. */
export function buildImageRequest(prompt: string, aspect?: ImageAspect) {
  return {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ["IMAGE"],
      ...(aspect ? { imageConfig: { aspectRatio: aspect } } : {}),
    },
  };
}

interface ImagePart {
  text?: unknown;
  inlineData?: { mimeType?: unknown; data?: unknown };
  inline_data?: { mime_type?: unknown; data?: unknown };
}

/**
 * Parse a generateContent answer into an image, or throw the
 * typed reason there is none. Pure — the exact shapes Google
 * returns (camelCase from the REST API, snake_case in some SDK
 * relays) are both accepted; everything else is refused.
 */
export function parseImageResponse(json: unknown, model: string): GeneratedImage {
  const root = (json ?? {}) as {
    promptFeedback?: { blockReason?: unknown };
    candidates?: Array<{
      finishReason?: unknown;
      content?: { parts?: ImagePart[] };
    }>;
  };
  if (typeof root.promptFeedback?.blockReason === "string") {
    throw new ImageGenError(
      "SAFETY",
      `That description was refused by the image model (${root.promptFeedback.blockReason}). Describe the scene differently. ${FALLBACK}`,
    );
  }
  const candidate = root.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const note = parts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join(" ")
    .trim()
    .slice(0, 300);
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data;
    if (!inline) continue;
    const mime =
      (part.inlineData?.mimeType as string) ??
      (part.inline_data?.mime_type as string);
    const data = inline.data;
    if (
      typeof mime === "string" &&
      IMAGE_MIMES.has(mime) &&
      typeof data === "string" &&
      data.length > 100 &&
      data.length <= IMAGE_BASE64_MAX &&
      /^[A-Za-z0-9+/=\s]+$/.test(data)
    ) {
      return { dataUrl: `data:${mime};base64,${data}`, mimeType: mime, model, note };
    }
    throw new ImageGenError(
      "PROVIDER_ERROR",
      `The image model returned an image we cannot use (${String(mime)}). ${FALLBACK}`,
    );
  }
  if (candidate?.finishReason === "SAFETY" || candidate?.finishReason === "IMAGE_SAFETY") {
    throw new ImageGenError(
      "SAFETY",
      `That description was refused by the image model. Describe the scene differently. ${FALLBACK}`,
    );
  }
  // The old failure mode, named: a text-only answer (e.g. a text
  // model, or modalities not requested) is not an image.
  throw new ImageGenError(
    "NO_IMAGE",
    `The model answered with words, not an image${note ? `: “${note}”` : ""}. ${FALLBACK}`,
  );
}

type FetchFn = typeof fetch;

/**
 * Generate one invitation artwork image from a host description.
 * Throws ImageGenError with a host-readable reason on every
 * failure; never returns a substitute image.
 */
export async function generateImage(
  promptRaw: string,
  aspect?: ImageAspect,
  fetchFn: FetchFn = fetch,
): Promise<GeneratedImage> {
  const prompt = promptRaw.trim().slice(0, IMAGE_PROMPT_MAX);
  if (prompt.length < 3) {
    throw new ImageGenError("BAD_PROMPT", "Describe the picture you want in a few words first.");
  }
  const key = geminiApiKey();
  if (!key) throw new ImageGenError("NO_KEY", IMAGE_NO_KEY_MESSAGE);
  let res: Response;
  try {
    res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(IMAGE_GEN_TIMEOUT_MS),
        body: JSON.stringify(buildImageRequest(prompt, aspect)),
      },
    );
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new ImageGenError("TIMEOUT", `Image generation took too long. ${FALLBACK}`);
    }
    throw new ImageGenError("PROVIDER_ERROR", `Image generation is unavailable right now. ${FALLBACK}`);
  }
  if (res.status === 429) {
    // Free-tier projects have image quota limit 0: this is not
    // "try again in a minute", it is "no allocation". Say so;
    // never retry-spend against a zero quota.
    await res.text().catch(() => "");
    throw new ImageGenError("QUOTA", IMAGE_QUOTA_MESSAGE);
  }
  if (res.status === 404) {
    await res.text().catch(() => "");
    throw new ImageGenError(
      "MODEL_UNAVAILABLE",
      `The image model (${GEMINI_IMAGE_MODEL}) is not available on this key. ${FALLBACK}`,
    );
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ImageGenError(
      "PROVIDER_ERROR",
      `Image generation failed (${res.status})${detail ? ` — ${detail.slice(0, 160)}` : ""}. ${FALLBACK}`,
    );
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ImageGenError("PROVIDER_ERROR", `Image generation returned an unreadable answer. ${FALLBACK}`);
  }
  return parseImageResponse(json, GEMINI_IMAGE_MODEL);
}
