import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_GALLERY_KEYS,
  galleryKeysForPersona,
} from "@/lib/shared/reimagine";

const page = readFileSync("src/app/templates/page.tsx", "utf8");

describe("shape S3 gallery choice diet", () => {
  it("public gallery is launch-4 only, one direction per occasion", () => {
    expect([...PUBLIC_GALLERY_KEYS]).toEqual([
      "wedding",
      "engagement",
      "birthday",
      "graduation",
    ]);
    expect(galleryKeysForPersona(null)).toEqual([...PUBLIC_GALLERY_KEYS]);
    // <=3 directions first view: exactly one card source per occasion.
    expect(new Set(PUBLIC_GALLERY_KEYS).size).toBe(4);
  });

  it("couple path shows zero conference/company/halls surfaces", () => {
    expect(galleryKeysForPersona("weddings")).toEqual([...PUBLIC_GALLERY_KEYS]);
    for (const gone of [
      "TemplateFinder",
      "GALLERY_FAMILIES",
      "EditionRibbon",
      "CORE_PERSONA_IDS",
      "doorSwitchTitle",
      "galleryQuietTitle",
      "organizingWhat",
      "data-gallery-family",
    ])
      expect(page, gone).not.toContain(gone);
  });

  it("professional starters live behind their own entrance only", () => {
    expect(galleryKeysForPersona("conferences")).toEqual(["conference"]);
    expect(galleryKeysForPersona("companies")).toEqual(["annual-dinner"]);
    expect(galleryKeysForPersona("halls")).toEqual([]);
    // Quiet cross-entrance link, never a persona switch wall.
    expect(page).toContain('localizedHref("/home", lang)');
    expect(page).toContain("data-organizing-entrance");
  });

  it("legacy ?persona= links still resolve; SEO alternates preserved", () => {
    expect(page).toContain("isPersonaId");
    expect(page).toContain("PersonaWorld");
    expect(page).toContain("alternatesFor");
    expect(page).not.toContain("data-studio-door"); // duplicated header/doors, deleted
    // Coherence36: help/privacy via the one PublicFooter.
    expect(page).toContain("<PublicFooter");
  });

  it("EN copy has no Arabic, AR copy has no Latin words", () => {
    const en = page.slice(page.indexOf("en: {"), page.indexOf("ar: {"));
    const ar = page.slice(page.indexOf("ar: {"), page.indexOf("} as const"));
    expect(en).not.toMatch(/[؀-ۿ]/);
    const arStrings = [...ar.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join(" ");
    expect(arStrings).not.toMatch(/[A-Za-z]{2,}/);
  });
});
