/**
 * Invite35 Lane B — occasion worlds (Rose Garden / Party Poster
 * / Violet Academic). Pins: restored story/details/gifts chapters
 * exist only with host data and obey hidden/order; long names
 * fit by tier and wrap by word; every text pair AA on its
 * material; display faces are names/chapter voices only, facts
 * are Manrope/Plex; OFL font files ship and are declared.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  isLaunchOccasion,
  nameFitTier,
  occasionCeremonyConfig,
  occasionSections,
} from "@/components/invite/occasion-ceremony-logic";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const css = read("src/components/invite/occasion-worlds.module.css");
const ceremony = read("src/components/invite/OccasionCeremony.tsx");
const sectionsSrc = read("src/components/invite/OccasionCeremonySections.tsx");

const facts = {
  photoCount: 2, programmeCount: 3, hasVenue: true,
  countdownLive: true, hasPlace: true,
  hasStory: true, hasDetails: true, hasGifts: true,
};

describe("invite35 restored chapters", () => {
  it("story/details/gifts render in chapter order when data exists", () => {
    expect(occasionSections("engagement", facts)).toEqual([
      "hero", "countdown", "story", "programme", "location",
      "details", "gifts", "gallery",
    ]);
  });
  it("absent data = absent chapter, no ghost", () => {
    const bare = { ...facts, hasStory: false, hasDetails: false, hasGifts: false };
    const got = occasionSections("birthday", bare);
    expect(got).not.toContain("story");
    expect(got).not.toContain("details");
    expect(got).not.toContain("gifts");
  });
  it("hidden sections and host order still rule", () => {
    const got = occasionSections("graduation", facts, {
      hiddenSections: ["gifts", "story"],
      sectionOrder: ["details", "programme", "location", "gallery"],
    });
    expect(got).toEqual([
      "hero", "countdown", "details", "programme", "location", "gallery",
    ]);
  });
  it("ceremony accepts and forwards the restored props", () => {
    // Delete-first: rich type folded back, extra file deleted.
    expect(ceremony).toContain("export interface OccasionCeremonyRich");
    expect(ceremony).not.toContain("occasion-ceremony-rich");
    const rich = ceremony;
    for (const prop of ["story", "families", "dress", "parking", "children", "doorsTime", "gifts"]) {
      expect(rich).toContain(`${prop}?: string`);
    }
    expect(sectionsSrc).toContain('data-chapter="story"');
    expect(sectionsSrc).toContain('data-chapter="details"');
    expect(sectionsSrc).toContain('data-chapter="gifts"');
  });
});

describe("invite35 long-name fit", () => {
  it("tiers by longest word", () => {
    expect(nameFitTier("Nour & Karim")).toBe("name");
    expect(nameFitTier("Farida's Graduation")).toBe("nameLong");
    expect(nameFitTier("Abdelrahman Elshazly")).toBe("nameLong");
    expect(nameFitTier("Alexandermagnificent")).toBe("nameVeryLong");
    expect(nameFitTier("عبد الرحمن الشاذلي")).toBe("name");
  });
  it("names wrap by word, never mid-word (graduation break fixed)", () => {
    expect(css).toMatch(/\.nameFit \{[^}]*overflow-wrap: normal/);
    expect(css).toMatch(/\.nameFit \{[^}]*word-break: normal/);
    expect(ceremony).toContain('const nameWrap = launch ? "" : "break-words"');
  });
});

describe("invite35 world contrast (AA on the material)", () => {
  const worlds = ["engagement", "birthday", "graduation"] as const;
  it("launch set is exactly the three worlds", () => {
    expect(worlds.every((k) => isLaunchOccasion(k))).toBe(true);
    expect(isLaunchOccasion("henna")).toBe(false);
  });
  for (const key of worlds) {
    it(`${key}: ink/muted/accent-text AA on ground and soft`, () => {
      const { palette } = OCCASION_WORLDS[key];
      const accentText = occasionCeremonyConfig(key).accentText;
      for (const bg of [palette.ground, palette.soft]) {
        expect(contrastRatio(palette.ink, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.muted, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(accentText, bg)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
  it("birthday cream hero words AA on deepest sunset stop; ticket ink AA", () => {
    expect(contrastRatio("#FFF8EC", "#C81E5B")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#571F10", "#FFE3B8")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#1D1445", "#C9B8FF")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("invite35 typography + fonts", () => {
  const fontFiles = [
    "alex-brush-latin-400.woff2", "aref-ruqaa-arabic-700.woff2",
    "archivo-latin-800.woff2", "archivo-latin-900.woff2",
    "marhey-arabic-700.woff2", "cinzel-latin-700.woff2",
    "noto-kufi-arabic-arabic-800.woff2", "manrope-latin-500.woff2",
    "manrope-latin-700.woff2", "manrope-latin-800.woff2",
    "ibm-plex-sans-arabic-arabic-400.woff2",
    "ibm-plex-sans-arabic-arabic-600.woff2",
    "ibm-plex-sans-arabic-arabic-700.woff2",
  ];
  it("OFL woff2 files ship with licence and @font-face swap", () => {
    for (const file of fontFiles) {
      expect(existsSync(join(root, "public/fonts", file)), file).toBe(true);
      // Union: bytes checked in as text, materialised by pretest.
      expect(
        existsSync(join(root, "src/lib/fonts", file.replace(".woff2", "-b64.ts"))),
        file,
      ).toBe(true);
      expect(css).toContain(`/fonts/${file}`);
    }
    expect(existsSync(join(root, "public/fonts/OFL.txt"))).toBe(true);
    expect(css).toContain("font-display: swap");
  });
  it("script faces are names only; facts are Manrope/Plex", () => {
    expect(css).toMatch(/\.nameRose \{[^}]*"Alex Brush"/);
    expect(css).toMatch(/\.namePoster \{[^}]*"Archivo"/);
    expect(css).toMatch(/\.nameCrest \{[^}]*"Cinzel"/);
    expect(css).toMatch(/\.facts \{[^}]*"Manrope"/);
    expect(css).toMatch(/dir="rtl"\] \.facts \{[^}]*"IBM Plex Sans Arabic"/);
    // Alex Brush / Aref Ruqaa appear in no other class.
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const scriptUses = noComments.match(/Alex Brush|Aref Ruqaa/g) ?? [];
    expect(scriptUses.length).toBe(4); // 2 @font-face + 2 name rules
  });
  it("Arabic: no letter-spacing, uppercase or italic in world voices", () => {
    for (const cls of ["nameRose", "namePoster", "nameCrest"]) {
      const rtl = css.match(new RegExp(`dir="rtl"\\] \\.${cls} \\{([^}]*)\\}`));
      expect(rtl, cls).not.toBeNull();
      expect(rtl![1]).toContain("letter-spacing: 0");
      expect(rtl![1]).toContain("text-transform: none");
    }
  });
  it("quiet countdown + vertical programme; scenes still, no animation to reduce", () => {
    expect(ceremony).toContain("data-quiet-countdown");
    expect(css).toMatch(/\.progRow \{[^}]*grid-template-columns/);
    // Delete-first: signature-move animations deleted with the
    // motifs; the world CSS animates nothing at all.
    expect(css).not.toContain("animation:");
  });
});
