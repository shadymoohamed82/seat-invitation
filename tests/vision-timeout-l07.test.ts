/**
 * L-07 — vision timeout (market-readiness fixes): the "read photo"
 * step is bounded at 30 s on every layer, with a clean fallback to
 * the manual shape pick. Proved here with fake timers / stubbed
 * fetch — no real Gemini call, no real key:
 * - withVisionTimeout resolves fast work and rejects a hung
 *   provider with VisionError TIMEOUT;
 * - the Gemini provider aborts its fetch (an AbortSignal is passed)
 *   and maps a timed-out fetch to VisionError TIMEOUT, not the
 *   generic provider error;
 * - a hung suggestLayoutFromPhoto still loses the race, so the
 *   route-level bound holds even for a provider that ignores its
 *   signal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { suggestLayoutFromPhoto, withVisionTimeout } from "@/features/seating";
import { VISION_TIMEOUT_MS, VisionError, type VisionProvider } from "@/lib/shared/vision-provider";
import { GeminiVisionProvider } from "@/lib/shared/vision-gemini";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQ";

describe("withVisionTimeout", () => {
  it("resolves fast work untouched", async () => {
    await expect(withVisionTimeout(Promise.resolve(42), 50)).resolves.toBe(42);
  });

  it("rejects a hung provider with VisionError TIMEOUT", async () => {
    const hung = new Promise<never>(() => {});
    await expect(withVisionTimeout(hung, 50)).rejects.toMatchObject({
      name: "VisionError",
      code: "TIMEOUT",
    });
  });

  it("a slow-but-finite provider that beats the bound still resolves", async () => {
    const slow = new Promise<string>((resolve) => setTimeout(() => resolve("late"), 20));
    await expect(withVisionTimeout(slow, 200)).resolves.toBe("late");
  });

  it("the bound is 30 seconds", () => {
    expect(VISION_TIMEOUT_MS).toBe(30_000);
  });

  it("a hung suggestLayoutFromPhoto loses the race (route-level bound)", async () => {
    const hungProvider: VisionProvider = {
      name: "hung",
      model: "hung-1",
      readPhoto: () => new Promise<never>(() => {}),
    };
    await expect(
      withVisionTimeout(suggestLayoutFromPhoto(hungProvider, PHOTO), 50),
    ).rejects.toMatchObject({ code: "TIMEOUT" });
  });
});

describe("GeminiVisionProvider timeout", () => {
  const KEY = "test-key-l07";
  let prevKey: string | undefined;

  beforeEach(() => {
    prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = KEY;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  });

  it("passes an AbortSignal to the Gemini fetch", async () => {
    let seenSignal: unknown;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: { signal?: unknown }) => {
        seenSignal = init?.signal;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        tables: [{ kind: "round", seats: 10, position: "front-left", confidence: "clear" }],
                        features: [],
                        couldNotShow: [],
                        peopleVisible: false,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const provider = new GeminiVisionProvider();
    const layout = await provider.readPhoto(PHOTO);
    expect(layout.tables).toHaveLength(1);
    expect(seenSignal).toBeInstanceOf(AbortSignal);
  });

  it("maps a timed-out fetch to VisionError TIMEOUT", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );
    const provider = new GeminiVisionProvider();
    await expect(provider.readPhoto(PHOTO)).rejects.toMatchObject({
      name: "VisionError",
      code: "TIMEOUT",
    });
  });

  it("a plain network failure is still PROVIDER_ERROR, not TIMEOUT", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    const provider = new GeminiVisionProvider();
    await expect(provider.readPhoto(PHOTO)).rejects.toMatchObject({
      name: "VisionError",
      code: "PROVIDER_ERROR",
    });
  });
});
