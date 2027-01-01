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
 * with a gold edge. Identity33 supersedes the fill: FILLED
 * vivid lime in both themes (btn-primary class name kept for
 * call-site stability), every state AA, exactly one per
 * landing surface; gold stays the couple's seal. The shape layer is
 * adaptive (clamp scale + container queries with media fallback),
 * logical-properties only (RTL mirrors free), arch radius family,
 * measured 60-30-10 world grounds, reduced-motion still.
 */
describe("rebuild shape: filled-vivid primary, one per surface", () => {
  const globals = read("src/app/globals.css");
  const tokens = read("src/app/tokens.css"); // S9
  const btn = globals.slice(globals.indexOf("\n.btn-primary,"), globals.indexOf(".btn-primary:hover")); // Coherence36 Lane D merged rule

  it("light: vivid-ink on filled vivid lime, AA computed", () => {
    expect(btn).toContain("background: var(--cta-bg)");
    expect(tokens).toContain("--cta-bg: var(--vivid)");
    expect(tokens).not.toContain("--cta-bg: var(--brand-gold)");
    expect(btn).toContain("color: var(--cta-ink)");
    expect(tokens).toContain("--cta-ink: var(--vivid-ink)");
    expect(btn).not.toContain("background: var(--brand-ink)");
    expect(btn).not.toContain("var(--brand-ivory)");
    // Named pair --vivid-ink #0a1a05 on --vivid #c8f542.
    expect(tokens).toContain("--vivid: #c8f542");
    expect(tokens).toContain("--vivid-ink: #0a1a05");
    expect(contrast("#0a1a05", "#c8f542")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#0a1a05", "#c8f542")).toBeCloseTo(14.3, 1);
  });

  it("hover and active stay filled vivid and AA", () => {
    const hover = globals.slice(globals.indexOf(".btn-primary:hover"), globals.indexOf(".btn-primary:active"));
    expect(hover).toContain("background: var(--cta-bg-hover)");
    expect(tokens).toContain("--cta-bg-hover: var(--vivid-hover)");
    expect(tokens).not.toContain("--cta-bg-hover: var(--brand-gold-light)");
    expect(tokens).toContain("--vivid-hover: #d9ff70");
    expect(contrast("#0a1a05", "#d9ff70")).toBeGreaterThanOrEqual(4.5);
    const active = globals.slice(globals.indexOf(".btn-primary:active"), globals.indexOf(".photo-scrim"));
    expect(active).toContain("background: var(--cta-bg-active)");
    expect(tokens).toContain("--cta-bg-active: var(--vivid)");
    expect(tokens).not.toContain("--cta-bg-active: var(--gold-deep)");
    expect(contrast("#0a1a05", "#c8f542")).toBeGreaterThanOrEqual(4.5);
  });

  it("dark: same filled vivid, never a dark slab or gold fill", () => {
    // Tier 3 CTA tokens resolve to vivid in BOTH themes (light
    // :root + html.dark), so the one action never changes hue.
    expect(count(tokens, "--cta-bg: var(--vivid)")).toBeGreaterThanOrEqual(2);
    expect(count(tokens, "--cta-bg-hover: var(--vivid-hover)")).toBeGreaterThanOrEqual(2);
    expect(tokens).not.toContain("--cta-bg: var(--gold-9)");
    expect(tokens).not.toContain("--cta-bg: var(--neutral-9)");
    expect(tokens).not.toContain("--cta-bg-hover: var(--gold-10)");
    // Vivid on the night surface and its ink pair, both AA.
    expect(contrast("#c8f542", "#101d42")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#0a1a05", "#c8f542")).toBeGreaterThanOrEqual(4.5);
  });

  it("exactly one vivid primary on the landing, in the hero", () => {
    const page = read("src/app/page.tsx");
    const landing = page + read("src/components/design/TwoFaceArtefact.tsx"); // Design40 CTA in artefact
    expect(count(landing, "btn-primary")).toBe(1);
    expect(count(landing, "data-landing-primary")).toBe(1);
    expect(page.indexOf("TwoFaceArtefact")).toBeLessThan(page.indexOf("data-entrances"));
    // The bands below spend no second gold fill.
    // Simplify1: organizer band deleted; Christmas band pin remains.
    expect(count(read("src/components/design/ChristmasEdition.tsx"), "btn-primary")).toBe(0);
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
      "--shape-text-display: var(--type-display)",
      "--shape-text-title: var(--type-title)",
      "--shape-text-lede: var(--type-body)",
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
    // Product41: door-bento layer deleted outright.
    expect(bare).not.toContain(".door-bento");
    // Identity34 back-link chevron nudge + its RTL mirror:
    // every physical nudge carries its mirror.
    expect(bare).toContain('[dir="rtl"] .back-link:hover .back-link-chevron');
    expect(bare.split("translateX").length - 1).toBe(2);
    for (const logical of ["margin-inline", "padding-inline", "inline-size", "min-block-size"]) {
      expect(bare, logical).toContain(logical);
    }
  });

  it("world grounds consumed as 60-30-10, dark-safe support tint", () => {
    // S-A three-layer truth: palettes declared per world in
    // tokens.css (--world-60/30/10/soft), bridged to the
    // --w-* consumption names in identity.css, consumed in
    // globals.css world classes + landing inline vars. Pin
    // the whole chain, not one layer's slice.
    const globals = read("src/app/globals.css");
    const identity = read("src/app/identity.css");
    const tokens = read("src/app/tokens.css");
    for (const decl of ["--world-60:", "--world-30:", "--world-10:", "--world-soft:"])
      expect(tokens, decl).toContain(decl);
    expect(tokens).toContain('[data-palette="wedding"]');
    expect(tokens).toContain('[data-palette="organizer"]');
    for (const bridge of [
      "--w-ground: var(--world-60);", "--w-ink: var(--world-30);",
      "--w-accent: var(--world-10);", "--w-soft: var(--world-soft);",
    ]) expect(identity, bridge).toContain(bridge);
    expect(globals).toContain("background: var(--w-ground");
    expect(globals).toContain("background: var(--w-soft)");
    const page = read("src/app/page.tsx");
    // Product41 stronger: doors wear their world palette by
    // data-palette (tokens chain above), no inline world vars.
    for (const pal of ["wedding", "organizer", "company"])
      expect(page).toContain(`data-palette="${pal}"`);
    expect(page).not.toContain('background: "var(--world-60)"');
    // Support tint mixes into the theme surface, never a light fill.
    expect(globals).toMatch(/color-mix\(in srgb,[^;]*var\(--chrome-surface\)\)/);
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

  it("landing replaced the shape shell; home keeps it; vision wording both languages", () => {
    const page = read("src/app/page.tsx");
    // Product41 delete-first: p41 scene replaces shape layers on
    // the landing, not overlaid on them.
    for (const cls of ["shape-shell", "shape-hero", "shape-doors"]) {
      expect(page, cls).not.toContain(cls);
    }
    expect(page).toContain("p41-hero");
    // New vision, page-local copy (dicts at cap): electronic
    // invitations, companies/organisers/hall owners, QR given to
    // ushers to verify guests, hall + 3D + templates one system.
    // S2 vision copy: invitations + organizing, nothing sent for you.
    expect(page).toContain('promiseBold: "One night,"');
    expect(page).toContain('promiseThin: "from invitation to door."');
    expect(page).toContain("Guests need no account and feel the night from the first tap.");
    // Slice-2 person-named entrances superseded the vision
    // sentence: organizing door names companies/conferences/
    // halls in both languages, managed end to end, opt-in.
    // Product41: organizing door (core) + company/venue door
    // name the same truth in both languages, opt-in, no QR
    // headline (entry code or name list).
    expect(page).toContain("Weddings, parties and nights you run for others — guests, replies, seating and door under your account, each part only if you switch it on.");
    expect(page).toContain("Companies, conferences and halls — your occasions, team and rooms under one account");
    expect(page).toContain("Entry code or name list — your team on it");
    expect(page).not.toContain("QR entry code");
    expect(page).toContain("nothing is ever sent for you");
    expect(page).toContain('promiseBold: "ليلة واحدة،"');
    expect(page).toContain('promiseThin: "من الدعوة لحد الباب."');
    expect(page).toContain("الضيوف من غير حساب، ويحسّوا بالليلة من أول دوسة.");
    expect(page).toContain("شركات ومؤتمرات وقاعات — مناسباتك وفريقك وقاعاتك تحت حساب واحد");
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("shape-shell shape-home");
    expect(home).toContain("shape-home-start");
  });
});
