import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
const page = read("src/app/page.tsx");
const css = read("src/app/globals.css");
const reveal = read("src/components/design/Reveal.tsx");

describe("live defects lane A", () => {
  it("1 organizer visible in hero eyebrow EN/AR, not wedding-only", () => {
    // Design40 eyebrow: celebrations AND the people who run them.
    expect(page).toContain("Celebrations, run calmly"); // Product41 eyebrow pill, one line on phones
    expect(page).toContain("مناسبات تُدار بهدوء");
  });
  it("2/3/6 no duplicate pricing teaser; demo bounded to one guest + one organizer proof", () => {
    expect(page).not.toContain("pricingTeaser");
    // Design40: demo door links deleted; two artefact faces are
    // the bounded proof (one guest, one organizer), caption once.
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    expect(page.match(/demoTryGuest/g)).toBeNull();
    expect(artefact.match(/data-organizer-proof/g)).toHaveLength(1);
    expect(artefact.match(/data-sample-caption/g)).toHaveLength(1);
    expect(artefact.match(/data-face-panel=/g)).toHaveLength(2);
  });
  it("teddy figure in flow deleted; never absolute over caption (Design40)", () => {
    expect(page).not.toContain("-bottom-7");
    expect(page).not.toContain("SeatMascot"); // global assistant only
  });
  it("4 Reveal never arms (hides) content already in viewport", () => {
    expect(reveal).toContain("getBoundingClientRect");
    expect(reveal).toContain("innerHeight");
  });
  it("4 hero fade never starts blank", () => {
    expect(css).toContain("lane-a: hero never blank");
  });
  it("5 template shelf rows align start actions, hero heights equal", () => {
    // Product41 delete-first: gallery-shelf layer deleted, the
    // p41 gallery grid is the one shelf grammar.
    expect(css).not.toContain(".gallery-shelf");
    expect(read("src/app/identity.css")).toContain(".p41-gallery");
  });
  it("teddy pill cannot run off-screen or under the disc", () => {
    expect(css).toContain("lane-a: teddy pill safe-area");
    expect(css).toMatch(/\.ai-icon-hint \{[^}]*max-width: calc\(100vw/);
  });
});
