/**
 * v2.6 (P0-6) — AI-vision "draw from photo".
 * No vision API key is connected in this environment, so the live
 * proof is a fake provider + the no-key error — the integration is
 * complete, the credential is the only missing piece, and nothing
 * here fakes a real vision call.
 */
import { describe, expect, it } from "vitest";
import { suggestLayoutFromPhoto, visionToSpec } from "@/features/seating";
import { VisionError, type VisionLayout, type VisionProvider } from "@/lib/shared/vision-provider";
import { GEMINI_NO_KEY_MESSAGE, GeminiVisionProvider, parseVisionLayout } from "@/lib/shared/vision-gemini";

const fakeLayout: VisionLayout = {
  tables: [
    { kind: "round", seats: 10, position: "front-left", confidence: "clear" },
    { kind: "round", seats: 10, position: "front-right", confidence: "clear" },
    { kind: "round", seats: 8, position: "middle-left", confidence: "partial", note: "partly behind a pillar" },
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

describe("visionToSpec + the checkLayout gate", () => {
  it("maps plain-word positions onto the plan, through the gate", async () => {
    const suggestion = await suggestLayoutFromPhoto(fakeProvider, "data:image/jpeg;base64,/9j/4AAQ");
    expect(suggestion.tables).toHaveLength(4);
    expect(suggestion.tables[0].label).toBe("T-01");
    expect(suggestion.tables[0].x).toBe(24);
    expect(suggestion.provider).toBe("fake");
    // Per-table confidence survives as source labels for the review screen.
    expect(suggestion.sources[2].confidence).toBe("partial");
    expect(suggestion.sources[3].confidence).toBe("guessed");
    expect(suggestion.sources.every((s) => s.source === "from your photo")).toBe(true);
    // Low-confidence tables are flagged, not smoothed over.
    expect(suggestion.warnings.some((w) => w.includes("partly hidden"))).toBe(true);
    expect(suggestion.warnings.some((w) => w.includes("guessed"))).toBe(true);
    expect(suggestion.warnings.some((w) => w.includes("could not show"))).toBe(true);
    expect(suggestion.couldNotShow).toContain("seat counts on the far tables");
  });

  it("a photo with people in it warns the host", async () => {
    const withPeople: VisionProvider = {
      ...fakeProvider,
      readPhoto: async () => ({ ...fakeLayout, peopleVisible: true }),
    };
    const suggestion = await suggestLayoutFromPhoto(withPeople, "data:image/jpeg;base64,/9j/4AAQ");
    expect(suggestion.warnings.some((w) => w.includes("people in it"))).toBe(true);
  });

  it("no tables in the photo is a clear refusal, not an empty map", async () => {
    const empty: VisionProvider = {
      ...fakeProvider,
      readPhoto: async () => ({ ...fakeLayout, tables: [] }),
    };
    await expect(
      suggestLayoutFromPhoto(empty, "data:image/jpeg;base64,/9j/4AAQ"),
    ).rejects.toThrowError(/did not show any tables/);
  });

  it("a layout the gate refuses is refused with a reason", async () => {
    // Nine tables all in one zone stack onto each other — the gate
    // must refuse, never ship a pile of dots.
    const crowded: VisionProvider = {
      ...fakeProvider,
      readPhoto: async () => ({
        ...fakeLayout,
        tables: Array.from({ length: 9 }, (_, i) => ({
          kind: "round" as const,
          seats: 10,
          position: "middle-centre" as const,
          confidence: "clear" as const,
        })),
      }),
    };
    await expect(
      suggestLayoutFromPhoto(crowded, "data:image/jpeg;base64,/9j/4AAQ"),
    ).rejects.toThrowError(/does not fit/);
  });

  it("a non-photo is refused before any provider call", async () => {
    await expect(suggestLayoutFromPhoto(fakeProvider, "not-a-photo")).rejects.toThrowError(
      /could not be read/,
    );
  });

  it("visionToSpec rounds an odd long table down, never to zero", async () => {
    const { tables } = visionToSpec({
      ...fakeLayout,
      tables: [{ kind: "long", seats: 7, position: "back-centre", confidence: "clear" }],
    });
    expect(tables[0].seats).toBe(8);
  });
});

describe("Gemini provider (no key connected)", () => {
  it("without GEMINI_API_KEY it throws NO_KEY with the exact instructions", async () => {
    delete process.env.GEMINI_API_KEY;
    const provider = new GeminiVisionProvider();
    await expect(provider.readPhoto("data:image/jpeg;base64,/9j/4AAQ")).rejects.toMatchObject({
      code: "NO_KEY",
    });
    try {
      await provider.readPhoto("data:image/jpeg;base64,/9j/4AAQ");
    } catch (err) {
      expect((err as VisionError).message).toBe(GEMINI_NO_KEY_MESSAGE);
      expect((err as VisionError).message).toContain("aistudio.google.com");
      expect((err as VisionError).message).toContain("GEMINI_API_KEY");
    }
  });

  it("parseVisionLayout validates the model's JSON in code", async () => {
    const parsed = parseVisionLayout({
      tables: [
        { kind: "round", seats: 10, position: "front-left", confidence: "clear", vip: true },
        { kind: "weird", seats: "ten", position: "nowhere", confidence: "sure" },
      ],
      features: ["stage", "disco"],
      couldNotShow: ["far tables"],
      peopleVisible: true,
    });
    expect(parsed.tables).toHaveLength(2);
    expect(parsed.tables[0].vip).toBe(true);
    // Unknown kinds/positions/confidences fall back to safe defaults, never crash.
    expect(parsed.tables[1].kind).toBe("round");
    expect(parsed.tables[1].seats).toBe(10);
    expect(parsed.tables[1].position).toBe("middle-centre");
    expect(parsed.features).toEqual(["stage"]);
    expect(parsed.provider).toBe("gemini");
    expect(() => parseVisionLayout(null)).toThrowError(/unreadable/);
    expect(() => parseVisionLayout({})).toThrowError(/unreadable/);
  });
});
