import { describe, expect, it } from "vitest";
import { parseGuestListText } from "@/lib/shared/parse-guest-list";

describe("parseGuestListText", () => {
  it("parses plain names, one per line", async () => {
    const rows = parseGuestListText("Omar Hassan\nSara Ali\n");
    expect(rows.map((r) => [r.name, r.partySize, r.group, r.warning])).toEqual([
      ["Omar Hassan", 1, null, null],
      ["Sara Ali", 1, null, null],
    ]);
  });

  it("reads party size from (4), x4, ', 4' and '4 people'", async () => {
    const rows = parseGuestListText(
      "Family of Omar (4)\nLaila x3\nAhmed, 2\nNoor 4 people",
    );
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Family of Omar", 4],
      ["Laila", 3],
      ["Ahmed", 2],
      ["Noor", 4],
    ]);
  });

  it("reads Arabic-Indic digits (inside parens) and strips phone numbers", async () => {
    const rows = parseGuestListText("Ahmed (٣)\nSara +20 100 234 5678\n");
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Ahmed", 3],
      ["Sara", 1],
    ]);
  });

  it("strips bullets and numbering, keeps groups after |", async () => {
    const rows = parseGuestListText(
      "1. Omar Hassan\n- Sara Ali | VIP\n• Laila (2) | Family",
    );
    expect(rows.map((r) => [r.name, r.partySize, r.group])).toEqual([
      ["Omar Hassan", 1, null],
      ["Sara Ali", 1, "VIP"],
      ["Laila", 2, "Family"],
    ]);
  });

  it("flags unparseable lines with a warning instead of dropping them silently", async () => {
    const rows = parseGuestListText("Omar\n12345\n   \nSara");
    expect(rows.map((r) => r.name)).toEqual(["Omar", "", "Sara"]);
    const flagged = rows.find((r) => r.source === "12345");
    expect(flagged?.warning).toMatch(/only a number/);
  });

  it("caps party size and ignores empty input", async () => {
    const rows = parseGuestListText("Huge Family (99)\n");
    expect(rows[0].partySize).toBe(20);
    expect(parseGuestListText("")).toEqual([]);
  });
});
