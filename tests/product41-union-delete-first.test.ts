import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

/** Product41 union art-fix: voids recomposed by deletion, not
 *  overlay. Sealed compositions centre as one group (no pill
 *  pinned to the foot across a beige/pink void); kosha velvet
 *  panels deleted (gradient band read cheap, arch carries);
 *  dead celebration/shape/gallery globals deleted; studio
 *  landmarks unique; demo steps wrap instead of clipping. */
describe("product41 union delete-first art fix", () => {
  it("sealed worlds centre; no auto-margin void", () => {
    const css = read("src/components/invite/wedding-ceremony.module.css");
    expect(css).toContain(".sealedCard { justify-content: center; padding-block: 2.5rem; }");
    expect(css).not.toContain("margin-top: auto");
    const motif = read("src/components/invite/OccasionMotif.tsx");
    expect(motif).not.toContain("mt-auto");
    expect(motif.match(/justify-center/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("kosha velvet panels deleted, stage arch remains", () => {
    const worlds = read("src/components/invite/wedding-worlds.tsx");
    expect(worlds).toContain("StageArch");
    expect(worlds).not.toContain("VelvetPanels");
    const css = read("src/components/invite/wedding-ceremony.module.css");
    expect(css).not.toContain(".velvetPanel");
    // One paper material per world, no layered override blocks.
    for (const w of ["worldLinen", "worldKosha", "worldDusk"])
      expect(css.split(`.${w} .paper {`).length - 1, w).toBe(1);
    expect(read("src/lib/i18n/en.ts")).not.toContain("string lights and roses");
  });

  it("dead celebration/shape/gallery globals deleted", () => {
    const globals = read("src/app/globals.css");
    const identity = read("src/app/identity.css");
    for (const dead of [".scene-panel", ".celebration", ".shape-hero",
      ".shape-doors", ".door-bento", ".bento-", ".gallery-shelf",
      ".sample-countdown"])
      expect(globals + identity, dead).not.toContain(dead);
    // Survivors the landing still wears.
    expect(globals).toContain(".promise-bold");
    expect(globals).toContain(".night-centre::before");
    expect(identity).toContain(".p41-gallery");
  });

  it("studio landmarks unique, demo steps wrap", () => {
    const step = read("src/components/studio/StudioStep.tsx");
    expect(step).not.toContain('role="region"');
    expect(read("src/app/studio/page.tsx")).toContain("<header");
    const demo = read("src/components/DemoBanner.tsx");
    expect(demo).toContain("flex-wrap");
    expect(demo).not.toContain("overflow-x-auto");
    expect(demo).not.toContain("flex-nowrap");
  });
});
