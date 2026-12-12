/**
 * Vision count clamp (full-team round, Phase 2, feature #1) — never
 * suggest more than MAX_LONG_TABLES (8) long tables from a photo.
 *
 * TWIN CRITERION (top acceptance bar): the hall the photo import
 * draws must be the hall in the photo. Shady's own photo has 8 long
 * tables; vision said 10. Before this clamp the 10-table suggestion
 * passed the gate and the host could book guests onto tables that do
 * not exist. After it, the review screen's "What we understood"
 * shows 8 long tables / 64 seats — the photo's true counts — plus
 * one warning naming the 2 dropped tables.
 *
 * A fake provider stands in for Gemini — no key is connected here
 * and no live call is burned; the clamp applies downstream of the
 * model output, so the fake-provider path is the deterministic
 * proof (same pattern as tests/vision.test.ts + vision-v28.test.ts).
 */
import { describe, expect, it } from "vitest";
import {
  clampVisionLongTables,
  describeDroppedTable,
  suggestLayoutFromPhoto,
  visionCountClampWarning,
  visionToSpec,
} from "@/features/seating";
import type { VisionLayout, VisionProvider } from "@/lib/shared/vision-provider";
import { validateCustomLayout } from "@/features/seating";
import { getDict, translateKnownMessage } from "@/lib/i18n";

// Shady's photo, as Gemini read it in v2.28: eight long tables in
// two columns × four rows, ~8 chairs each — PLUS the two phantom
// tables the recorded model output added (10 longs for an 8-table
// hall). The two extras are the lowest-confidence reads, the ones a
// real miscount produces (partly hidden / guessed).
const PHOTO_EIGHT: VisionLayout["tables"] = [
  { kind: "long", seats: 8, position: "front-left", confidence: "clear" },
  { kind: "long", seats: 8, position: "front-right", confidence: "clear" },
  { kind: "long", seats: 8, position: "middle-left", confidence: "clear" },
  { kind: "long", seats: 8, position: "middle-right", confidence: "clear" },
  { kind: "long", seats: 8, position: "back-left", confidence: "clear" },
  { kind: "long", seats: 8, position: "back-right", confidence: "clear" },
  { kind: "long", seats: 8, position: "middle-left", confidence: "partial", note: "partly behind a chair" },
  { kind: "long", seats: 8, position: "middle-right", confidence: "partial" },
];
const PHOTO_TEN: VisionLayout = {
  tables: [
    ...PHOTO_EIGHT,
    { kind: "long", seats: 8, position: "back-left", confidence: "guessed" },
    { kind: "long", seats: 8, position: "back-right", confidence: "guessed" },
  ],
  features: ["stage", "screen"],
  couldNotShow: ["seat counts on the far tables"],
  peopleVisible: false,
  provider: "fake",
  model: "fake-1",
};

function providerFor(layout: VisionLayout): VisionProvider {
  return { name: "fake", model: "fake-1", readPhoto: async () => layout };
}

/**
 * The review screen's exact warning filter (StepReview.tsx): a
 * warning renders only if it does NOT start with "The photo could
 * not show:" and does NOT start with any kept table's label. The
 * clamp warning must survive both — it starts with "Your photo…",
 * so it renders with no review-screen edit.
 */
function rendersOnReview(warning: string, labels: string[]): boolean {
  if (warning.startsWith("The photo could not show:")) return false;
  if (labels.some((label) => warning.startsWith(label))) return false;
  return true;
}

describe("vision count clamp — Shady's photo (10 longs for an 8-table hall)", () => {
  it("the spec shows exactly 8 long tables, 64 seats, and one warning naming the 2 dropped tables", async () => {
    const suggestion = await suggestLayoutFromPhoto(
      providerFor(PHOTO_TEN),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(8);
    expect(suggestion.tables.every((t) => t.kind === "long")).toBe(true);
    expect(suggestion.tables.reduce((n, t) => n + t.seats, 0)).toBe(64);
    // The review screen's "What we understood" counts come from
    // this spec — they must be the photo's true counts.
    expect(suggestion.spec.longTables).toBe(8);
    expect(suggestion.spec.seatsPerLong).toBe(8);
    expect(suggestion.spec.roundTables).toBe(0);
    // Two columns with a centre aisle, four rows front to back —
    // the twin of the photo hall, not a squeezed pile.
    expect([...new Set(suggestion.tables.map((t) => t.x))].sort()).toEqual([24, 76]);
    // Exactly one count warning, naming both dropped tables.
    const clampWarnings = suggestion.warnings.filter((w) =>
      w.startsWith("Your photo showed 10 long tables"),
    );
    expect(clampWarnings).toHaveLength(1);
    expect(clampWarnings[0]).toContain("the hall holds at most 8");
    expect(clampWarnings[0]).toContain("we kept the 8 clearest");
    expect(clampWarnings[0]).toContain("long table at back-left (guessed)");
    expect(clampWarnings[0]).toContain("long table at back-right (guessed)");
    expect(clampWarnings[0]).toContain("add the rest in the editor");
    // The warning renders on the review screen via the EXISTING
    // path — no review-screen edit.
    expect(
      rendersOnReview(
        clampWarnings[0],
        suggestion.sources.map((s) => s.label),
      ),
    ).toBe(true);
  });

  it("a photo with 9 long tables drops exactly one — the guessed one — and the warning says so", async () => {
    const nine: VisionLayout = {
      ...PHOTO_TEN,
      tables: [...PHOTO_EIGHT, { kind: "long", seats: 8, position: "back-right", confidence: "guessed" }],
    };
    const suggestion = await suggestLayoutFromPhoto(
      providerFor(nine),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(8);
    expect(suggestion.tables.reduce((n, t) => n + t.seats, 0)).toBe(64);
    expect(suggestion.spec.longTables).toBe(8);
    const warning = suggestion.warnings.find((w) => w.startsWith("Your photo showed 9 long tables"));
    expect(warning).toBeDefined();
    expect(warning!).toContain("we kept the 8 clearest");
    expect(warning!).toContain("Left out: long table at back-right (guessed)");
    // The dropped table is the guessed one — the 8 clear/partial
    // reads all survive. A host reading the warning knows exactly
    // which table went missing and where it was.
    expect(suggestion.sources.map((s) => s.confidence)).not.toContain("guessed");
  });

  it("keeps the 8 clearest — the clear tables stay, the guessed ones go", async () => {
    const { kept, dropped } = clampVisionLongTables(PHOTO_TEN.tables);
    expect(kept).toHaveLength(10 - 2);
    expect(dropped).toHaveLength(2);
    expect(dropped.every((t) => t.confidence === "guessed")).toBe(true);
    expect(kept.filter((t) => t.confidence === "clear")).toHaveLength(6);
    expect(kept.filter((t) => t.confidence === "partial")).toHaveLength(2);
    // Kept tables stay in the model's order — the clamp never
    // reorders the map.
    expect(kept).toEqual(PHOTO_EIGHT);
  });

  it("at the ceiling (8 longs) nothing is clamped and there is no count warning", async () => {
    const suggestion = await suggestLayoutFromPhoto(
      providerFor({ ...PHOTO_TEN, tables: PHOTO_EIGHT }),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(8);
    expect(suggestion.warnings.some((w) => w.startsWith("Your photo showed"))).toBe(false);
  });

  it("a VIP table outranks a non-VIP table at the same confidence", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({
      kind: "long" as const,
      seats: 8,
      position: (["front-left", "front-centre", "front-right", "middle-left", "middle-centre", "middle-right", "back-left", "back-centre", "back-right"] as const)[i],
      confidence: "partial" as const,
      ...(i === 8 ? { vip: true } : {}),
    }));
    const { kept, dropped } = clampVisionLongTables(nine);
    expect(kept).toHaveLength(8);
    expect(dropped).toHaveLength(1);
    expect(kept.some((t) => t.vip)).toBe(true);
    expect(dropped[0].vip).toBeUndefined();
  });

  it("the seat-count clamp still composes — a 4-chair long is raised to 8 AND the count is clamped", async () => {
    const mixed: VisionLayout = {
      ...PHOTO_TEN,
      tables: PHOTO_TEN.tables.map((t, i) =>
        i === 0 ? { ...t, seats: 4 } : t,
      ),
    };
    const suggestion = await suggestLayoutFromPhoto(
      providerFor(mixed),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(8);
    expect(suggestion.tables.reduce((n, t) => n + t.seats, 0)).toBe(64);
    expect(suggestion.warnings.some((w) => w.startsWith("Your photo showed 10"))).toBe(true);
    expect(suggestion.warnings.some((w) => w.includes("showed 4 chairs"))).toBe(true);
  });
  it("clamping an empty photo is a no-op, not a crash", async () => {
    const { kept, dropped } = clampVisionLongTables([]);
    expect(kept).toEqual([]);
    expect(dropped).toEqual([]);
    // visionToSpec on zero tables yields zero tables and no count
    // warning (the empty-photo refusal itself lives in
    // suggestLayoutFromPhoto, before visionToSpec ever runs — see
    // tests/vision.test.ts "no tables in the photo").
    const { tables, adjustments } = visionToSpec({
      tables: [],
      features: [],
      couldNotShow: [],
      peopleVisible: false,
      provider: "fake",
      model: "fake-1",
    });
    expect(tables).toEqual([]);
    expect(adjustments).toEqual([]);
  });

  it("mixed shapes: only longs are clamped — rounds and squares pass through untouched", async () => {
    const mixed: VisionLayout = {
      ...PHOTO_TEN,
      tables: [
        ...PHOTO_TEN.tables,
        { kind: "round", seats: 10, position: "front-centre", confidence: "clear" },
        { kind: "square", seats: 8, position: "middle-centre", confidence: "clear" },
      ],
    };
    const { tables, adjustments } = visionToSpec(mixed);
    expect(tables.filter((t) => t.kind === "long")).toHaveLength(8);
    expect(tables.filter((t) => t.kind === "round")).toHaveLength(1);
    expect(tables.filter((t) => t.kind === "square")).toHaveLength(1);
    expect(tables.find((t) => t.kind === "round")?.seats).toBe(10);
    expect(tables.find((t) => t.kind === "square")?.seats).toBe(8);
    expect(adjustments.some((a) => a.startsWith("Your photo showed 10 long tables"))).toBe(true);
  });
});

describe("vision count clamp — a genuinely larger room (12 longs)", () => {
  const POSITIONS = [
    "front-left", "front-centre", "front-right",
    "middle-left", "middle-centre", "middle-right",
    "back-left", "back-centre", "back-right",
  ] as const;
  const twelve: VisionLayout = {
    tables: Array.from({ length: 12 }, (_, i) => ({
      kind: "long" as const,
      seats: 8,
      position: POSITIONS[i % POSITIONS.length],
      confidence: (i < 8 ? "clear" : i < 10 ? "partial" : "guessed") as
        | "clear" | "partial" | "guessed",
    })),
    features: ["stage"],
    couldNotShow: [],
    peopleVisible: false,
    provider: "fake",
    model: "fake-1",
  };

  it("8 kept, 64 seats, warning names all 4 dropped tables and points at the editor", async () => {
    const suggestion = await suggestLayoutFromPhoto(
      providerFor(twelve),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(suggestion.tables).toHaveLength(8);
    expect(suggestion.tables.reduce((n, t) => n + t.seats, 0)).toBe(64);
    expect(suggestion.spec.longTables).toBe(8);
    const warning = suggestion.warnings.find((w) =>
      w.startsWith("Your photo showed 12 long tables"),
    );
    expect(warning).toBeDefined();
    expect(warning!).toContain("we kept the 8 clearest");
    expect(warning!).toContain("If your hall really has more than 8, add the rest in the editor");
    // All four dropped tables are named.
    const { dropped } = clampVisionLongTables(twelve.tables);
    expect(dropped).toHaveLength(4);
    for (const d of dropped) {
      expect(warning!).toContain(describeDroppedTable(d));
    }
  });

  it("the host can re-add the 9th long by hand in the editor — the editor's own add candidates fit the clamped hall", async () => {
    const suggestion = await suggestLayoutFromPhoto(
      providerFor(twelve),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    // The editor's addTable tries the far sides first (x 6.5 /
    // 93.5, y 61, 10 seats) and lands the first candidate the gate
    // accepts — exactly what a host tapping "+ Add a table" does.
    const fits = [6.5, 93.5].some(
      (x) =>
        validateCustomLayout([
          ...suggestion.tables,
          { label: "T-09", kind: "long", x, y: 61, vip: false, seats: 10 },
        ]).length === 0,
    );
    expect(fits).toBe(true);
  });
});

describe("vision count clamp — other kinds need no clamp (they fail closed at the gate)", () => {
  // PROBE EVIDENCE (2026-12-05, fake provider, same gate): round
  // 31/35, square 31/35 and oval 16/20 are all refused with "Table
  // T-16 sits outside the hall"; rows fail on overlap even at 10.
  // Only long tables slip through the gate above their ceiling
  // (10 and 12 longs both pass), so only longs are clamped. These
  // tests pin the fail-closed behaviour — if a future placer change
  // ever lets one of these through, the test fails and the clamp
  // question must be reopened for that kind.
  async function refused(kind: VisionLayout["tables"][number]["kind"], n: number, seats: number) {
    const positions = [
      "front-left", "front-centre", "front-right",
      "middle-left", "middle-centre", "middle-right",
      "back-left", "back-centre", "back-right",
    ] as const;
    const layout: VisionLayout = {
      tables: Array.from({ length: n }, (_, i) => ({
        kind,
        seats,
        position: positions[i % positions.length],
        confidence: "clear" as const,
      })),
      features: ["stage"],
      couldNotShow: [],
      peopleVisible: false,
      provider: "fake",
      model: "fake-1",
    };
    await expect(
      suggestLayoutFromPhoto(providerFor(layout), "data:image/jpeg;base64,/9j/4AAQ"),
    ).rejects.toThrowError(/does not fit/);
  }

  it("31 rounds are refused, not drawn", async () => {
    await refused("round", 31, 10);
  });
  it("31 squares are refused, not drawn", async () => {
    await refused("square", 31, 8);
  });
  it("20 ovals are refused, not drawn", async () => {
    await refused("oval", 20, 10);
  });
  it("10 rows are refused, not drawn", async () => {
    await refused("row", 10, 10);
  });
});

describe("vision count clamp — language (EN + AR dictionary keys)", () => {
  it("the English warning matches the EN dict key and the AR translation", () => {
    const dropped = PHOTO_TEN.tables.slice(8);
    const warning = visionCountClampWarning(10, 8, dropped);
    const en = getDict("en");
    const ar = getDict("ar");
    expect(warning).toBe(
      en.visionLongCountClamp
        .replace("{shown}", "10")
        .replaceAll("{max}", "8")
        .replace("{kept}", "8")
        .replace("{dropped}", dropped.map(describeDroppedTable).join(", ")),
    );
    const translated = translateKnownMessage(warning, ar);
    expect(translated).toContain("صورتك فيها 10 ترابيزات طويلة");
    expect(translated).toContain("فاحتفظنا بأوضح 8");
    expect(translated).toContain("ضيف الباقي من المحرر");
    // The dropped-table names stay in the model's vocabulary (position
    // + confidence), exactly like the vision notes — no invented Arabic.
    expect(translated).toContain("long table at back-left (guessed)");
    // English renders as-is.
    expect(translateKnownMessage(warning, en)).toBe(warning);
  });
});
