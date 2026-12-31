import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Rebuild38 Lane A — public IA/copy. Research shape (study,
 * never copy): Partiful/Luma lead with create + one link;
 * Paperless Post walks choose → make yours → share → track;
 * Linear names the category in plain words and shows the real
 * product first; Airbnb builds the page around the one task.
 * Applied here: mobile nav reachable in one tap, destinations
 * named by the visitor's question, landing duplication deleted
 * (bento repeated hero + doors), three plain steps instead.
 */
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("rebuild38 public header/footer", () => {
  const header = read("src/components/design/PublicHeader.tsx");
  const footer = read("src/components/design/PublicFooter.tsx");

  it("mobile nav exists: same three destinations, one tap, current marked", () => {
    expect(header).toContain("data-public-nav-mobile");
    expect(header).toContain('min-[561px]:hidden');
    expect(count(header, "aria-current")).toBeGreaterThanOrEqual(2);
    // Screenshot-caught root cause: globals .scene-nav beat
    // Tailwind hidden — desktop nav must not carry that class.
    expect(header).toContain("data-public-nav-desktop");
    expect(header).not.toContain('className="scene-nav');
    expect(header).toContain("hidden min-w-0 items-center gap-1 overflow-x-auto min-[561px]:flex");
  });

  it("destinations named by the visitor's question, same words header+footer", () => {
    for (const src of [header, footer]) {
      expect(src).toContain("Who it's for");
      expect(src).toContain("لمين؟");
      expect(src).not.toContain('"Solutions"');
      expect(src).not.toContain('"الحلول"');
    }
    expect(footer).toContain("{copy.templates}");
    expect(footer).not.toContain("{dict.galleryTitle}");
  });
});

describe("rebuild38 landing", () => {
  const page = read("src/app/page.tsx");

  it("bento duplication deleted; three steps, nothing-sent once", () => {
    expect(count(page, "data-bento-proof")).toBe(0);
    expect(count(page, "bento-tile")).toBe(0);
    expect(count(page, "data-how-it-works")).toBe(1);
    expect(count(page, "data-nothing-sent")).toBe(1);
    expect(page).toContain("Pick your occasion");
    expect(page).toContain("Make it yours, share one link");
    expect(page).toContain("Replies land beside a name");
    expect(page).toContain("اختار مناسبتك");
    // Sample numbers stay labelled sample, never invented proof.
    expect(page).toContain("sample night");
    expect(page).not.toMatch(/trusted by|testimonial|rated \d/i);
  });

  it("one primary step and two persona doors survive the cut", () => {
    expect(count(page, 'data-entrance="invitations"')).toBe(1);
    expect(count(page, 'data-entrance="organizing"')).toBe(1);
    expect(page).toContain("data-utility-guest");
    expect(page).toContain("data-utility-door");
  });
});

describe("rebuild38 templates + solutions", () => {
  it("gallery title is the visitor's task in both languages", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).toContain('title: "Pick your occasion"');
    expect(page).toContain('title: "اختاروا مناسبتكم"');
    expect(page).toContain("no account");
  });

  it("solutions index: no ritual repeat, no egypt intro repeat", () => {
    const page = read("src/app/solutions/page.tsx");
    expect(page).not.toContain("{journey.ritual}");
    expect(page).not.toContain("{EGYPT_OCCASIONS_INDEX[lang].intro}");
    const view = read("src/app/solutions/SolutionView.tsx");
    expect(view).not.toContain("{journey.ritual}");
  });

  it("egypt cards show the world's line, not search meta copy", () => {
    const page = read("src/app/solutions/egypt/page.tsx");
    expect(page).not.toContain("{occasion.metaDescription}");
    expect(page).toContain(").who}");
  });
});
