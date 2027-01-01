import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

/**
 * WorldClass39 Lane A — mobile-first self-rejection round.
 * Shady's phone verdict (garbage/failed) is binding; these pins
 * encode what the 390px screenshots showed, not taste:
 * first screens were words + blank, product below the fold.
 */
describe("lane A mobile first screens", () => {
  it("landing: brand name visible on a phone, promise fits, verdict one line", () => {
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).not.toContain('hidden truncate min-[480px]:inline');
    const landing = read("src/app/page.tsx");
    // Mobile-sized promise/eyebrow so the artefact reaches the fold.
    // Product41 stronger: promise in the hero copy column,
    // phone clamp in identity (artefact reaches the fold).
    expect(landing).toContain('<h1 className="display-promise">');
    expect(read("src/app/identity.css")).toContain(
      ".p41-hero .display-promise { font-size: clamp(2.75rem, 13.5vw, 3.4rem); }"); // Product41 hero scope
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    expect(artefact).toContain("night-verdict whitespace-nowrap");
  });

  it("templates: cards never start invisible, title is page-sized", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).not.toContain("MotionReveal");
    // Product41 stronger: own templates display title.
    expect(page).toContain('className="p41-templates-title"');
    expect(read("src/app/identity.css")).toContain(".p41-templates-title {");
  });

  it("solutions index: page-sized title, no breadcrumb+eyebrow stack", () => {
    const page = read("src/app/solutions/page.tsx");
    expect(page).toContain('className="sys-title mt-2 max-w-3xl"');
    expect(page).not.toContain("SolutionBreadcrumb");
  });

  it("sample: h1 and make-yours before the preview, CTA not tripled", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page.indexOf("<h1")).toBeLessThan(page.indexOf("<SamplePreview"));
    expect(page.match(/makeYours\(\)/g)).toHaveLength(2);
    const preview = read("src/components/templates/SamplePreview.tsx");
    expect(preview).toContain("quiet-link inline-flex min-h-11");
  });

  it("docs: metadata, honest failure, plain count", () => {
    const page = read("src/app/docs/page.tsx");
    expect(page).toContain("generateMetadata");
    expect(page).toContain("alternatesFor(\"/docs\"");
    expect(page).not.toContain("committed contract");
    expect(page).toContain("data-docs-unavailable");
  });

  it("pricing/help: no triple-free rambling, no summary wall", () => {
    const pricing = read("src/app/pricing/page.tsx");
    expect(pricing).not.toContain("freeWhat");
    const help = read("src/app/help/page.tsx");
    expect(help).toContain('data-editorial-summary className="trust-section sys-card scroll-mt-8"');
  });

  it("studio: preview is phone-sized so step 1 reaches the fold", () => {
    const preview = read("src/components/studio/StudioPreview.tsx");
    // Defects42: narrower still, so names clear the publish bar.
    expect(preview).toContain("max-w-[15.5rem]");
  });
});
