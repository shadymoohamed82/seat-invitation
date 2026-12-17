/**
 * Slice D — gallery / persona doors / homepage occasions door.
 * - Fallback art: every world its OWN Atmosphere composition
 *   (never one arch recoloured); a failed photo is removed so
 *   the art shows, never a broken-image hole.
 * - Occasions door FIX: miniature live-sample cards wearing
 *   each occasion's world (photo + shape + ground + type voice).
 * - Gallery choice diet: all-gallery grouped by family on a
 *   shelf; persona door lead card + shelf; halls entry in its
 *   own world. Nothing hidden, worlds never mixed.
 * - No internal badges / price / lock copy on these surfaces.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OCCASION_WORLDS, GUEST_FORBIDDEN_BADGES } from "@/lib/shared/occasion-worlds";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

/** WCAG relative-luminance contrast ratio. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("fallback art: one composition per world (slice D)", () => {
  it("Atmosphere draws a distinct scene per persona, not a recolour", () => {
    const src = read("src/components/design/Atmosphere.tsx");
    for (const persona of [
      "hero", "weddings", "halls", "conferences", "companies",
      "engagement", "katb-kitab", "henna", "birthday",
      "graduation", "baby-shower",
    ]) {
      expect(src, persona).toContain(`case "${persona}":`);
    }
    expect(src).toContain("data-atmosphere");
    // The old single arch+dunes for everyone is gone.
    expect(src).not.toContain("OccasionMotif");
    expect(src).not.toMatch(/https?:\/\//);
  });

  it("a failed photo is removed; the world's art is the state", () => {
    const photo = read("src/components/design/PersonaPhoto.tsx");
    expect(photo).toContain("Atmosphere");
    expect(photo).toContain("onError");
    expect(photo).toContain("naturalWidth");
    expect(photo).toContain("data-photo-fallback");
    // Every occasion keeps its own photo file (no borrowing).
    for (const name of ["weddings", "halls", "conferences", "companies",
      "engagement", "katb-kitab", "henna", "birthday", "graduation", "baby-shower"]) {
      expect(photo).toContain(`"/imagery/${name}.jpg"`);
    }
  });

  it("world accent + muted pass AA on their own ground (eyebrow/actions)", () => {
    for (const world of Object.values(OCCASION_WORLDS)) {
      expect(contrast(world.palette.accent, world.palette.ground), `${world.key} accent`)
        .toBeGreaterThanOrEqual(4.5);
      expect(contrast(world.palette.muted, world.palette.ground), `${world.key} muted`)
        .toBeGreaterThanOrEqual(4.5);
      expect(contrast(world.palette.ink, world.palette.ground), `${world.key} ink`)
        .toBeGreaterThanOrEqual(7);
    }
  });
});

describe("occasions door + persona doors wear their worlds (slice D)", () => {
  it("occasions: miniature sample cards, own photo/shape/ground/voice", () => {
    const door = read("src/components/OccasionsDoor.tsx");
    for (const needle of ["ds-occ-card", "ds-occ-thumb-", "PersonaPhoto",
      "worldVars", "WorldMotif", "sampleHref", "occasionStartHref"]) {
      expect(door).toContain(needle);
    }
    for (const badge of GUEST_FORBIDDEN_BADGES) expect(door).not.toContain(badge);
  });

  it("persona doors: shape + motif medallion per world, worlds unmixed", () => {
    const cards = read("src/components/PersonaCards.tsx");
    for (const needle of ["ds-door", "ds-door-art-", "ds-door-motif",
      "data-persona-door", "WorldMotif", "PersonaPhoto"]) {
      expect(cards).toContain(needle);
    }
  });

  it("halls/conferences index sits on its own ground", () => {
    const world = read("src/app/templates/PersonaWorld.tsx");
    expect(world).toContain("world-panel");
    expect(world).toContain("worldVars");
    expect(world).toContain("data-persona-world");
  });
});

describe("gallery choice diet (slice D)", () => {
  it("all-gallery grouped by family on a shelf; persona lead + shelf", () => {
    const page = read("src/app/templates/page.tsx");
    for (const needle of ["GALLERY_FAMILIES", "gallery-shelf",
      "occasionsCoupleTitle", "data-gallery-family", // reimagined families (2026-12-17)
      "filterStartersForPersona", "TemplateLiveCard", "sampleHref"]) {
      expect(page).toContain(needle);
    }
    // Every sold starter key belongs to a family; baby is not
    // sold on the niche surface (starter itself keeps working).
    const lib = read("src/lib/shared/reimagine.ts");
    for (const key of ["wedding", "engagement", "katb-kitab", "henna",
      "birthday", "graduation",
      "annual-dinner", "conference", "standing-reception"]) {
      expect(lib, key).toContain(`"${key}"`);
    }
    expect(lib).not.toContain('"baby-shower"');
    expect(en.galleryWorkTitle).toBeTruthy();
    expect(ar.galleryWorkTitle).toBeTruthy();
    expect(en.galleryWorkTitle).not.toBe(ar.galleryWorkTitle);
  });

  it("card miniature reads as the invitation: date + venue, no dress-code note", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(card).toContain("venueKey");
    // Date via worldDateLabel (slice F single source), not raw dateKey.
    expect(card).toContain("worldDateLabel");
    expect(card).not.toContain("noteKey");
    for (const badge of GUEST_FORBIDDEN_BADGES) expect(card).not.toContain(badge);
  });

  it("slice D CSS: shapes per layout, shelf, reduced motion", () => {
    const css = read("src/app/design-system.css");
    for (const needle of [".ds-occ-thumb-arch", ".ds-occ-thumb-pattern",
      ".ds-occ-thumb-cloud", ".gallery-shelf", ".world-panel",
      ".ds-door-motif", "prefers-reduced-motion"]) {
      expect(css).toContain(needle);
    }
  });
});
