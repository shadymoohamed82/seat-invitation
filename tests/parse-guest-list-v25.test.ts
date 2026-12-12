/**
 * Guest import (v2.5, B + A13) — every case Shady listed, plus the
 * Phone column: Arabic-Indic digits in the name, comma/semicolon
 * segments, "X seats", 0, duplicates, the cap, and phones.
 */
import { describe, expect, it } from "vitest";
import {
  parseGuestListText,
  parseGuestListExcel,
  PARTY_SIZE_CAP,
} from "@/lib/shared/parse-guest-list";

describe("guest import, v2.5 cases", () => {
  it("Arabic-Indic digit after the name is the party size, not the name", async () => {
    const rows = parseGuestListText("Ahmed ٣\nمحمد علي ٣");
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Ahmed", 3],
      ["محمد علي", 3],
    ]);
  });

  it("comma/semicolon segments: count in the middle, group after it", async () => {
    const rows = parseGuestListText("Mona Ali, 3, Work\nNour; 2");
    expect(rows.map((r) => [r.name, r.partySize, r.group])).toEqual([
      ["Mona Ali", 3, "Work"],
      ["Nour", 2, null],
    ]);
  });

  it("'Hana 2 seats' is 2 seats", async () => {
    const rows = parseGuestListText("Hana 2 seats\nOmar 3 guests");
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Hana", 2],
      ["Omar", 3],
    ]);
  });

  it("'Layla,0' is 1 seat WITH a reason, not a silent 1", async () => {
    const rows = parseGuestListText("Layla,0");
    expect(rows[0].partySize).toBe(1);
    expect(rows[0].warning).toMatch(/Party size 0/);
  });

  it("a repeated name warns instead of silently doubling the guest", async () => {
    const rows = parseGuestListText("Ahmed Hassan\nSara Ali\nAhmed Hassan");
    expect(rows[0].warning).toBeNull();
    expect(rows[2].warning).toMatch(/appears more than once/);
  });

  it("a party over the cap is capped WITH a message", async () => {
    const rows = parseGuestListText("Huge Family (99)");
    expect(rows[0].partySize).toBe(PARTY_SIZE_CAP);
    expect(rows[0].warning).toMatch(/capped at 20/);
  });

  it("working examples still work: 'Family of Laila (4)' and 'Youssef x3'", async () => {
    const rows = parseGuestListText("Family of Laila (4)\nYoussef x3");
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Family of Laila", 4],
      ["Youssef", 3],
    ]);
  });

  it("a phone in the line is captured, not dropped or kept in the name", async () => {
    const rows = parseGuestListText("Sara +20 100 234 5678\n01012345678 Ahmed");
    expect(rows[0].name).toBe("Sara");
    expect(rows[0].phone).toBe("+201002345678");
    expect(rows[1].name).toBe("Ahmed");
    expect(rows[1].phone).toBe("01012345678");
  });
});

describe("Excel import, Phone column (A13)", () => {
  it("reads name, seats, group and phone from separate columns", async () => {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Name", "Seats", "Group", "Phone"],
      ["Mona Ali", 3, "Work", "+20 111 222 3333"],
      ["Ahmed Hassan", "", "", "01012345678"],
      ["Sara", 2, "Family", ""],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "Guests");
    const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });
    const rows = await parseGuestListExcel(buffer as ArrayBuffer);
    expect(rows.map((r) => [r.name, r.partySize, r.group, r.phone])).toEqual([
      ["Mona Ali", 3, "Work", "+201112223333"],
      ["Ahmed Hassan", 1, null, "01012345678"],
      ["Sara", 2, "Family", null],
    ]);
  });
});
