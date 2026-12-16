/**
 * Gateway trap test pin (proposal §9.1, AI proposal Q-14; isolation
 * review finding F1).
 *
 * A plain model string (`model: 'gemini-3.5-flash-lite'`) routes
 * through the Vercel AI Gateway — a Vercel service with its own
 * billing — violating the cost rule (no paid services). The SDK
 * must be given a provider instance:
 * `createGoogle({ apiKey: geminiApiKey() })(GEMINI_MODEL)`. The
 * default `@ai-sdk/google` instance reads
 * `GOOGLE_GENERATIVE_AI_API_KEY`, NOT `GEMINI_API_KEY`, so the
 * build must construct the provider explicitly and never rely on
 * the default instance's env lookup.
 *
 * WHAT THIS FILE PROVES:
 * - T-GW.1: `createChatModel()` calls `createGoogle` exactly once
 *   with `{ apiKey: <the GEMINI_API_KEY value> }` — even when a
 *   decoy `GOOGLE_GENERATIVE_AI_API_KEY` is set — and returns the
 *   provider instance for `GEMINI_MODEL` (a Google provider
 *   instance, not a string).
 * - T-GW.2: with no `GEMINI_API_KEY`, the factory throws NO_KEY
 *   instead of silently falling back to any default instance.
 * - T-GW.3 (static): no AI route / stream site passes a plain
 *   string as `model` — the only `model` the SDK ever sees is the
 *   `createChatModel()` variable. The one `model: GEMINI_MODEL`
 *   in the chat route is the telemetry label (a string naming the
 *   model in the `ai_requests` row), not an SDK argument, and is
 *   pinned to exactly one occurrence inside `telemetryBase`.
 *
 * WHAT IT DOES NOT PROVE: that the live deployment's key is set
 * (NO_KEY is a runtime state) or that Vercel never bills anything
 * else — only that this code cannot route model calls through
 * the Gateway by construction.
 */
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatModel } from "@/features/ai";
import { __setChatModelForTests } from "@/lib/ai-test-seam";
import { GEMINI_MODEL } from "@/lib/shared/vision-gemini";

const createGoogleSpy = vi.hoisted(() => vi.fn());
const providerFnSpy = vi.hoisted(() => vi.fn());

vi.mock("@ai-sdk/google", () => ({
  createGoogle: createGoogleSpy,
}));

const TEST_KEY = "test-gemini-key-9f3a";
const DECOY_KEY = "decoy-google-generative-ai-key";

const stripComments = (s: string): string =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("Gateway trap — explicit Google provider instance (Q-14)", () => {
  const OLD_GEMINI_KEY = process.env.GEMINI_API_KEY;
  const OLD_DEFAULT_KEY = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  beforeEach(() => {
    __setChatModelForTests(null);
    createGoogleSpy.mockReset();
    providerFnSpy.mockReset();
    // The mocked provider returns a marker shaped like the real
    // Google provider instance (provider + modelId).
    createGoogleSpy.mockImplementation(() => providerFnSpy);
    providerFnSpy.mockImplementation((modelId: string) => ({
      provider: "google.generative-ai",
      modelId,
    }));
    process.env.GEMINI_API_KEY = TEST_KEY;
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = DECOY_KEY;
  });

  afterEach(() => {
    __setChatModelForTests(null);
    if (OLD_GEMINI_KEY === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = OLD_GEMINI_KEY;
    if (OLD_DEFAULT_KEY === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = OLD_DEFAULT_KEY;
  });

  it("T-GW.1 model is a Google provider instance built from geminiApiKey(), never the default instance", () => {
    const model = createChatModel();
    // Built from GEMINI_API_KEY — the decoy default-instance key
    // must never be the one handed to the provider.
    expect(createGoogleSpy).toHaveBeenCalledTimes(1);
    expect(createGoogleSpy).toHaveBeenCalledWith({ apiKey: TEST_KEY });
    expect(createGoogleSpy.mock.calls[0]?.[0]).not.toEqual({ apiKey: DECOY_KEY });
    // The provider instance for this model id — an object, never a
    // plain string (a string would route through the Gateway).
    expect(providerFnSpy).toHaveBeenCalledTimes(1);
    expect(providerFnSpy).toHaveBeenCalledWith(GEMINI_MODEL);
    expect(typeof model).toBe("object");
    expect(model).toEqual({ provider: "google.generative-ai", modelId: GEMINI_MODEL });
  });

  it("T-GW.2 no key throws NO_KEY instead of falling back to a default instance", () => {
    delete process.env.GEMINI_API_KEY;
    expect(() => createChatModel()).toThrow(/NO_KEY/);
    expect(createGoogleSpy).not.toHaveBeenCalled();
  });

  it("T-GW.3 no AI route or stream site passes a plain string as model", () => {
    const chat = stripComments(fs.readFileSync("src/features/ai/chat.ts", "utf8"));
    const route = stripComments(fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8"));
    // Check6 slice A: the stream site moved to the route-adjacent
    // writing branch; the pin follows the code, same strength.
    const writing = stripComments(
      fs.readFileSync("src/app/api/ai/chat/writing-branch.ts", "utf8"),
    );
    const streamShell = stripComments(
      fs.readFileSync("src/app/api/ai/chat/chat-stream.ts", "utf8"),
    );
    const panelContext = stripComments(
      fs.readFileSync("src/app/api/ai/panel-context/route.ts", "utf8"),
    );

    // The stream site: streamText receives the `model` variable —
    // never a string literal, never the bare GEMINI_MODEL constant.
    expect(chat).not.toMatch(/model:\s*["']/);
    expect(chat).not.toContain("model: GEMINI_MODEL");
    expect(chat).toMatch(/streamText\(\{\s*model,/);
    // The factory is the only place that builds a provider, and it
    // always passes an explicit apiKey (never createGoogle() with
    // no args — that would be the default instance).
    expect(chat).toContain("createGoogle({ apiKey:");
    expect(chat).not.toMatch(/createGoogle\(\s*\)/);

    // The writing branch: the model handed to runChatStream is the
    // shorthand `model,` variable holding the createChatModel()
    // result — never a string. The single `model: GEMINI_MODEL` in
    // the route is the telemetry label handed to createChatStream
    // (telemetryBase in chat-stream.ts), pinned here so a second
    // occurrence (e.g. at a stream call) fails loudly.
    expect(route).not.toMatch(/model:\s*["']/);
    expect(writing).not.toMatch(/model:\s*["']/);
    expect(writing).toMatch(/runChatStream\(\s*\{[\s\S]*?model,/);
    const telemetryOccurrences = route.split("model: GEMINI_MODEL").length - 1;
    expect(telemetryOccurrences).toBe(1);
    const telemetryIdx = route.indexOf("model: GEMINI_MODEL");
    const before = route.slice(Math.max(0, telemetryIdx - 200), telemetryIdx);
    expect(before).toContain("createChatStream");
    expect(streamShell).toContain("telemetryBase");
    expect(streamShell).toContain("model: args.model");

    // The panel-context route has no model at all.
    expect(panelContext).not.toContain("streamText");
    expect(panelContext).not.toContain("createGoogle");
    expect(panelContext).not.toContain("createChatModel");

    // streamText is called from exactly one AI file.
    for (const f of [
      "src/app/api/ai/chat/route.ts",
      "src/app/api/ai/chat/writing-branch.ts",
      "src/app/api/ai/chat/chat-stream.ts",
      "src/app/api/ai/panel-context/route.ts",
      "src/features/ai/index.ts",
    ]) {
      expect(stripComments(fs.readFileSync(f, "utf8")), f).not.toContain("streamText(");
    }
  });
});
