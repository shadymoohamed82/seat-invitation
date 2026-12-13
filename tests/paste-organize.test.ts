/**
 * ATLAS W2-08 — paste-and-organize guest list.
 * Deterministic first; model only on uncertain rows; phones NEVER
 * reach the model (privacy proof below), duplicates flagged never
 * merged, meal hints only from the event's own options.
 */
import { describe, expect, it } from "vitest";
import {
  buildModelPayload,
  mergeAiSuggestions,
  organizePaste,
  redactForModel,
} from "@/lib/shared/paste-organize";

const MEALS = ["Chicken", "Vegetarian"];
const MEALS_AR = ["دجاج", "نباتي"];

describe("organizePaste (deterministic)", () => {
  it("extracts name, party, group and meal hint from a messy WhatsApp paste", () => {
    const rows = organizePaste(
      "1. Ahmed Hassan, 4, Work, Chicken\n- Mona Ali x2 | VIP\nSara +20 100 234 5678, Vegetarian",
      { mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [] },
    );
    expect(rows[0]).toMatchObject({ name: "Ahmed Hassan", partySize: 4, group: "Work", meal: "Chicken" });
    expect(rows[1]).toMatchObject({ name: "Mona Ali", partySize: 2, group: "VIP", meal: null });
    expect(rows[2].name).toContain("Sara");
    expect(rows[2].meal).toBe("Vegetarian");
    expect(rows[2].phone).toBeTruthy(); // kept locally, reattached on save
  });

  it("matches Arabic meal hints to the stored option name", () => {
    const rows = organizePaste("محمد علي، ٣، نباتي", {
      mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [],
    });
    expect(rows[0].meal).toBe("Vegetarian");
    expect(rows[0].partySize).toBe(3);
  });

  it("never invents a meal that is not an event option", () => {
    const rows = organizePaste("Omar, 2, Seafood", {
      mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [],
    });
    expect(rows[0].meal).toBeNull();
    expect(rows[0].group).toContain("Seafood");
  });

  it("flags duplicates in the paste and against existing guests, never merges", () => {
    const rows = organizePaste("Ahmed Hassan\nAhmed Hassan, 2\nMona Ali 01012345678", {
      mealOptions: MEALS, mealOptionsAr: MEALS_AR,
      existing: [{ name: "mona ali", phone: "+201012345678" }],
    });
    expect(rows).toHaveLength(3);
    expect(rows[1].flags).toContain("duplicate-in-list");
    expect(rows[2].flags).toContain("duplicate-existing");
  });

  it("marks uncertain rows (no name / warning) and leaves clean rows unflagged", () => {
    const rows = organizePaste("1234567\nClean Name, 2", {
      mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [],
    });
    expect(rows[0].flags).toContain("uncertain");
    expect(rows[1].flags).toEqual([]);
  });
});

describe("privacy: phones/codes never reach the model", () => {
  it("redactForModel strips EG/intl/Arabic-Indic phones, emails, entry codes", () => {
    const out = redactForModel(
      "Sara 01012345678 +20 100 234 5678 ٠١٠١٢٣٤٥٦٧٨ sara@example.com AB-12CD-34 call me",
    );
    expect(out).not.toMatch(/\d{7,}/);
    expect(out).not.toContain("example.com");
    expect(out).not.toContain("AB-12CD-34");
    expect(out).toContain("Sara");
  });

  it("model payload contains only uncertain rows and no phone digits", () => {
    const rows = organizePaste("Clean Name, 2, 01099998888\n??? 01012345678\nA", {
      mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [],
    });
    const payload = buildModelPayload(rows, MEALS);
    const wire = JSON.stringify(payload);
    expect(wire).not.toContain("01012345678");
    expect(wire).not.toContain("01099998888");
    expect(wire).not.toMatch(/\d{7,}/);
    expect(payload.lines.every((l) => rows[l.index].flags.includes("uncertain"))).toBe(true);
    expect(payload.lines.length).toBeGreaterThan(0);
  });
});

describe("mergeAiSuggestions", () => {
  it("applies only validated fields, keeps local phone, marks ai-assisted", () => {
    const rows = organizePaste("??? omar family 01012345678", {
      mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [],
    });
    const merged = mergeAiSuggestions(rows, [
      { index: 0, name: "Omar Family", partySize: 99, group: "Family", meal: "Seafood" },
    ], MEALS);
    expect(merged[0].name).toBe("Omar Family");
    expect(merged[0].partySize).toBeLessThanOrEqual(20);
    expect(merged[0].meal).toBeNull(); // not an event option → dropped
    expect(merged[0].phone).toBe(rows[0].phone); // local phone untouched
    expect(merged[0].flags).toContain("ai-assisted");
  });

  it("ignores out-of-range indexes and empty names", () => {
    const rows = organizePaste("Clean Name", { mealOptions: MEALS, mealOptionsAr: MEALS_AR, existing: [] });
    const merged = mergeAiSuggestions(rows, [
      { index: 9, name: "Ghost" }, { index: 0, name: "  " },
    ], MEALS);
    expect(merged[0].name).toBe("Clean Name");
  });
});
