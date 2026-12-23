/**
 * C8 slice: the AI create prompt joins EVERY saved template name
 * (listTemplates has no LIMIT; each name may be 120 chars), so
 * prompt input grew unbounded with the organizer's library.
 * The prompt builder caps deterministically: first 20 names
 * (callers pass newest-first), each at most 120 chars. Server-side
 * template resolution still searches the full library, so a name
 * beyond the cap still resolves when the host types it.
 */
import { describe, expect, it } from "vitest";
import { buildCreatePrompt } from "@/lib/ai-create-merge";

const ctx = (templateNames: string[]) => ({
  venues: [],
  defaultVenueId: null,
  templateNames,
  organizerName: null,
  now: new Date("2026-12-23T10:00:00Z"),
});
const prompt = (names: string[]) =>
  buildCreatePrompt("Wedding in June", {}, ctx(names), "en");
const templateLine = (names: string[]) =>
  prompt(names).split("\n").find((l) => l.includes("saved templates")) ?? "";

describe("AI create prompt: template-names input cap", () => {
  it("normal library (<=20 names) is unchanged", () => {
    const names = ["Alpha", "Beta", "Gamma"];
    expect(templateLine(names))
      .toBe("The host's own saved templates: Alpha, Beta, Gamma.");
  });

  it("caps count at 20, keeping the first (newest) names", () => {
    const names = Array.from({ length: 100 }, (_, i) => `Template-${i}`);
    const line = templateLine(names);
    expect(line).toContain("Template-0");
    expect(line).toContain("Template-19");
    expect(line).not.toContain("Template-20");
    expect(line).not.toContain("Template-99");
  });

  it("bounds the line even with max-length names", () => {
    const names = Array.from({ length: 100 }, () => "x".repeat(500));
    // 20 names x 120 chars + separators + fixed prefix/period.
    expect(templateLine(names).length).toBeLessThanOrEqual(20 * 122 + 40);
  });

  it("no templates, no line (no ghost step)", () => {
    expect(prompt([])).not.toContain("saved templates");
  });
});
