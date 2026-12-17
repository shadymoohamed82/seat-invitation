/**
 * Image generation (imagefix slice, 2026-12-17) — the model
 * "not producing images" was structural: no image path existed,
 * every Gemini call used the text model and text-only parsing.
 * These tests pin the real path: dedicated image model,
 * responseModalities ["IMAGE"], inlineData parsing, and typed
 * honest failures (quota/no-key/text-only/safety) that never
 * substitute a fake image.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildImageRequest,
  generateImage,
  ImageGenError,
  parseImageResponse,
} from "@/features/ai/image-provider";

const PNG_B64 = Buffer.from("fake-png-bytes-for-shape-only".repeat(8)).toString("base64");

function imageAnswer() {
  return {
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [
            { text: "Here is your arch." },
            { inlineData: { mimeType: "image/png", data: PNG_B64 } },
          ],
        },
      },
    ],
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("image request shape", () => {
  it("asks for IMAGE modality, with aspect when given", () => {
    expect(buildImageRequest("ivory arch", "4:3")).toEqual({
      contents: [{ parts: [{ text: "ivory arch" }] }],
      generationConfig: {
        responseModalities: ["IMAGE"],
        imageConfig: { aspectRatio: "4:3" },
      },
    });
    expect(buildImageRequest("ivory arch").generationConfig).toEqual({
      responseModalities: ["IMAGE"],
    });
  });
});

describe("parseImageResponse", () => {
  it("returns the inline image as a data URL (camelCase)", () => {
    const img = parseImageResponse(imageAnswer(), "gemini-2.5-flash-image");
    expect(img.dataUrl).toBe(`data:image/png;base64,${PNG_B64}`);
    expect(img.mimeType).toBe("image/png");
    expect(img.note).toContain("arch");
  });

  it("accepts the snake_case inline_data spelling", () => {
    const img = parseImageResponse(
      { candidates: [{ content: { parts: [{ inline_data: { mime_type: "image/jpeg", data: PNG_B64 } }] } }] },
      "m",
    );
    expect(img.mimeType).toBe("image/jpeg");
  });

  it("text-only answer is NO_IMAGE, never a substitute", () => {
    expect(() =>
      parseImageResponse(
        { candidates: [{ content: { parts: [{ text: "I cannot draw." }] } }] },
        "m",
      ),
    ).toThrowError(expect.objectContaining({ code: "NO_IMAGE" }));
  });

  it("blocked prompt and safety finish are SAFETY", () => {
    expect(() =>
      parseImageResponse({ promptFeedback: { blockReason: "SAFETY" } }, "m"),
    ).toThrowError(expect.objectContaining({ code: "SAFETY" }));
    expect(() =>
      parseImageResponse({ candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] }, "m"),
    ).toThrowError(expect.objectContaining({ code: "SAFETY" }));
  });

  it("refuses a non-image MIME instead of passing it through", () => {
    expect(() =>
      parseImageResponse(
        { candidates: [{ content: { parts: [{ inlineData: { mimeType: "text/html", data: PNG_B64 } }] } }] },
        "m",
      ),
    ).toThrowError(expect.objectContaining({ code: "PROVIDER_ERROR" }));
  });
});

describe("generateImage", () => {
  it("NO_KEY without GEMINI_API_KEY, and fetch is never called", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetchFn = vi.fn();
    await expect(generateImage("ivory arch", undefined, fetchFn as never)).rejects.toMatchObject({
      code: "NO_KEY",
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("calls the image model with the key in a header, not the URL", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify(imageAnswer()), { status: 200 }),
    );
    const img = await generateImage("ivory arch", "4:3", fetchFn as never);
    expect(img.mimeType).toBe("image/png");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("models/gemini-2.5-flash-image:generateContent");
    expect(url).not.toContain("test-key-not-real");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key-not-real");
    expect(JSON.parse(init.body as string).generationConfig.responseModalities).toEqual(["IMAGE"]);
  });

  it("429 (free-tier image quota is limit 0) is QUOTA with the honest fallback", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const fetchFn = vi.fn(async () =>
      new Response('{"error":{"status":"RESOURCE_EXHAUSTED","message":"limit: 0"}}', { status: 429 }),
    );
    const err = await generateImage("ivory arch", undefined, fetchFn as never).catch((e) => e);
    expect(err).toBeInstanceOf(ImageGenError);
    expect(err.code).toBe("QUOTA");
    expect(err.message).toMatch(/free Gemini tier/);
    expect(err.message).toMatch(/upload your own photo/i);
    // No retry against a zero quota.
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("404 is MODEL_UNAVAILABLE; empty prompt is BAD_PROMPT before any call", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    const fetchFn = vi.fn(async () => new Response("not found", { status: 404 }));
    await expect(generateImage("ivory arch", undefined, fetchFn as never)).rejects.toMatchObject({
      code: "MODEL_UNAVAILABLE",
    });
    await expect(generateImage("  ", undefined, fetchFn as never)).rejects.toMatchObject({
      code: "BAD_PROMPT",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
