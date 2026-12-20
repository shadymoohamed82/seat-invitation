import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { MASTERPIECE_KEYS, galleryKeysForPersona } from "@/lib/shared/reimagine";

const read = (p: string) => readFileSync(p, "utf8");

function hue(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
};

describe("T1-T4 masterpiece templates (2026-12-20)", () => {
  it("public gallery promotes exactly the launch four", () => {
    expect([...MASTERPIECE_KEYS]).toEqual(["wedding", "engagement", "birthday", "graduation"]);
    expect([...galleryKeysForPersona(null)]).toEqual([...MASTERPIECE_KEYS]);
  });

  it("each launch world is its own design: layout, hero, type voice, one accent hue family", () => {
    const worlds = MASTERPIECE_KEYS.map((k) => OCCASION_WORLDS[k]);
    expect(new Set(worlds.map((w) => w.layout)).size).toBe(4);
    expect(new Set(worlds.map((w) => w.hero)).size).toBe(4);
    expect(new Set(worlds.map((w) => w.typeVoice)).size).toBe(4);
    // One accent per world (reel lesson) and accents are not the
    // same warm-gold family recoloured: pairwise hue gap >= 35deg.
    for (let i = 0; i < worlds.length; i++)
      for (let j = i + 1; j < worlds.length; j++)
        expect(
          hueGap(worlds[i].palette.accent, worlds[j].palette.accent),
          `${worlds[i].key} vs ${worlds[j].key} accent`,
        ).toBeGreaterThanOrEqual(35);
  });

  it("design card: no badge, one preview step, names are DOM text", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(card).not.toContain("template-live-badge");
    expect(card).not.toContain("samplePreviewBadge");
    // The miniature itself is the preview; no duplicate gold CTA.
    expect(card.match(/sampleHref\(key/g)?.length).toBe(1);
    expect(card).not.toContain("btn-gold");
    // Name/date/venue render as text nodes (a11y/SEO), not imagery.
    expect(card).toContain("dict[sample.nameKey]");
    expect(card).toContain("worldDateLabel(world, dict, lang)");
  });

  it("card composition differs per world in CSS (break-the-card, not recolour)", () => {
    const css = read("src/app/globals.css");
    for (const layout of ["arch", "ribbon", "numeral", "certificate"])
      expect(css, layout).toContain(`[data-world="${layout}"]`);
  });
});
