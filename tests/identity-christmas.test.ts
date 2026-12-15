import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { WEDDING_DESIGNS, isWeddingDesignId, resolveWeddingDesign } from "@/lib/shared/wedding-design";
import { relativeLuminance } from "@/lib/types";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

describe("Christmas Edition — Winter Arch", () => {
  it("is a real selectable design, evergreen/foil, arch ornament", () => {
    const d = resolveWeddingDesign("winter-arch");
    expect(isWeddingDesignId("winter-arch")).toBe(true);
    expect(d.ornament).toBe("winter");
    // CI250: Winter Arch is a candlelit evergreen NIGHT — deep
    // evergreen ground/card, ivory ink. The old ivory ground
    // rendered pale like Arch Ivory; pin the dark ground by
    // luminance, not just exact hex, so it cannot drift pale.
    expect(d.theme.bg).toBe("#0B2016");
    expect(d.theme.surface).toBe("#122E20");
    expect(d.theme.ink).toBe("#F7EFDC");
    expect(relativeLuminance(d.theme.bg)).toBeLessThan(0.05);
    expect(relativeLuminance(d.theme.surface)).toBeLessThan(0.08);
    expect(relativeLuminance(d.theme.ink)).toBeGreaterThan(0.7);
    expect(WEDDING_DESIGNS).toHaveLength(4);
  });
  it("campaign copy exists EN+AR, no price/lock/jargon for guests", () => {
    for (const dict of [en, ar]) {
      expect(dict.christmasTitle).toBeTruthy();
      expect(dict.christmasCta).toBeTruthy();
      expect(dict.designWinterArch).toBeTruthy();
    }
    expect(en.christmasBody.toLowerCase()).not.toMatch(/price|lock|qr/);
  });
  it("identity layer: reduced-motion stills snow, dark tokens exist", () => {
    const css = readFileSync("src/app/identity.css", "utf8");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("html.dark");
    expect(css).toContain("--evergreen");
  });
});
