import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/app/screens-depth.css");
const layout = read("src/app/layout.tsx");

describe("agentic4-d screens depth: landing/dashboard/editor hierarchy", () => {
  it("sheet is imported last so depth wins by cascade, no specificity war", () => {
    const imports = [...layout.matchAll(/import "\.\/([\w-]+)\.css";/g)].map((m) => m[1]);
    expect(imports).toEqual([
      "globals",
      "night-unfolds",
      "design-system",
      "identity",
      "frame-unify",
      "screens-depth",
    ]);
    expect(css).not.toContain("!important");
  });

  it("tokens only: no new hex, no physical inline properties (RTL mirrors)", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/(margin|padding|border|inset)-(left|right)\s*:/);
    expect(css).not.toMatch(/text-align:\s*(left|right)/);
    expect(css).toContain('html[dir="rtl"] .ds-door .door-num');
    expect(css).toContain('html[dir="rtl"] .host-masthead-body h1');
  });

  it("landing: one gold next step stays reachable, arch grows at desktop", () => {
    expect(css).toMatch(/\.landing-nav \{[^}]*position: sticky/);
    expect(css).toContain("backdrop-filter: blur(10px)");
    expect(css).toMatch(/@media \(min-width: 1024px\) \{\s*\.ds-hero-panel \{ height: 26rem; \}/);
    // The sheet adds no second gold: it never fills with foil.
    expect(css).not.toMatch(/background:\s*var\(--foil-gradient\)/);
    expect(css).not.toContain("btn-gold:hover");
  });

  it("persona doors: equal-height worlds, open-row pinned, own accent only", () => {
    expect(css).toContain(".ds-reveal:has(> .ds-door) { height: 100%; }");
    expect(css).toMatch(/\.ds-door \{[^}]*height: 100%;[^}]*flex-direction: column/);
    expect(css).toMatch(/\.ds-door \.door-open \{[^}]*margin-top: auto/);
    expect(css).toContain(".ds-door .door-what");
    expect(css).toContain(".ds-door:focus-visible");
    // Worlds stay pure: no per-persona colour is set here.
    expect(css).not.toMatch(/ds-door-art-(weddings|halls|conferences|companies)/);
  });

  it("dashboard: group wayfinding, masthead hierarchy, loud KPI numbers", () => {
    expect(css).toContain(".host-shell > section > h2 > button:focus-visible");
    expect(css).toMatch(/\.host-shell \.host-index \{[^}]*border-radius: 999px 999px 8px 8px/);
    expect(css).toMatch(/\.host-masthead-body h1 \{[^}]*clamp\(1\.9rem, 4\.2vw, 2\.75rem\)/);
    expect(css).toContain(".stat-ledger > div::before");
    expect(css).toMatch(/\.stat-ledger \.tabular-nums \{[^}]*clamp\(2rem, 5vw, 2\.6rem\)/);
  });

  it("editor: 44px fields/labels/summaries, seat geometry untouched", () => {
    expect(css).toContain("--screen-touch: 44px");
    expect(css).toMatch(/\.host-interior select \{\s*min-height: var\(--screen-touch\)/);
    expect(css).toContain('label:has(> input[type="checkbox"])');
    expect(css).toMatch(/details > summary \{[^}]*min-height: var\(--screen-touch\)/);
    expect(css).toContain(".host-interior button.rounded-full");
    // No bare host button rule: seat-map seats keep their size.
    expect(css).not.toMatch(/\.host-interior button \{/);
    expect(css).toContain("accent-color: var(--chrome-accent-solid)");
  });

  it("motion is transform/opacity/shadow and stills under reduced motion", () => {
    const reduce = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduce).toContain("transition: none");
    expect(reduce).toContain("transform: none");
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain("@media print");
    expect(css).not.toMatch(/animation:/);
  });

  it("no copy, i18n, mascot, price or lock enters through this slice", () => {
    const lower = css.toLowerCase();
    for (const banned of ["mascot", "seatmascot"]) {
      expect(lower).not.toContain(banned);
    }
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3485);
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3317);
    expect(css.split("\n").length).toBeLessThanOrEqual(600);
  });
});
