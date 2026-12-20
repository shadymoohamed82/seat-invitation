import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");

/** WCAG relative-luminance contrast, computed — not eyeballed. */
function contrast(fg: string, bg: string): number {
  const lum = (hex: string) => {
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255);
    const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Rebuild slice B — exterior shape system + adaptivity.
 * Known defect pinned shut: the landing primary rendered dark
 * with a gold edge. It is now FILLED gold in both themes, every
 * state AA, exactly one per landing surface. The shape layer is
 * adaptive (clamp scale + container queries with media fallback),
 * logical-properties only (RTL mirrors free), arch radius family,
 * measured 60-30-10 world grounds, reduced-motion still.
 */
describe("rebuild shape: filled-gold primary, one per surface", () => {
  const globals = read("src/app/globals.css");
  const tokens = read("src/app/tokens.css"); // S9
  const btn = globals.slice(globals.indexOf("\n.btn-gold {"), globals.indexOf(".btn-gold:hover"));

  it("light: ink-on-gold on filled brand gold, AA computed", () => {
    expect(btn).toContain("background: var(--cta-bg)");
    expect(tokens).toContain("--cta-bg: var(--brand-gold)");
    expect(btn).toContain("color: var(--cta-ink)");
    expect(tokens).toContain("--cta-ink: var(--ink-on-gold)");
    expect(btn).not.toContain("background: var(--brand-ink)");
    expect(btn).not.toContain("var(--brand-ivory)");
    // Named pair --ink-on-gold #2a1d13 on --brand-gold #c9a227.
    expect(tokens).toContain("--ink-on-gold: #2a1d13");
    expect(tokens).toContain("--brand-gold: #c9a227");
    expect(contrast("#2a1d13", "#c9a227")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#2a1d13", "#c9a227")).toBeCloseTo(6.76, 1);
  });

  it("hover and active stay filled gold and AA", () => {
    const hover = globals.slice(globals.indexOf(".btn-gold:hover"), globals.indexOf(".btn-gold:active"));
    expect(hover).toContain("background: var(--cta-bg-hover)");
    expect(tokens).toContain("--cta-bg-hover: var(--brand-gold-light)");
    expect(contrast("#2a1d13", "#d9b84a")).toBeGreaterThanOrEqual(4.5);
    const active = globals.slice(globals.indexOf(".btn-gold:active"), globals.indexOf(".photo-scrim"));
    expect(active).toContain("background: var(--cta-bg-active)");
    expect(tokens).toContain("--cta-bg-active: var(--gold-deep)");
    expect(contrast("#2a1d13", "#b08d3c")).toBeGreaterThanOrEqual(4.5);
  });

  it("dark: filled gold from the dark scale, never a dark slab", () => {
    // S9: dark CTA re-draws via Tier 3 tokens in tokens.css.
    expect(tokens).toContain("--cta-bg: var(--gold-9)");
    expect(tokens).not.toContain("--cta-bg: var(--neutral-9)");
    // Dark --gold-9 #cfaf42 with the same ink anchor.
    expect(contrast("#2a1d13", "#cfaf42")).toBeGreaterThanOrEqual(4.5);
    expect(tokens).toContain("--cta-bg-hover: var(--gold-10)");
  });

  it("exactly one gold primary on the landing, in the hero", () => {
    const page = read("src/app/page.tsx");
    expect(count(page, "btn-gold")).toBe(1);
    expect(count(page, "data-landing-primary")).toBe(1);
    expect(page.indexOf("data-landing-primary")).toBeLessThan(page.indexOf("data-entrances"));
    // The bands below spend no second gold fill.
    // Simplify1: organizer band deleted; Christmas band pin remains.
    expect(count(read("src/components/design/ChristmasEdition.tsx"), "btn-gold")).toBe(0);
  });
});

describe("rebuild shape: adaptive layer", () => {
  const css = read("src/app/globals.css").split("former layer: shape-system.css")[1].split("former layer:")[0] /* S-A: merged into globals */ + read("src/app/tokens.css"); // S9
  const bare = stripComments(read("src/app/globals.css").split("former layer: shape-system.css")[1].split("former layer:")[0] /* S-A: merged into globals */); // S9: hex lives in tokens

  it("imported last in layout, after every earlier layer", () => {
    const layout = read("src/app/layout.tsx");
    const imports = [...layout.matchAll(/import "\.\/([\w-]+)\.css";/g)].map((m) => m[1]);
    expect(imports).toEqual(["tokens", "globals", "identity"]); // S-A three layers
    expect(imports).toContain("identity");
  });

  it("clamp type/spacing scale and arch radius tokens present", () => {
    for (const token of [
      "--shape-text-display: clamp(",
      "--shape-text-title: clamp(",
      "--shape-text-lede: clamp(",
      "--shape-space-section: clamp(",
      "--shape-gutter: clamp(",
      "--shape-radius-arch:",
      "--shape-radius-card:",
      "--shape-radius-pill:",
    ]) {
      expect(css, token).toContain(token);
    }
    expect(css).toContain("font-size: var(--shape-text-display)");
    expect(css).toContain("margin-block-start: var(--shape-space-section)");
    expect(css).toContain("border-radius: var(--shape-radius-arch)");
  });

  it("container queries with media fallback, containers on sections not main", () => {
    expect(css).toContain("@supports (container-type: inline-size)");
    expect(css).toContain("container-type: inline-size");
    expect(css).toContain("@container shape (max-width:");
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain("@media (min-width: 768px) and (max-width: 1023px)");
    // Layout containment on the shell would trap fixed descendants.
    expect(bare).not.toMatch(/\.shape-shell\s*\{[^}]*container-type/);
    expect(bare).not.toMatch(/\.shape-home\s*\{[^}]*container-type/);
  });

  it("logical properties only — no physical sides in the new layer", () => {
    expect(bare).not.toMatch(
      /\b(margin|padding|border|inset)-(left|right)\b|\b(left|right)\s*:|text-align:\s*(left|right)/,
    );
    expect(bare).not.toContain("translateX");
    for (const logical of ["margin-inline", "padding-inline", "inline-size", "min-block-size"]) {
      expect(bare, logical).toContain(logical);
    }
  });

  it("world grounds consumed as 60-30-10, dark-safe support tint", () => {
    expect(css).toContain("background: var(--w-ground");
    expect(css).toContain("var(--w-soft");
    // Support tint mixes into the theme surface, never a light fill.
    expect(css).toMatch(/color-mix\([\s\S]*?var\(--chrome-surface\)\s*\)/);
    expect(css).toContain("html.dark");
  });

  it("reduced motion stills every shape transition/hover", () => {
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toContain("transition: none");
    expect(reduced).toContain("transform: none");
    expect(reduced).toContain("[data-landing-primary]");
  });

  it("no new hex, no !important — tokens only", () => {
    expect(bare).not.toMatch(/#[0-9a-f]{6}\b/i);
    expect(bare).not.toContain("!important");
  });

  it("landing and home wear the shell; vision wording in both languages", () => {
    const page = read("src/app/page.tsx");
    for (const cls of ["shape-shell", "shape-hero", "shape-doors"]) {
      expect(page, cls).toContain(cls);
    }
    // New vision, page-local copy (dicts at cap): electronic
    // invitations, companies/organisers/hall owners, QR given to
    // ushers to verify guests, hall + 3D + templates one system.
    // S2 vision copy: invitations + organizing, nothing sent for you.
    expect(page).toContain("A beautiful invitation your guests open from one link.");
    expect(page).toContain("companies, conference organisers and hall owners");
    expect(page).toContain("nothing is ever sent for you");
    expect(page).toContain("دعوة جميلة ضيوفك يفتحوها من لينك واحد.");
    expect(page).toContain("للشركات ومنظّمي المؤتمرات وأصحاب القاعات");
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("shape-shell shape-home");
    expect(home).toContain("shape-home-start");
  });
});
