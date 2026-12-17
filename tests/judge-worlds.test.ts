/**
 * Judge-worlds slice (2026-12-17): Excel/halls/twin/per-world audit.
 * Checks written before the fixes: header-mapped import (EN/AR, any
 * column order), +1 parties, BOM+Hall export, twin RTL wipe,
 * labelled separate-hall counts.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGuestListExcel, parseGuestListText } from "@/lib/shared/parse-guest-list";

async function xlsx(aoa: unknown[][]): Promise<ArrayBuffer> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Guests");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("Excel import: columns are read by header, not position", () => {
  it("Arabic headers in phone-first order (wedding list from the family)", async () => {
    const rows = await parseGuestListExcel(await xlsx([
      ["رقم الهاتف", "الاسم", "عدد الأفراد", "المجموعة"],
      ["01012345678", "سارة علي", 2, "العائلة"],
      ["01112345678", "محمد حسن", "", "الأصدقاء"],
    ]));
    expect(rows.map((r) => [r.name, r.partySize, r.group, r.phone])).toEqual([
      ["سارة علي", 2, "العائلة", "01012345678"],
      ["محمد حسن", 1, "الأصدقاء", "01112345678"],
    ]);
  });

  it("company/conference sheet: first+last, company as group, email never becomes the group", async () => {
    const rows = await parseGuestListExcel(await xlsx([
      ["First name", "Last name", "Email", "Company", "Seats"],
      ["Mona", "Ali", "mona@acme.example", "Acme", 1],
      ["Omar", "Hassan", "omar@acme.example", "Acme", 2],
    ]));
    expect(rows.map((r) => [r.name, r.partySize, r.group])).toEqual([
      ["Mona Ali", 1, "Acme"],
      ["Omar Hassan", 2, "Acme"],
    ]);
  });

  it("a title row above the header does not become a guest", async () => {
    const rows = await parseGuestListExcel(await xlsx([
      ["Annual dinner — guest list"],
      ["Name", "Phone"],
      ["Sara Ali", "01012345678"],
    ]));
    expect(rows.map((r) => r.name)).toEqual(["Sara Ali"]);
    expect(rows[0].phone).toBe("01012345678");
  });

  it("meal/hall/note columns do not pollute the group; a nameless row warns instead of vanishing", async () => {
    const rows = await parseGuestListExcel(await xlsx([
      ["Name", "Meal", "Hall", "Note", "Phone"],
      ["Sara Ali", "Chicken", "Women", "Near stage", "01012345678"],
      ["", "Beef", "Men", "", "01112345678"],
    ]));
    expect(rows[0].group).toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows[1].name).toBe("");
    expect(rows[1].warning).toMatch(/name/i);
    expect(rows[1].phone).toBe("01112345678");
  });

  it("same phone twice warns even when the names differ", async () => {
    const rows = await parseGuestListExcel(await xlsx([
      ["Name", "Phone"],
      ["Sara Ali", "01012345678"],
      ["S. Ali", "0101 234 5678"],
    ]));
    expect(rows[0].warning).toBeNull();
    expect(rows[1].warning).toMatch(/phone/i);
  });

  it("headerless sheets keep the old positional reading", async () => {
    const rows = await parseGuestListExcel(await xlsx([
      ["Mona Ali", 3, "Work", "+20 111 222 3333"],
    ]));
    expect(rows.map((r) => [r.name, r.partySize, r.group, r.phone])).toEqual([
      ["Mona Ali", 3, "Work", "+201112223333"],
    ]);
  });
});

describe("paste list: +1 means one more person", () => {
  it("reads trailing +N as party of N+1, not as a group", () => {
    const rows = parseGuestListText("Sara Ali +1\nOmar +2 | Family");
    expect(rows.map((r) => [r.name, r.partySize, r.group])).toEqual([
      ["Sara Ali", 2, null],
      ["Omar", 3, "Family"],
    ]);
  });
});

describe("export/twin/halls source pins", () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
  it("guest CSV carries a BOM (Arabic opens in Excel) and a Hall column for separated events", () => {
    const src = read("src/features/guests/guest-csv.ts");
    expect(src).toContain("\\uFEFF");
    expect(src).toContain('"Hall"');
    expect(src).toContain("section_id");
  });
  it("photo-twin wipe clips from the inline start in RTL too", () => {
    const src = read("src/components/hall-twin/PhotoTwinCompare.tsx");
    expect(src).toContain('lang === "ar"');
    expect(src).toMatch(/inset\(0 0 0/);
  });
  it("separate-hall counts are labelled and name the unassigned", () => {
    const src = read("src/components/settings/SeparateHallsSection.tsx");
    expect(src).toContain("dict.arrived");
    expect(src).toContain("counts.unassigned");
  });
});
