/**
 * Shape S9 — visual system consolidation (behind shape).
 * One token source (src/app/tokens.css, imported first) in three
 * tiers; the seven layers keep rules only. No raw hex in app CSS
 * outside tokens, no per-page hex in src/app tsx (allowlist:
 * global-error standalone + layout themeColor metadata), one
 * card/CTA definition site, card/CTA contrast pairs >= 4.5:1.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/types";

const root = path.join(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
// S-A: three layers total; globals = base+components (former
// patch layers merged verbatim), identity = per-world identity.
const LAYERS = ["globals.css", "identity.css"];

describe("S9 token tiers", () => {
  it("tokens.css exists and layout imports it first", () => {
    const layout = read("src/app/layout.tsx");
    const imports = [...layout.matchAll(/import "\.\/([a-z-]+\.css)"/g)]
      .map((m) => m[1]);
    expect(imports[0]).toBe("tokens.css");
    expect(imports.slice(1)).toEqual(LAYERS);
  });

  it("declares Tier 1/2/3 and 12-step scales x4", () => {
    const tokens = read("src/app/tokens.css");
    for (const tier of ["Tier 1", "Tier 2", "Tier 3"])
      expect(tokens).toContain(tier);
    for (const scale of ["gold", "neutral", "burgundy", "evergreen"])
      for (let i = 1; i <= 12; i++)
        expect(tokens, `--${scale}-${i}`).toMatch(
          new RegExp(`--${scale}-${i}:\\s*#[0-9a-f]{6}`, "i"));
    for (const v of ["--card-bg", "--card-ink", "--card-radius",
      "--cta-bg", "--cta-ink", "--cta-radius", "--cta-min-h"])
      expect(tokens).toContain(`${v}:`);
  });

  it("no variable definitions or raw hex remain in the rule layers", () => {
    for (const layer of LAYERS) {
      const css = strip(read(`src/app/${layer}`));
      // Component-scoped vars set from data (venue/theme/world) are
      // the one exception: they are inputs, not token definitions.
      const defs = [...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)]
        .map((m) => m[1])
        .filter((v) => !/^--(theme|venue|world|w-|night-curtain|night-gold|accent|host-accent)/.test(v));
      expect(defs, `${layer} var defs`).toEqual([]);
      const hex = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
      // .bg-[#FAF6EF] is a Tailwind class-name selector, not a value.
      expect(hex.filter((h) => h.toLowerCase() !== "#faf6ef"),
        `${layer} raw hex`).toEqual([]);
    }
  });

  it("no per-page colour overrides in src/app tsx (allowlist named)", () => {
    const allow = new Set(["src/app/global-error.tsx", "src/app/layout.tsx"]);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".tsx") && !allow.has(p)) {
          const hex = read(p).match(/#[0-9a-fA-F]{6,8}\b/g) ?? [];
          if (hex.length) offenders.push(`${p}: ${[...new Set(hex)].join(" ")}`);
        }
      }
    };
    walk("src/app");
    expect(offenders).toEqual([]);
  });

  it("one card/CTA treatment: single definition site each", () => {
    const all = LAYERS.map((l) => strip(read(`src/app/${l}`))).join("\n");
    // Coherence36 Lane D: btn-primary+btn-primary share ONE rule.
    expect(all.match(/^\.btn-primary,\n\.btn-primary \{/gm) ?? []).toHaveLength(1);
    for (const cls of ["card-admin", "card-live"]) {
      const sites = all.match(new RegExp(`^\\.${cls} \\{`, "gm")) ?? [];
      expect(sites.length, `.${cls} base sites`).toBe(1);
    }
    expect(all).toContain("background: var(--cta-bg)");
    expect(all).toContain("background: var(--card-bg)");
    expect(all).toContain("border-radius: var(--card-radius)");
  });

  it("card/CTA contrast pairs hold 4.5:1 (named ratios)", () => {
    const pairs: [string, string, string][] = [
      ["cta ink on cta bg (light)", "#2a1d13", "#c9a227"],
      ["cta ink on cta hover (light)", "#2a1d13", "#d9b84a"],
      ["cta ink on cta bg (dark)", "#2a1d13", "#cfaf42"],
      ["card ink on card bg (light)", "#2a1d13", "#fffdf8"],
      ["card ink on card bg (dark)", "#f5eedd", "#241d16"],
      ["live card ink on night", "#faf6ef", "#171310"],
    ];
    for (const [name, fg, bg] of pairs)
      expect(contrastRatio(fg, bg), name).toBeGreaterThanOrEqual(4.5);
  });

  it("tailwind colours resolve through tokens, not hex dupes", () => {
    const tw = read("tailwind.config.ts");
    expect(tw).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(tw).toContain("var(--brand-paper)");
  });
});
