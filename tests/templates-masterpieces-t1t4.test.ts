import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { MASTERPIECE_KEYS, galleryKeysForPersona } from "@/lib/shared/reimagine";

const read = (p: string) => readFileSync(p, "utf8");

/** CIE76 ΔE in Lab — perceptual colour distance. Invite35:
 *  wedding gold vs Party Poster vermilion sit 28° apart in hue
 *  but ΔE 41.6 apart perceptually (dark gold-brown vs bright
 *  red-orange); hue alone misjudges warm pairs, ΔE does not. */
function lab(hex: string): [number, number, number] {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const xyz = [
    (rgb[0] * 0.4124 + rgb[1] * 0.3576 + rgb[2] * 0.1805) / 0.95047,
    rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722,
    (rgb[0] * 0.0193 + rgb[1] * 0.1192 + rgb[2] * 0.9505) / 1.08883,
  ].map((t) => (t > 0.008856 ? t ** (1 / 3) : 7.787 * t + 16 / 116));
  return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])];
}
const deltaE = (a: string, b: string) => {
  const [la, lb] = [lab(a), lab(b)];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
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
    // One accent per world (reel lesson), exact Invite35 values,
    // and accents are not one family recoloured: pairwise
    // perceptual distance ΔE >= 35 (measured min 41.2).
    expect(worlds.map((w) => w.palette.accent)).toEqual([
      "#7A5514", "#9C1C4E", "#B83A1E", "#9C7FF0",
    ]);
    for (let i = 0; i < worlds.length; i++)
      for (let j = i + 1; j < worlds.length; j++)
        expect(
          deltaE(worlds[i].palette.accent, worlds[j].palette.accent),
          `${worlds[i].key} vs ${worlds[j].key} accent`,
        ).toBeGreaterThanOrEqual(35);
  });

  it("design card: no badge, one preview step, names are DOM text", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(card).not.toContain("template-live-badge");
    expect(card).not.toContain("samplePreviewBadge");
    // The miniature itself is the preview; no duplicate gold CTA.
    expect(card.match(/sampleHrefFor\(entry\.key/g)?.length).toBe(2); // see-as-guest + start-with-world (Efficiency37)
    expect(card).not.toContain("btn-primary");
    // Name/date/venue render as text nodes (a11y/SEO), not imagery.
    // Coherence36: name/date text nodes in the one preview.
    const preview = read("src/components/templates/TemplateWorldPreview.tsx");
    expect(preview).toContain("dict[entry.sampleNameKey]");
    expect(preview).toContain("worldDateLabel(world, dict, lang)");
  });

  it("card composition differs per world in CSS (break-the-card, not recolour)", () => {
    const css = read("src/app/globals.css");
    for (const layout of ["arch", "ribbon", "numeral", "certificate"])
      expect(css, layout).toContain(`[data-world="${layout}"]`);
  });
});
