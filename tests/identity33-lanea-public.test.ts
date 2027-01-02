/**
 * Identity33 Lane A — one identity foundation/public.
 * Approved boards 2026-12-30: vivid lime action everywhere,
 * sky/cloud light + deep-night dark, Montserrat/Cairo, one
 * public header (theme placement) + footer, honest error state.
 * Content rules adopted: NN/g error formula (what + remedy,
 * blameless), GOV.UK front-loaded plain headings, one h1.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const tokens = read("src/app/tokens.css");
const globals = read("src/app/globals.css");

function lum(hex: string): number {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("one identity tokens", () => {
  it("vivid lime is the one action (btn-primary, btn-primary deprecated alias)", () => {
    expect(tokens).toContain("--vivid: #c8f542");
    expect(tokens).toContain("--cta-bg: var(--vivid)");
    expect(tokens).not.toContain("--cta-bg: var(--brand-gold)");
    expect(globals).toMatch(/\.btn-primary,\n\.btn-primary \{[^}]*border-radius: var\(--radius-pill\)/); // Coherence36 Lane D one primary rule
    expect(contrast("#0a1a05", "#c8f542")).toBeGreaterThanOrEqual(4.5);
  });
  it("cloud light / deep-night dark chrome, AA ink pairs", () => {
    expect(tokens).toContain("--chrome-bg: #f4ecdc");
    expect(tokens).toContain("--chrome-bg: #0a1712");
    expect(tokens).toContain("--chrome-accent-solid: #c8f542");
    expect(contrast("#1c2b1f", "#f4ecdc")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#47657c", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#f2ecd9", "#0a1712")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#a9bde6", "#1d3170")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#c8f542", "#101d42")).toBeGreaterThanOrEqual(4.5);
  });
  it("Montserrat EN / Cairo AR display+UI; script names survive", () => {
    const fonts = read("src/app/fonts.ts");
    expect(fonts).toContain("Montserrat");
    expect(fonts).toContain("Cairo");
    expect(tokens).toContain("--font-display-en: var(--font-sans)");
    expect(tokens).toContain("--font-script:");
  });
  it("theme-color + favicon + OG carry the identity", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('"#f4ecdc"');
    expect(layout).toContain('"#0a1712"');
    expect(layout).not.toContain("#0d231a");
    const fav = read("public/favicon.svg");
    expect(fav).toContain("#0B1740");
    expect(fav).toContain("#C8F542");
    const og = read("src/lib/shared/og-card.ts");
    expect(og).toContain('ground: "#0B1740"');
    expect(og).toContain('fill="#C8F542"');
  });
});

describe("one public chrome", () => {
  it("theme has one placement: the public header", () => {
    expect(read("src/components/design/PublicHeader.tsx")).toContain("<ThemeToggle />");
    for (const p of ["src/app/page.tsx", "src/app/templates/page.tsx", "src/app/pricing/page.tsx"]) {
      expect(read(p), p).not.toContain("<ThemeToggle");
    }
  });
  it("trust + sample + docs use the public header, not copies/spine/forced-dark", () => {
    expect(read("src/components/trust/TrustChrome.tsx")).toContain("<PublicHeader");
    const sample = read("src/app/templates/sample/[key]/page.tsx");
    // Design40: sample art owns the screen; one slim bar, no
    // public header/footer chrome above the invitation.
    expect(sample).not.toContain("<PublicHeader");
    expect(sample).not.toContain("HostHeader");
    expect(sample).not.toContain("<PublicFooter");
    const docs = read("src/app/docs/page.tsx");
    expect(docs).toContain("<PublicHeader");
    expect(docs + read("src/app/docs/DocsReference.tsx")).not.toContain('forceDarkModeState: "dark"');
    expect(read("src/app/docs/DocsReference.tsx")).toContain("resolvedTheme");
  });
  it("solutions routes have content-shaped loading", () => {
    for (const p of [
      "src/app/solutions/loading.tsx",
      "src/app/solutions/[slug]/loading.tsx",
      "src/app/solutions/egypt/loading.tsx",
      "src/app/solutions/egypt/[occasion]/loading.tsx",
    ]) expect(read(p), p).toContain("RouteSkeleton");
  });
});

describe("honest states, one voice", () => {
  it("error is cloud/night (no evergreen), what + remedy + retry", () => {
    const err = read("src/app/error.tsx");
    expect(err).not.toContain("evergreen");
    expect(err).not.toContain("xmas");
    expect(err).toContain("dict.errorWhy");
    expect(err).toContain("dict.errorNext");
    expect(err).toContain("btn-primary");
    const global = read("src/app/global-error.tsx");
    expect(global).toContain("#c8f542");
    expect(global).not.toContain("#153222");
  });
  it("arch mark is arch + vivid seat-dot", () => {
    const mark = read("src/components/design/ArchMark.tsx");
    expect(mark).toContain('fill="var(--vivid)"');
    expect(mark).not.toContain("15.7 7");
  });
});
