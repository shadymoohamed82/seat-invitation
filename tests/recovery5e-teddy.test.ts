import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mascotSurface } from "@/lib/mascot-companion";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("recovery5e teddy context", () => {
  it("companion present on canonical localized public URLs", () => {
    for (const p of ["/ar", "/en", "/ar/templates", "/en/pricing", "/ar/help", "/en/solutions/weddings", "/pricing", "/automation"]) {
      expect(mascotSurface(p), p).toBe("companion");
    }
  });
  it("still hidden on formal guest/door and prefixed non-public", () => {
    for (const p of ["/ar/invite/x", "/en/door", "/ar/checkin", "/ar/events/new", "/en/docs", "/invite/x", "/door", "/operator"]) {
      expect(mascotSurface(p), p).toBe("hidden");
    }
  });
});

describe("recovery5e reminder composer honesty", () => {
  const composer = read("src/features/ai-assistant/composer.tsx");
  it("exact WhatsApp text (name substituted) is visible before opening", () => {
    expect(composer).toContain("data-reminder-exact-text");
    expect(composer).toContain("{waText}");
  });
  it("controls are labelled; loading and failure are honest, not blank/empty", () => {
    expect(composer).toContain("dict.aiReminderGuestLabel");
    expect(composer).toContain("dict.aiReminderTextLabel");
    expect(composer).toContain("dict.loading");
    expect(composer).toContain("dict.aiReminderLoadFailed");
  });
  it("paired EN/AR keys, language-pure", () => {
    for (const k of ["aiReminderGuestLabel", "aiReminderTextLabel", "aiReminderExactText", "aiReminderLoadFailed"] as const) {
      expect(en[k], k).toBeTruthy();
      expect(ar[k], k).toBeTruthy();
      expect(en[k]).not.toMatch(/[؀-ۿ]/);
      expect(ar[k]).toMatch(/[؀-ۿ]/);
    }
  });
});
