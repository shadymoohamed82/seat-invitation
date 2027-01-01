import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(process.cwd(), p));

/**
 * Detail30 Lane A — public-face detail polish + annoyance audit.
 * Waheed: emotion first, 60-30-10, one distinct element + one
 * next step, choice diet. Annoyances hunted: unequal/tiny
 * targets, label-in-name breaks, hover-only/washed cards,
 * skeleton CLS mismatch, AR letter-spacing, duplicate headers,
 * dead-end/inconsistent public chrome, instant face swap.
 */
describe("detail30 public face", () => {
  const page = read("src/app/page.tsx");
  const templates = read("src/app/templates/page.tsx");
  const pricing = read("src/app/pricing/page.tsx");
  const solutions = read("src/app/solutions/page.tsx");
  const egypt = read("src/app/solutions/egypt/page.tsx");
  const solutionView = read("src/app/solutions/SolutionView.tsx");
  const css = read("src/app/globals.css");
  const detail = css.slice(css.indexOf("Detail30 Lane A"));

  it("one shared public header, no per-page copies or host masthead on public doors", () => {
    expect(exists("src/components/design/PublicHeader.tsx")).toBe(true);
    for (const src of [page, templates, pricing, solutions, egypt, solutionView])
      expect(src).toContain("PublicHeader");
    for (const src of [solutions, egypt, solutionView])
      expect(src).not.toContain("HostHeader");
    // Header markup lives once.
    expect(page).not.toContain("data-landing-signin");
  });

  it("both persona doors are whole-card links with equal affordance, no duplicate icon+visual", () => {
    expect(page).toContain('data-entrance="organizing"');
    expect(page).not.toContain("data-organizing-step");
    expect(page).not.toContain("CalendarHeart");
    expect(page).not.toContain("LayoutDashboard");
    expect(detail).not.toContain(".door-bento"); // Product41 dead doors deleted
    expect(detail).toContain(".world-preview:hover");
    expect(detail).toContain("opacity: 1");
  });

  it("solutions cards: visible label is the accessible name, targets >=44px", () => {
    expect(solutions).not.toContain("aria-label={world.title}");
    expect(solutions).not.toContain("aria-label={EGYPT_OCCASIONS_INDEX[lang].title}");
    expect(egypt).not.toContain("aria-label={occasion.title}");
    expect(egypt).toContain('className="sys-link mt-3"'); // sys-link = 44px floor (Design40)
  });

  it("AR joining: tracking-wide neutralised in RTL at the root", () => {
    expect(detail).toContain('html[dir="rtl"] .tracking-wide');
  });

  it("templates skeleton mirrors the real public gallery shape (no CLS ghost header)", () => {
    const skel = read("src/components/shared/RouteSkeleton.tsx");
    const tpl = skel.slice(skel.indexOf('case "templates"'), skel.indexOf('case "pricing"'));
    expect(tpl).not.toContain("<Header />");
    expect(tpl).toContain("PublicHeaderSkeleton");
  });

  it("face swap animates purposefully and stills under reduced motion; mobile scene labels untruncated", () => {
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    expect(artefact).toContain("data-face-panel");
    expect(detail).toContain("face-panel-in");
    expect(detail).toContain("prefers-reduced-motion: reduce");
    expect(detail).not.toContain("max-inline-size: 3.4rem");
  });

  it("footer nav label names its links, not the entrances heading", () => {
    expect(page).not.toContain('aria-label={copy.entrancesTitle} className="flex flex-wrap');
    expect(page).toContain("aria-label={dict.menuMore}"); // footer nav names its links
  });
});
