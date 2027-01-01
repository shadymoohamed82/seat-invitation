import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/app/globals.css").split("former layer: screens-depth.css")[1].split("former layer:")[0] /* S-A: merged into globals */;
const layout = read("src/app/layout.tsx");

describe("agentic4-d screens depth: landing/dashboard/editor hierarchy", () => {
  it("three sheets import in cascade order (S-A), no specificity war", () => {
    const imports = [...layout.matchAll(/import "\.\/([\w-]+)\.css";/g)].map((m) => m[1]);
    // S-A: three layers; former patch layers merged into globals
    // verbatim in cascade order (section banners keep them findable).
    expect(imports).toEqual(["tokens", "globals", "identity"]);
    expect(css).not.toContain("!important");
  });

  it("tokens only: no new hex, no physical inline properties (RTL mirrors)", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/(margin|padding|border|inset)-(left|right)\s*:/);
    expect(css).not.toMatch(/text-align:\s*(left|right)/);
    expect(css).toContain('html[dir="rtl"] .ds-door .door-num');
    expect(css).toContain('html[dir="rtl"] .host-masthead-body h1');
  });

  it("landing: no nav pill or hero wall competes with the doors", () => {
    expect(css).not.toContain(".landing-nav");
    expect(css).not.toMatch(/\.ds-hero-panel \{ height: 26rem/);
    // The sheet adds no second gold: it never fills with foil.
    expect(css).not.toMatch(/background:\s*var\(--foil-gradient\)/);
    expect(css).not.toContain("btn-primary:hover");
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
    expect(css).toMatch(/\.host-shell \.host-index \{[^}]*border-radius: var\(--radius-arch\)/); // Design40 arch token
    expect(read("src/app/tokens.css")).toContain("--radius-arch: 999px 999px 20px 20px");
    expect(css).toMatch(/\.host-masthead-body h1 \{[^}]*clamp\(1\.9rem, 4\.2vw, 2\.75rem\)/);
    expect(css).toContain(".stat-ledger > div::before");
    expect(css).toMatch(/\.stat-ledger \.tabular-nums \{[^}]*clamp\(2rem, 5vw, 2\.6rem\)/);
  });

  it("editor: 44px fields/labels/summaries, seat geometry untouched", () => {
    expect(read("src/app/tokens.css")).toContain("--screen-touch: 44px"); // S9: tokens.css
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
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(css.split("\n").length).toBeLessThanOrEqual(600);
  });
});
