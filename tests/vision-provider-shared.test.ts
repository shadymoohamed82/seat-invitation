/**
 * B1 pin (feature boundaries, row 3): the vision provider contract
 * lives in shared.
 *
 * `src/lib/shared/vision-gemini.ts` (the Gemini client, shared since
 * step 0e) value-imports the provider contract from `../vision` — the
 * moment `vision.ts` moves into `src/features/seating/` that edge
 * becomes a shared→feature import (R5). The contract therefore lives
 * in shared first: the provider shapes (VisionProvider, VisionLayout,
 * VisionTable, VisionConfidence), VisionError, VISION_TIMEOUT_MS and
 * VISION_PROMPT.
 *
 * This test pins the move: the contract is importable from shared, it
 * is the SAME class object the vision engine throws (so the route's
 * `instanceof VisionError` checks keep working), and a provider typed
 * against the shared contract drives the engine.
 */
import { describe, expect, it } from "vitest";
import {
  VISION_PROMPT,
  VISION_TIMEOUT_MS,
  VisionError,
  type VisionLayout,
  type VisionProvider,
} from "@/lib/shared/vision-provider";
import { suggestLayoutFromPhoto } from "@/features/seating";

const fakeLayout: VisionLayout = {
  tables: [
    { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
    { kind: "round", seats: 10, position: "front-right", confidence: "clear" },
    { kind: "round", seats: 8, position: "middle-left", confidence: "partial" },
    { kind: "long", seats: 12, position: "back-left", confidence: "guessed" },
  ],
  features: ["stage", "dance-floor"],
  couldNotShow: ["seat counts on the far tables"],
  peopleVisible: false,
  provider: "fake",
  model: "fake-1",
};

const fakeProvider: VisionProvider = {
  name: "fake",
  model: "fake-1",
  readPhoto: async () => fakeLayout,
};

describe("vision provider contract lives in shared (B1)", () => {
  it("VISION_TIMEOUT_MS is the 30 s bound every layer shares", () => {
    expect(VISION_TIMEOUT_MS).toBe(30_000);
  });

  it("VISION_PROMPT is the strict-JSON prompt every provider sends", () => {
    expect(VISION_PROMPT).toContain("Return ONLY a JSON object");
    expect(VISION_PROMPT).toContain('"tables"');
  });

  it("VisionError carries its code and name", () => {
    const err = new VisionError("NO_KEY", "no key");
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("VisionError");
    expect(err.code).toBe("NO_KEY");
    expect(err.message).toBe("no key");
  });

  it("a provider typed against the shared contract drives the engine", async () => {
    const suggestion = await suggestLayoutFromPhoto(
      fakeProvider,
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(4);
    expect(suggestion.provider).toBe("fake");
  });

  it("the engine throws the SAME VisionError class the shared module exports", async () => {
    await expect(
      suggestLayoutFromPhoto(fakeProvider, "not-a-data-url"),
    ).rejects.toThrowError(VisionError);
    try {
      await suggestLayoutFromPhoto(fakeProvider, "not-a-data-url");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(VisionError);
      expect((err as VisionError).code).toBe("BAD_PHOTO");
    }
  });
});
