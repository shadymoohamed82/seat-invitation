/**
 * Font + visual-system slice (2026-12-22 spec §4): shared UI sans is
 * Inter (EN) + IBM Plex Sans Arabic (AR), self-hosted via next/font
 * (build-time download, served from our origin — CSP font-src 'self',
 * no runtime Google request, both SIL OFL 1.1). Montserrat is deleted,
 * not layered under. Display voices stay the shipped faces
 * (Cormorant / Great Vibes / Amiri, Cairo as birthday AR display) —
 * no Fraunces/Aref/Bricolage bloat. Arabic is a connected script:
 * one blanket RTL tracking guard (Latin dir=ltr islands exempt)
 * instead of per-class whack-a-mole. 60-30-10 budgets stay tokens.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const tokens = read("src/app/tokens.css");
const globals = read("src/app/globals.css");
const identity = read("src/app/identity.css");
const layout = read("src/app/layout.tsx");
const design = read("DESIGN.md");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("fonts: Montserrat + Cairo via next/font (Identity33 boards)", () => {
  it("fonts.ts declares both faces, swap, subsets, CSS variables", () => {
    expect(existsSync(join(root, "src/app/fonts.ts"))).toBe(true);
    const fonts = read("src/app/fonts.ts");
    expect(fonts).toContain('from "next/font/google"');
    expect(fonts).toMatch(/Montserrat\(\{[^}]*variable:\s*"--font-montserrat"/s);
    expect(fonts).toMatch(/Montserrat\(\{[^}]*subsets:\s*\["latin"\]/s);
    expect(fonts).toMatch(/Cairo\(\{[^}]*variable:\s*"--font-cairo"/s);
    expect(fonts).toMatch(/Cairo\(\{[^}]*subsets:\s*\["arabic",\s*"latin"\]/s);
    expect(fonts.match(/display:\s*"swap"/g)).toHaveLength(2);
    // No runtime font CDN anywhere in the wiring.
    for (const src of [fonts, layout, globals, tokens]) {
      expect(src).not.toContain("fonts.googleapis.com");
      expect(src).not.toContain("fonts.gstatic.com");
    }
  });

  it("layout applies both font variables on <html>", () => {
    expect(layout).toContain("montserrat.variable");
    expect(layout).toContain("cairo.variable");
  });

  it("tokens wire UI stacks to the loaded faces", () => {
    expect(strip(tokens)).toMatch(/--font-sans:\s*var\(--font-montserrat\)/);
    expect(strip(tokens)).toMatch(/--font-arabic-ui:\s*var\(--font-cairo\)/);
    // Display voices unchanged (no new display downloads).
    expect(strip(tokens)).toContain('--font-serif: "Cormorant Garamond"');
    expect(strip(tokens)).toContain('--font-script: "Great Vibes"');
    expect(strip(tokens)).toMatch(/--font-arabic:\s*"Amiri"/);
    expect(globals).toContain('@import "@fontsource/cairo/700.css"');
  });

  it("per-world display tokens name each voice without new files", () => {
    const clean = strip(tokens);
    expect(clean).toMatch(/--font-display-en:\s*var\(--font-sans\)/);
    expect(clean).toMatch(/--font-display-ar:\s*var\(--font-arabic-ui\)/);
    expect(clean).toMatch(/--font-display-birthday-ar:\s*var\(--font-arabic-ui\)/);
    expect(clean).toMatch(/--font-ui-en:\s*var\(--font-sans\)/);
    expect(clean).toMatch(/--font-ui-ar:\s*var\(--font-arabic-ui\)/);
  });

  it("RTL body + chrome consume the Cairo stack", () => {
    const clean = strip(globals);
    expect(clean).toMatch(
      /html\[dir="rtl"\] body \{\s*font-family: var\(--font-arabic-ui\)/,
    );
    expect(clean).not.toMatch(/font-family: "Cairo", system-ui/);
  });
});

describe("fonts: Arabic letter-spacing rules (spec §4.1)", () => {
  it("one blanket RTL guard zeroes tracking, dir=ltr islands exempt", () => {
    const clean = strip(globals);
    expect(clean).toMatch(
      /html\[dir="rtl"\] \*:not\(\[dir="ltr"\]\):not\(\[dir="ltr"\] \*\) \{\s*letter-spacing: var\(--tracking-ar\);/,
    );
    expect(strip(tokens)).toMatch(/--tracking-ar:\s*0;/);
  });

  it("Latin eyebrow tracking survives in LTR (hierarchy by tracking, EN only)", () => {
    expect(strip(globals)).toMatch(/\.eyebrow \{[^}]*letter-spacing: 0\.28em/);
    expect(strip(identity)).toMatch(
      /html\[dir="rtl"\] h1,[^}]*letter-spacing: 0;/s,
    );
  });
});

describe("visual system: 60-30-10 budgets remain the measured ruler", () => {
  it("ground/structure/accent/brass budget tokens are intact", () => {
    const clean = strip(tokens);
    expect(clean).toContain("--budget-ground: 60%");
    expect(clean).toContain("--budget-structure: 30%");
    expect(clean).toContain("--budget-accent: 10%");
    expect(clean).toContain("--budget-accent-ops: 5%");
    expect(clean).toContain("--budget-brass: 3%");
  });

  it("DESIGN.md font section tells the shipped truth", () => {
    expect(design).toContain("Inter");
    expect(design).toContain("IBM Plex Sans Arabic");
    expect(design).not.toContain("spec UI fonts deferred");
  });
});
