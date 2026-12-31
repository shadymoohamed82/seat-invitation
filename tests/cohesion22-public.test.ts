import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(f, "utf8");

/**
 * Cohesion22 public slice (2026-12-22): named 390px defects —
 * clipped landing sample badge, app bottom-nav on public
 * templates, gold-gradient seal, arch-line clutter, Arabic
 * letter-spacing via tracking utilities, giant empty arch
 * banners, studio names under fixed overlays. Waheed: one
 * distinct element, one next step, measured accent, calm.
 */
describe("cohesion22 public surfaces", () => {
  it("landing sample badge deleted from the paper; honesty under artefact (Design40)", () => {
    const page = read("src/app/page.tsx");
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    expect(page).not.toContain("absolute inset-x-0 top-4");
    // Dead surface named: badge on the invitation paper broke the
    // guest illusion; one caption under the artefact replaces it.
    expect(page).not.toContain("data-sample-badge");
    expect(artefact).toContain("data-sample-caption");
  });

  it("public templates carry a public header, not the signed-in bottom nav", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).not.toContain("wayfinding");
    // Detail30: header extracted to the one PublicHeader, which
    // carries data-public-header for every public surface.
    expect(page).toContain("PublicHeader");
    expect(read("src/components/design/PublicHeader.tsx")).toContain("data-public-header");
  });

  it("pricing/help/privacy summary is a calm arch, not a giant empty dome", () => {
    for (const f of ["src/app/pricing/page.tsx", "src/app/help/page.tsx", "src/app/privacy/page.tsx"]) {
      expect(read(f), f).not.toContain("rounded-t-[999px]");
    }
  });

  it("seal/foil/tap pill are flat brass material, no gold gradient", () => {
    const css = read("src/components/invite/wedding-ceremony.module.css");
    expect(css).not.toMatch(/\.sealWax \{[^}]*gradient/);
    expect(css).not.toMatch(/\.foil \{[^}]*gradient/);
    expect(css).not.toMatch(/\.tapPill \{[^}]*gradient/);
    expect(css).not.toContain("#e8cf8f");
  });

  it("sealed envelope keeps one arch keyline: no flap diagonals, no cover frame", () => {
    const tsx = read("src/components/invite/WeddingSealedEnvelope.tsx");
    expect(tsx).not.toContain("styles.flap");
    expect(tsx).not.toContain("cover-frame");
  });

  it("no Arabic letter-spacing via tracking utilities on owned surfaces", () => {
    for (const f of [
      "src/components/studio/StudioPreview.tsx",
      "src/components/templates/SamplePreview.tsx",
      "src/app/templates/page.tsx",
    ]) {
      expect(read(f), f).not.toMatch(/tracking-\[|tracking-wide/);
    }
  });

  it("studio preview drops the extra arch well and clears fixed overlays", () => {
    expect(read("src/components/studio/StudioPreview.tsx")).not.toContain("editor-preview-well");
    expect(read("src/components/studio/StudioClient.tsx")).toContain("pb-40");
  });

  it("template card badges the sample and drops dead duplicate text", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(read("src/components/templates/TemplateWorldPreview.tsx")).toContain("data-sample-badge");
    expect(card).not.toContain("journey ? journey.previewLabel : dict.gallerySeeSample}\n        </span>");
  });

  it("organizer strength is a connected occasion journey, wedding emotion first", () => {
    const page = read("src/app/page.tsx");
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    // Design40: journey mini-grid merged into the artefact's
    // organizer face (3 rows); grid surface deleted, named.
    expect(page).not.toContain("data-organizer-journey");
    expect(artefact).toContain('data-face-panel="organizer"');
    expect(page.indexOf('data-entrance="invitations"')).toBeLessThan(page.indexOf('data-entrance="organizing"'));
    // proof lives with the organizer, not buried under the wedding artefact
    expect(page).not.toContain("copy.meridianLine");
    // Design40 organizer face: 3 rows, meals row merged out
    for (const word of ["الضيوف والردود", "القاعة والمقاعد", "الباب والفريق"]) {
      expect(page).toContain(word);
    }
  });

  it("Arabic eyebrow hierarchy is weight/size, with line-height air", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/html\[dir="rtl"\] \.eyebrow \{[^}]*font-size: 0\.75rem;[^}]*line-height: 1\.6;/s);
  });
});
