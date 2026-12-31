import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  catalogueEntry,
  catalogueForPersona,
  launchCatalogue,
  sampleHrefFor,
} from "@/components/templates/template-catalogue";
import { MASTERPIECE_KEYS } from "@/lib/shared/reimagine";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";

const read = (p: string) => readFileSync(p, "utf8");

/**
 * Coherence36 Lane A — one template catalogue, one depiction.
 * Shady 2026-12-31: invitations scattered in different places and
 * forms. Root cause: landing hand-built a fake mini-invitation
 * (own date/venue/countdown), the gallery card hand-assembled
 * another, solutions showed photo bands, and name/photo/line maps
 * were copied per surface. These pins fail on that tree.
 */
describe("coherence36 one public template catalogue", () => {
  it("launch catalogue is exactly the launch-4, each entry carrying its real world", () => {
    const launch = launchCatalogue();
    expect(launch.map((e) => e.key)).toEqual([...MASTERPIECE_KEYS]);
    for (const entry of launch) {
      expect(entry.world).toBe(OCCASION_WORLDS[entry.key]);
      expect(entry.sampleNameKey).toBeTruthy();
      expect(entry.starterNameKey).toBeTruthy();
      expect(entry.photo).toBeTruthy();
      expect(entry.worldLine?.en).toBeTruthy();
      expect(entry.worldLine?.ar).toBeTruthy();
    }
  });

  it("persona doors resolve through the same catalogue, never a copy", () => {
    expect(catalogueForPersona(null).map((e) => e.key)).toEqual([...MASTERPIECE_KEYS]);
    expect(catalogueForPersona("weddings").map((e) => e.key)).toEqual([...MASTERPIECE_KEYS]);
    expect(catalogueForPersona("companies").map((e) => e.key)).toEqual(["annual-dinner"]);
    expect(catalogueForPersona("conferences").map((e) => e.key)).toEqual(["conference"]);
    expect(catalogueForPersona("halls")).toEqual([]);
    expect(catalogueEntry("wedding")).toBe(launchCatalogue()[0]);
    expect(catalogueEntry("nope")).toBeNull();
  });

  it("every sample entry point is localized through the catalogue", () => {
    expect(sampleHrefFor("wedding", "en")).toBe("/en/templates/sample/wedding");
    expect(sampleHrefFor("wedding", "ar")).toBe("/ar/templates/sample/wedding");
    for (const p of [
      "src/app/page.tsx",
      "src/app/templates/page.tsx",
      "src/app/templates/PersonaWorld.tsx",
      "src/app/solutions/page.tsx",
      "src/app/solutions/SolutionView.tsx",
      "src/app/solutions/egypt/page.tsx",
      "src/components/templates/TemplateLiveCard.tsx",
    ]) {
      const src = read(p);
      expect(src, p).not.toContain("sampleHref(");
      expect(src, p).not.toContain('href="/templates/sample');
    }
  });

  it("landing, gallery and solutions depict the invitation through one preview", () => {
    for (const p of [
      "src/app/page.tsx",
      "src/components/templates/TemplateLiveCard.tsx",
      "src/app/solutions/page.tsx",
      "src/app/solutions/SolutionView.tsx",
      "src/app/solutions/egypt/page.tsx",
    ]) expect(read(p), p).toContain("TemplateWorldPreview");
    const landing = read("src/app/page.tsx");
    // The fake mini-invitation and its invented facts are gone.
    for (const gone of ["invitation-paper", "June 14", "Grand Nile", "14 يونيو", "proofTheme", "HALL_IDENTITIES"])
      expect(landing, gone).not.toContain(gone);
  });

  it("no surface keeps its own name/photo/line map", () => {
    for (const p of [
      "src/app/templates/page.tsx",
      "src/components/templates/TemplateLiveCard.tsx",
      "src/components/templates/SamplePreview.tsx",
    ]) {
      const src = read(p);
      expect(src, p).not.toContain("STARTER_NAME_KEYS");
      expect(src, p).not.toContain("PHOTO_FOR");
      expect(src, p).not.toContain("WORLD_LINE");
    }
    const catalogue = read("src/components/templates/template-catalogue.ts");
    expect(catalogue).toContain("WORLD_LINE");
    expect(catalogue).toContain("galleryKeysForPersona");
  });

  it("one header nav and one footer grammar on every public page", () => {
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).toContain("currentPath");
    for (const p of [
      "src/app/page.tsx",
      "src/app/templates/page.tsx",
      "src/app/pricing/page.tsx",
      "src/components/trust/TrustChrome.tsx",
      "src/app/docs/page.tsx",
    ]) expect(read(p), p).toContain("<PublicFooter");
    // No hand-rolled footer link lists beside the one footer
    // (landing guest/door utilities are not a footer list).
    expect(read("src/app/pricing/page.tsx")).not.toContain("landing-footer-link");
    expect(read("src/app/page.tsx")).not.toContain("WORLDS");
    const solutions = read("src/app/solutions/SolutionView.tsx");
    expect(solutions).not.toMatch(/<footer[\s\S]*<PublicFooter/);
  });
});
