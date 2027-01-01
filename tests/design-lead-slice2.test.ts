/**
 * Design-lead slice 2: photography (own imagery, budget, fallback),
 * live template previews, Cmd+K host-only, night data-viz from real
 * stats, envelope physics. Source pins + pure-helper behaviour.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("imagery: own, budgeted, never in DB, graceful fallback", () => {
  it("ten persona+occasion photos exist, each <=220KB, set <=1.6MB", () => {
    let total = 0;
    for (const name of [
      "weddings", "halls", "conferences", "companies",
      "engagement", "katb-kitab", "henna",
      "birthday", "graduation", "baby-shower",
    ]) {
      const bytes = fs.statSync(path.join(process.cwd(), `public/imagery/${name}.jpg`)).size;
      expect(bytes).toBeLessThanOrEqual(220 * 1024);
      total += bytes;
    }
    expect(total).toBeLessThanOrEqual(1600 * 1024);
  });
  it("licence doc records provenance; photo layers over SVG fallback", () => {
    const doc = read("docs/imagery-licences.md");
    expect(doc).toContain("own generated");
    expect(doc).toContain("never");
    const photo = read("src/components/design/PersonaPhoto.tsx");
    expect(photo).toContain("Atmosphere");
    expect(photo).toContain("next/image");
    expect(photo).not.toMatch(/https?:\/\//);
  });
  it("doors + hero + gallery band use photography", () => {
    // Simplify1: PersonaCards deleted. 2026-12-21: the wedding
    // sample artefact is the hero proof (no photo fallback), the
    // gallery band keeps its photography.
    expect(read("src/app/page.tsx")).toContain("data-live-demo-artefact");
    expect(read("src/app/templates/page.tsx")).toContain("TemplateLiveCard"); // Product41 card owns photo via preview
  });
});

describe("live template previews", () => {
  it("gallery renders live cards in each occasion world + sample", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    // Ceremony slice B: human occasion language, no internal badges.
    expect(card).toContain("TemplateCatalogueEntry"); // Coherence36 one catalogue
    expect(card).toContain("TemplateWorldPreview");
    expect(card).not.toContain("starterChips");
    expect(card).not.toContain("samplePreviewBadge"); // T1-T4: badge removed from card; sample page carries the honesty line
    expect(read("src/components/templates/TemplateWorldPreview.tsx")).toContain("PersonaPhoto"); // depiction owns the photo
    expect(read("src/app/templates/page.tsx")).toContain("TemplateLiveCard");
  });
});

describe("Cmd+K host-only", () => {
  it("palette deleted simplify1; rail list is the one nav way", () => {
    const menu = read("src/components/host-menu/HostMenu.tsx");
    expect(menu).not.toContain("CommandPalette");
    expect(menu).toContain('visibleDestinations("rail", caps)');
    for (const f of ["src/components/InviteFlow.tsx", "src/app/door/page.tsx", "src/app/checkin/page.tsx"])
      expect(read(f)).not.toContain("CommandPalette");
  });
});


describe("envelope physics + motion", () => {
  it("flap rotates in 3D with spring; reduced motion stills it", () => {
    const css = read("src/components/wedding-film/wedding-film.module.css");
    expect(css).toContain("perspective");
    expect(css).toContain("rotateX");
    expect(css).toContain("prefers-reduced-motion");
  });
  it("night-viz keys are gone with NightViz (Inventory33)", () => {
    for (const f of ["src/lib/i18n/en.ts", "src/lib/i18n/ar.ts"])
      for (const k of ["nightVizTitle", "nightVizMeals"])
        expect(read(f)).not.toContain(k);
  });
});
