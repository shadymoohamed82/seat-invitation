/**
 * Input validation — every schema the routes rely on, tested directly.
 * A route that accepts bad input is a bug even if nothing crashes:
 * invalid input must be REJECTED with a clear error, never silently
 * accepted or half-saved. (OWASP: allow-list validation; NN/g: specific,
 * actionable messages.)
 */
import { describe, expect, it } from "vitest";
import {
  entryCodeSchema,
  eventDateSchema,
  idSchema,
  mealOptionSchema,
  nameSchema,
  noteSchema,
  tokenSchema,
} from "@/lib/sanitize";
import { newToken } from "@/lib/tokens";

describe("validation schemas", () => {
  it("guest names: required, bounded, markup stripped", async () => {
    expect(nameSchema.safeParse("").success).toBe(false);
    expect(nameSchema.safeParse("   ").success).toBe(false);
    expect(nameSchema.safeParse("A".repeat(121)).success).toBe(false);
    expect(nameSchema.safeParse("A".repeat(120)).success).toBe(true);
    expect(nameSchema.safeParse("Omar Hassan").success).toBe(true);
    expect(nameSchema.safeParse("سارة أحمد").success).toBe(true);
    expect(nameSchema.safeParse("Family of Omar (4)").success).toBe(true);
    const cleaned = nameSchema.safeParse("  Omar   Hassan  ");
    expect(cleaned.success).toBe(true);
    if (cleaned.success) expect(cleaned.data).toBe("Omar Hassan");
  });

  it("event dates: must parse as a real date", async () => {
    expect(eventDateSchema.safeParse("").success).toBe(false);
    expect(eventDateSchema.safeParse("not-a-date").success).toBe(false);
    expect(eventDateSchema.safeParse("2027-02-30T19:00").success).toBe(false);
    expect(eventDateSchema.safeParse("2027-03-12T19:00").success).toBe(true);
    expect(eventDateSchema.safeParse("2027-03-12T19:00:00Z").success).toBe(true);
  });

  it("invitation tokens: only the real format passes", async () => {
    expect(tokenSchema.safeParse(newToken()).success).toBe(true);
    expect(tokenSchema.safeParse("short").success).toBe(false);
    expect(tokenSchema.safeParse("' OR '1'='1").success).toBe(false);
    expect(tokenSchema.safeParse("a".repeat(65)).success).toBe(false);
    expect(tokenSchema.safeParse("token with spaces").success).toBe(false);
  });

  it("entry codes: only the printed format passes", async () => {
    expect(entryCodeSchema.safeParse("ML-7K2Q-48").success).toBe(true);
    // Lowercase is normalised to uppercase (a guest typing lowercase
    // must not be punished) — the parsed value is the canonical code.
    const lower = entryCodeSchema.safeParse("ml-7k2q-48");
    expect(lower.success).toBe(true);
    if (lower.success) expect(lower.data).toBe("ML-7K2Q-48");
    expect(entryCodeSchema.safeParse("ML-7K2Q-4").success).toBe(false);
    expect(entryCodeSchema.safeParse("'; DROP TABLE guests; --").success).toBe(false);
    // 0/1 are format-valid (they just never occur in a real printed code,
    // because generation avoids them) — the lookup then fails closed.
    expect(entryCodeSchema.safeParse("ML-0123-45").success).toBe(true);
  });

  it("meal options: required, bounded, markup stripped", async () => {
    expect(mealOptionSchema.safeParse("").success).toBe(false);
    expect(mealOptionSchema.safeParse("Meat").success).toBe(true);
    expect(mealOptionSchema.safeParse("Vegetarian").success).toBe(true);
    const cleaned = mealOptionSchema.safeParse("<b>Fish</b>");
    expect(cleaned.success).toBe(true);
    if (cleaned.success) expect(cleaned.data).toBe("Fish");
  });

  it("ids: no control characters, bounded", async () => {
    expect(idSchema.safeParse("").success).toBe(false);
    expect(idSchema.safeParse("a".repeat(129)).success).toBe(false);
    expect(idSchema.safeParse("guest\u0000x").success).toBe(false);
    expect(idSchema.safeParse("3f8a1b2c-4d5e-6f70-81a2-b3c4d5e6f708").success).toBe(true);
  });

  it("notes: at most 280 characters, never silently truncated into acceptance", async () => {
    expect(noteSchema.safeParse("No nuts, please").success).toBe(true);
    expect(noteSchema.safeParse("A".repeat(280)).success).toBe(true);
    expect(noteSchema.safeParse("A".repeat(281)).success).toBe(false);
  });
});
