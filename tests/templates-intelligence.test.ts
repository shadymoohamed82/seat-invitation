import { describe, expect, it } from "vitest";
import {
  filterTemplateSummaries,
  isDuplicateTemplateName,
} from "@/lib/shared/template-display";
import type { TemplateSummary } from "@/features/templates";

function row(partial: Partial<TemplateSummary>): TemplateSummary {
  return {
    id: "x",
    name: "Template",
    sourceEventId: null,
    sourceEventName: null,
    venueId: null,
    venueName: null,
    tables: 0,
    seats: 0,
    meals: [],
    linkMode: "general",
    pickMode: "instant",
    seatCap: null,
    doorMode: "name-list",
    rulesCarried: 0,
    rulesNotCarried: 0,
    ...partial,
  } as TemplateSummary;
}

const LIST = [
  row({ id: "a", name: "عشاء الشركة السنوي", venueName: "القاعة الكبيرة", sourceEventName: "حفل ٢٠٢٦" }),
  row({ id: "b", name: "فرح سارة", venueName: "قاعة الحديقة" }),
  row({ id: "c", name: "Annual Dinner — Meridian", venueName: "Grand Hall" }),
  row({ id: "d", name: "Dinner rehearsal", venueName: "Annual Hall" }),
];

describe("templates intelligence — customer-shoes search", () => {
  it("folds Arabic orthography like guest search (ة/ه, hamza, digits)", () => {
    expect(filterTemplateSummaries(LIST, "الشركه").map((t) => t.id)).toEqual(["a"]);
    expect(filterTemplateSummaries(LIST, "قاعه الحديقه").map((t) => t.id)).toEqual(["b"]);
    expect(filterTemplateSummaries(LIST, "2026").map((t) => t.id)).toEqual(["a"]);
  });

  it("multi-token query may span name + venue (the way a host remembers it)", () => {
    expect(filterTemplateSummaries(LIST, "annual grand").map((t) => t.id)).toEqual(["c"]);
    expect(filterTemplateSummaries(LIST, "فرح حديقة").map((t) => t.id)).toEqual(["b"]);
  });

  it("ranks name matches above venue-only matches, stable within a tier", () => {
    // "annual" is in c's name and only d's venue: c first even though
    // the library order already has c first; reverse to prove ranking.
    const reversed = [...LIST].reverse();
    expect(filterTemplateSummaries(reversed, "annual").map((t) => t.id)).toEqual(["c", "d"]);
  });

  it("empty query returns the library unchanged; no match is empty", () => {
    expect(filterTemplateSummaries(LIST, "  ")).toEqual(LIST);
    expect(filterTemplateSummaries(LIST, "zzz")).toEqual([]);
  });

  it("duplicate-name warning folds Arabic variants too", () => {
    expect(isDuplicateTemplateName(LIST, "فرح ساره")).toBe(true);
    expect(isDuplicateTemplateName(LIST, "فرح سارة", "b")).toBe(false);
    expect(isDuplicateTemplateName(LIST, "فرح ليلى")).toBe(false);
  });
});
