/**
 * normaliseDigits promoted to shared (row 3 (e), feature boundaries).
 *
 * The function is defined in the guests row (parse-guest-list.ts) but
 * used by seating too (parse-venue.ts) — it belongs in shared, with
 * exactly one definition. Pins: importable from shared, Arabic-Indic
 * digits convert, Latin digits and other text pass through untouched.
 */
import { describe, expect, it } from "vitest";
import { normaliseDigits } from "@/lib/shared/normalise-digits";

describe("normaliseDigits (shared)", () => {
  it("converts Arabic-Indic digits to Latin digits", () => {
    expect(normaliseDigits("٣")).toBe("3");
    expect(normaliseDigits("١٢ طاولة ٨ كراسي")).toBe("12 طاولة 8 كراسي");
    expect(normaliseDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
  });

  it("leaves Latin digits and other text untouched", () => {
    expect(normaliseDigits("12 tables of 8")).toBe("12 tables of 8");
    expect(normaliseDigits("")).toBe("");
    expect(normaliseDigits("no digits here")).toBe("no digits here");
  });
});
