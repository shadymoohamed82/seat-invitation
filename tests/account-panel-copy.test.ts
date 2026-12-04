/**
 * Account panel copy (Worker D, Wave 3): the sessions list promises a
 * last-seen time and the reset-code box copies a code, not a link.
 * Pins the dictionary keys behind both, in both languages, and that
 * the session timestamp renders through the shared localised
 * date-time formatter (so an Arabic host reads an Arabic date).
 */
import { describe, expect, it } from "vitest";
import { formatEventDateTime, getDict } from "@/lib/i18n";

describe("account panel copy", () => {
  it("has a last-seen label and a copy-code label in both languages", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.accountLastSeen).toBe("Last seen");
    expect(en.copyCode).toBe("Copy code");
    expect(ar.accountLastSeen).toBe("آخر استخدام");
    expect(ar.copyCode).toBe("انسخ الرمز");
  });

  it("renders a session last-seen timestamp in the host's language", () => {
    const at = new Date("2026-12-03T15:04:00.000Z");
    const en = formatEventDateTime(at, "en");
    expect(en).toContain("December");
    expect(en).toContain("2026");
    const ar = formatEventDateTime(at, "ar");
    expect(ar).toContain("ديسمبر");
    expect(ar).not.toMatch(/[A-Za-z]/);
  });
});
