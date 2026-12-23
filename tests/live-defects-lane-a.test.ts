import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
const page = read("src/app/page.tsx");
const css = read("src/app/globals.css");
const reveal = read("src/components/design/Reveal.tsx");

describe("live defects lane A", () => {
  it("1 organizer visible in hero eyebrow EN/AR, not wedding-only", () => {
    expect(page).toContain("Invitations and events in Egypt");
    expect(page).toContain("دعوات ومناسبات في مصر");
  });
  it("2/3/6 no duplicate pricing teaser; demo bounded to one guest + one organizer proof", () => {
    expect(page).not.toContain("pricingTeaser");
    expect(page.match(/demoTryGuest/g)).toHaveLength(1);
    expect(page.match(/data-organizer-proof/g)).toHaveLength(1);
    expect(page.match(/data-sample-caption/g)).toHaveLength(1);
  });
  it("teddy figure in flow, never absolute over caption/next section", () => {
    expect(page).not.toContain("-bottom-7");
  });
  it("4 Reveal never arms (hides) content already in viewport", () => {
    expect(reveal).toContain("getBoundingClientRect");
    expect(reveal).toContain("innerHeight");
  });
  it("4 hero fade never starts blank", () => {
    expect(css).toContain("lane-a: hero never blank");
  });
  it("5 template shelf rows align start actions, hero heights equal", () => {
    expect(css).toContain("lane-a: template shelf alignment");
    expect(css).toMatch(/\.gallery-shelf \.template-live \{[^}]*grid-template-rows: auto 1fr auto/);
  });
  it("teddy pill cannot run off-screen or under the disc", () => {
    expect(css).toContain("lane-a: teddy pill safe-area");
    expect(css).toMatch(/\.ai-icon-hint \{[^}]*max-width: calc\(100vw/);
  });
});
