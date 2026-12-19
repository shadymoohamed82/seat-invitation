/**
 * Design-token contract — the CI check that FAILS on contrast
 * regression (premium round, guide takeaway 2: Style Dictionary's
 * build-time contrast check, run here as vitest so it runs in CI
 * with no workflow-file change).
 *
 * What it walks:
 * 1. Every semantic pair in src/lib/design-tokens.ts — the real
 *    WCAG 2.2 ratio, computed by lib/types.ts contrastRatio — and
 *    FAILS if any pair drops under its own bar (4.5:1 normal text,
 *    3:1 large text / UI).
 * 2. The 12-step scales themselves: 12 steps, valid #RRGGBB, jobs
 *    in luminance order where the scale promises it.
 * 3. CSS parity: src/app/tokens.css :root must carry the light
 *    scales and html.dark the dark scales, value for value — the
 *    stylesheet can never drift from the token source.
 * 4. Every pair's CSS variables must resolve to the pair's exact
 *    colours (light pairs in :root, dark pairs in :root + html.dark
 *    merged, i.e. the real cascade).
 * 5. The organizer brand accent (D5): the default accent passes
 *    all three accent pairs; the full accent check is STRICTER than
 *    the save-time gate alone (a mid gold passes the gate and still
 *    fails as a fill).
 * 6. Every built-in venue theme, light and dark-derived: the pairs
 *    the product actually renders.
 * 7. The Step 8 live/admin card pairs, by name.
 * 8. KNOWN_CONTRAST_GAPS: measured failures are pinned — the test
 *    asserts each gap is still exactly what is recorded, so a gap
 *    can only close by deleting its entry AND adding the fixed pair.
 *
 * FAIL-BEFORE PROOF (in-test, no file edits needed): the "checker
 * catches a weakened pair" cases below assert checkPair returns
 * fail for a deliberately weakened pair — the same checker the real
 * pairs go through. A manual weaken-and-revert run was also done
 * during authoring (gold-text-on-light weakened to #C9A227 on
 * paper: the suite failed on that pair; reverted green — see the
 * premium-round report).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BURGUNDY_DARK,
  CHROME_CSS_VARS,
  CHROME_DARK,
  CHROME_LIGHT,
  CHROME_PAIRS,
  BURGUNDY_LIGHT,
  GOLD_DARK,
  GOLD_LIGHT,
  KNOWN_CONTRAST_GAPS,
  NEUTRAL_DARK,
  NEUTRAL_LIGHT,
  SEMANTIC_PAIRS,
  accentPairPasses,
  accentPairs,
  checkAllPairs,
  checkPair,
  isHex6,
  scaleLuminances,
  scaleSteps,
  scaleToCssVars,
  venueThemePairs,
  type TwelveStepScale,
} from "@/lib/design-tokens";
import { accentPassesContrast } from "@/features/organizer";
import { contrastRatio, toDarkTheme } from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";

/* ---------------- tokens.css parsing (S9: single token source) ---------------- */

const css = fs.readFileSync(
  path.join(__dirname, "..", "src", "app", "tokens.css"),
  "utf8",
);
// Strip block comments first: the header comments name hex values
// (and the :root comment names variable names) that must not parse
// as definitions.
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

function parseVars(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out[m[1].toLowerCase()] = m[2].trim().toLowerCase();
  }
  return out;
}

const rootBlock = cssNoComments.match(/:root\s*\{([^{}]*)\}/);
if (!rootBlock) throw new Error("tokens.css has no :root block");
const rootVars = parseVars(rootBlock[1]);

const darkVars: Record<string, string> = {};
for (const m of cssNoComments.matchAll(/html\.dark\s*\{([^{}]*)\}/g)) {
  Object.assign(darkVars, parseVars(m[1]));
}
// The real cascade: dark = :root values overridden by html.dark.
const darkResolved: Record<string, string> = { ...rootVars, ...darkVars };

const norm = (hex: string) => hex.trim().toLowerCase();

/* ---------------- scales ---------------- */

const SCALES: {
  name: string;
  scale: TwelveStepScale;
  cssPrefix: "--gold" | "--neutral" | "--burgundy";
  light: boolean;
}[] = [
  { name: "gold light", scale: GOLD_LIGHT, cssPrefix: "--gold", light: true },
  { name: "gold dark", scale: GOLD_DARK, cssPrefix: "--gold", light: false },
  { name: "neutral light", scale: NEUTRAL_LIGHT, cssPrefix: "--neutral", light: true },
  { name: "neutral dark", scale: NEUTRAL_DARK, cssPrefix: "--neutral", light: false },
  { name: "burgundy light", scale: BURGUNDY_LIGHT, cssPrefix: "--burgundy", light: true },
  { name: "burgundy dark", scale: BURGUNDY_DARK, cssPrefix: "--burgundy", light: false },
];

describe("design-token contract — scales", () => {
  it.each(SCALES)("$name has 12 steps, all #RRGGBB", ({ scale }) => {
    const steps = scaleSteps(scale);
    expect(steps).toHaveLength(12);
    for (const h of steps) expect(isHex6(h), `${h} is not #RRGGBB`).toBe(true);
  });

  it("gold light falls monotonically (1 lightest → 12 darkest)", () => {
    const lums = scaleLuminances(GOLD_LIGHT);
    for (let i = 1; i < lums.length; i++) {
      expect(lums[i]).toBeLessThanOrEqual(lums[i - 1] + 1e-9);
    }
  });

  it("gold dark rises monotonically (1 darkest → 12 lightest)", () => {
    const lums = scaleLuminances(GOLD_DARK);
    for (let i = 1; i < lums.length; i++) {
      expect(lums[i]).toBeGreaterThanOrEqual(lums[i - 1] - 1e-9);
    }
  });

  it("burgundy dark rises monotonically", () => {
    const lums = scaleLuminances(BURGUNDY_DARK);
    for (let i = 1; i < lums.length; i++) {
      expect(lums[i]).toBeGreaterThanOrEqual(lums[i - 1] - 1e-9);
    }
  });

  it("burgundy light steps 1–10 fall monotonically (11–12 are text steps, not luminance steps)", () => {
    const lums = scaleLuminances(BURGUNDY_LIGHT).slice(0, 10);
    for (let i = 1; i < lums.length; i++) {
      expect(lums[i]).toBeLessThanOrEqual(lums[i - 1] + 1e-9);
    }
  });

  it("neutral light steps 1–2 and 4–8 fall monotonically (step 3 is the surface, lighter than the page by design)", () => {
    const lums = scaleLuminances(NEUTRAL_LIGHT);
    expect(lums[1]).toBeLessThan(lums[0]);
    for (let i = 5; i <= 8; i++) {
      expect(lums[i - 1]).toBeLessThanOrEqual(lums[i - 2] + 1e-9);
    }
  });

  it("neutral dark steps 1–8 rise monotonically (9–10 are the ink-button solids, 11–12 the text steps)", () => {
    const lums = scaleLuminances(NEUTRAL_DARK).slice(0, 8);
    for (let i = 1; i < lums.length; i++) {
      expect(lums[i]).toBeGreaterThanOrEqual(lums[i - 1] - 1e-9);
    }
  });

  it("gold step 11 light is the fragile value: it passes, by 0.05 — never brighten it", () => {
    expect(contrastRatio(GOLD_LIGHT[11], NEUTRAL_LIGHT[1])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(GOLD_LIGHT[11], NEUTRAL_LIGHT[1])).toBeLessThan(4.7);
  });
});

/* ---------------- CSS parity ---------------- */

describe("design-token contract — tokens.css mirrors the token source", () => {
  it.each(SCALES)(
    "$name scale equals the CSS variables ($cssPrefix-1…12)",
    ({ scale, cssPrefix, light }) => {
      const expected = scaleToCssVars(cssPrefix, scale);
      const vars = light ? rootVars : darkVars;
      for (const [name, hex] of Object.entries(expected)) {
        expect(
          vars[name],
          `${name}: CSS ${vars[name]} ≠ token ${hex}`,
        ).toBe(norm(hex));
      }
    },
  );

  it("semantic pair variables resolve to the token values", () => {
    const expectedLight: Record<string, string> = {
      "--gold-text": "#8a6d1b",
      "--gold-eyebrow": "#6e5613",
      "--gold-deep": "#b08d3c",
      "--ink-on-gold": "#2a1d13",
      "--ivory-on-burgundy": "#fff8ec",
      "--danger": "#b3261e",
      "--danger-deep": "#8a1a2d",
      "--danger-bg": "#fdf0f0",
      "--amber-text": "#92400e",
      "--amber-on-night": "#fcd34d",
      "--ticket-bg": "#ffffff",
      "--ticket-ink": "#2a1d13",
      "--night": "#171310",
      "--night-surface": "#241d16",
      "--gold-hairline": "#c9a22744",
      "--gold-hairline-strong": "#c9a22766",
      "--gold-hairline-solid": "#c9a22788",
      "--whatsapp-green": "#25d366",
      "--ink-on-whatsapp": "#2a1d13",
    };
    for (const [name, hex] of Object.entries(expectedLight)) {
      expect(rootVars[name], `${name} in :root`).toBe(hex);
    }
    const expectedDark: Record<string, string> = {
      "--gold-text": "#e7c873",
      "--gold-eyebrow": "#e7c873",
      "--danger": "#fca5a5",
      "--amber-text": "#fcd34d",
    };
    for (const [name, hex] of Object.entries(expectedDark)) {
      expect(darkVars[name], `${name} under html.dark`).toBe(hex);
    }
    // Brand aliases are unchanged (the older pin in
    // tests/design-tokens.test.ts also covers .btn-gold's use).
    for (const [name, hex] of Object.entries({
      "--brand-gold": "#c9a227",
      "--brand-gold-light": "#d9b84a",
      "--brand-gold-deep": "#8a6d1b",
      "--brand-ink": "#2a1d13",
      "--brand-ivory": "#f5eedd",
      "--brand-paper": "#faf6ef",
    })) {
      expect(rootVars[name], `${name} alias`).toBe(hex);
    }
  });

  it("no rule body in any app layer uses a raw hex colour (S9: literals live only in tokens.css)", () => {
    // Stronger than the pre-S9 globals-only scan: every layer.
    // The only allowed leftover is the .bg-[#FAF6EF] selector in
    // globals.css (a Tailwind class name, not a value).
    for (const layer of ["globals.css", "night-unfolds.css",
      "design-system.css", "identity.css", "frame-unify.css",
      "screens-depth.css", "shape-system.css"]) {
      const layerCss = fs.readFileSync(
        path.join(__dirname, "..", "src", "app", layer), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      const leftovers = layerCss.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
      const disallowed = leftovers.filter(
        (h) => h.toLowerCase() !== "#faf6ef");
      expect(disallowed, layer).toEqual([]);
    }
  });
});

/* ---------------- semantic pairs ---------------- */

describe("design-token contract — every semantic pair holds its bar", () => {
  const checked = checkAllPairs();
  it.each(checked)(
    "$id: $fg on $bg ≥ $minRatio:1 ($kind, $theme)",
    (pair) => {
      expect(
        pair.ratio,
        `${pair.id} (${pair.usage}): ${pair.fg} on ${pair.bg} = ${pair.ratio.toFixed(2)}:1, needs ${pair.minRatio}:1`,
      ).toBeGreaterThanOrEqual(pair.minRatio);
      expect(pair.pass).toBe(true);
    },
  );

  it("every pair's CSS variables resolve to the pair's exact colours", () => {
    for (const p of SEMANTIC_PAIRS) {
      const vars = p.theme === "light" ? rootVars : darkResolved;
      const [fgVar, bgVar] = p.css;
      expect(vars[fgVar], `${p.id} fg ${fgVar}`).toBeDefined();
      expect(vars[bgVar], `${p.id} bg ${bgVar}`).toBeDefined();
      expect(norm(vars[fgVar]), `${p.id}: ${fgVar} resolves to ${vars[fgVar]}, pair fg is ${p.fg}`).toBe(norm(p.fg));
      expect(norm(vars[bgVar]), `${p.id}: ${bgVar} resolves to ${vars[bgVar]}, pair bg is ${p.bg}`).toBe(norm(p.bg));
    }
  });

  it("the checker FAILS on a deliberately weakened pair (fail-before proof)", () => {
    // Gold as body text on a light background — the exact violation
    // the audit found in components (2.25:1). The same checker the
    // real pairs go through must call this a failure.
    const weakened = checkPair({ fg: "#C9A227", bg: "#FFFFFF", minRatio: 4.5 });
    expect(weakened.ratio).toBeCloseTo(2.42, 1);
    expect(weakened.pass).toBe(false);
    // And a weakened version of a real pair: white text on gold.
    const whiteOnGold = checkPair({ fg: "#FFFFFF", bg: "#C9A227", minRatio: 4.5 });
    expect(whiteOnGold.pass).toBe(false);
    // While the real pair still passes — the checker is not just
    // failing everything.
    const real = checkPair({ fg: "#2A1D13", bg: "#C9A227", minRatio: 4.5 });
    expect(real.pass).toBe(true);
  });
});

/* ---------------- Step 8 live/admin cards, by name ---------------- */

describe("design-token contract — Step 8 live/admin card pairs", () => {
  it("live card: ivory body on the night, amber status on the night", () => {
    expect(contrastRatio("#FAF6EF", "#171310")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FCD34D", "#171310")).toBeGreaterThanOrEqual(4.5);
  });
  it("admin card: ink on paper in light mode, ivory on the dark surface in dark mode", () => {
    expect(contrastRatio("#2A1D13", "#FAF6EF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#F5EEDD", "#241D16")).toBeGreaterThanOrEqual(4.5);
  });
});

/* ---------------- organizer brand accent (D5) ---------------- */

describe("design-token contract — organizer brand accent (D5)", () => {
  it("the default accent passes all three accent pairs", () => {
    const d = accentPairs("#C9A227");
    expect(d.onBlack).toBeGreaterThanOrEqual(4.5);
    expect(d.onNight).toBeGreaterThanOrEqual(4.5);
    expect(d.inkOnAccent).toBeGreaterThanOrEqual(4.5);
    expect(d.pass).toBe(true);
    expect(accentPairPasses("#C9A227")).toBe(true);
  });

  it("the Metropolitan gold also passes", () => {
    expect(accentPairPasses("#D4AF37")).toBe(true);
  });

  it("dark accents fail the gate — and the gate is the same one enforced at save time", () => {
    expect(accentPassesContrast("#1F4E5F")).toBe(false);
    expect(accentPairPasses("#1F4E5F")).toBe(false);
    expect(accentPassesContrast("#0E7C7B")).toBe(false);
    expect(accentPairPasses("#0E7C7B")).toBe(false);
  });

  it("the full accent check is STRICTER than the save-time gate alone", () => {
    // #96802F passes the D5 gate (5.43:1 on black) but fails as a
    // solid fill with dark ink (4.23:1) — so it must NOT be accepted
    // as a usable accent even though the gate alone would take it.
    expect(accentPassesContrast("#96802F")).toBe(true);
    expect(accentPairs("#96802F").inkOnAccent).toBeLessThan(4.5);
    expect(accentPairPasses("#96802F")).toBe(false);
  });
});

/* ---------------- venue themes ---------------- */

describe("design-token contract — every venue theme holds its pairs", () => {
  for (const venue of DEFAULT_VENUES) {
    describe(venue.id, () => {
      it("light: ink on bg, muted on surface, ink on gold, ivory on burgundy", () => {
        for (const p of venueThemePairs(venue.theme)) {
          expect(
            contrastRatio(p.fg, p.bg),
            `${venue.id} light ${p.id}: ${p.fg} on ${p.bg}`,
          ).toBeGreaterThanOrEqual(p.minRatio);
        }
      });
      it("dark: ink on bg, muted on surface, ink on gold", () => {
        const dark = toDarkTheme(venue.theme);
        for (const p of venueThemePairs(dark)) {
          if (p.id === "ivory-on-burgundy") continue; // pinned below
          expect(
            contrastRatio(p.fg, p.bg),
            `${venue.id} dark ${p.id}: ${p.fg} on ${p.bg}`,
          ).toBeGreaterThanOrEqual(p.minRatio);
        }
      });
      it("dark: ivory on burgundy holds the 3:1 large-text bar everywhere, and 4.5:1 except the known gap", () => {
        const dark = toDarkTheme(venue.theme);
        const ratio = contrastRatio("#FFF8EC", dark.burgundy);
        expect(ratio).toBeGreaterThanOrEqual(3);
        if (venue.theme.burgundy === "#6D1A2D") {
          expect(ratio).toBeGreaterThanOrEqual(4.5);
        }
      });
    });
  }
});

/* ---------------- known gaps (pinned, not silent) ---------------- */

describe("design-token contract — known contrast gaps are named and measured", () => {
  it.each(KNOWN_CONTRAST_GAPS)(
    "$id is still a gap at the recorded ratio ($measuredRatio:1)",
    (gap) => {
      const ratio = contrastRatio(gap.fg, gap.bg);
      expect(ratio).toBeCloseTo(gap.measuredRatio, 1);
      expect(ratio).toBeLessThan(4.5);
    },
  );
});

/* ---------------- WhatsApp invite button (Shady-approved fix) ---------------- */
/* The white-on-green gap (1.98:1) closed by darkening ONLY the label:
 * same WhatsApp green, dark ink #2A1D13, measured 8.25:1. The gap
 * entry was deleted from KNOWN_CONTRAST_GAPS and the fixed pair
 * added to SEMANTIC_PAIRS — this describe pins the fix itself, so
 * a future change to the button colour fails here first. */

describe("design-token contract — WhatsApp invite button", () => {
  it("dark ink on WhatsApp green passes 4.5:1 (measured 8.25:1); white on the same green fails (1.98:1)", () => {
    const fixed = checkPair({ fg: "#2A1D13", bg: "#25D366", minRatio: 4.5 });
    expect(fixed.ratio).toBeCloseTo(8.25, 1);
    expect(fixed.pass).toBe(true);
    const old = checkPair({ fg: "#FFFFFF", bg: "#25D366", minRatio: 4.5 });
    expect(old.ratio).toBeCloseTo(1.98, 1);
    expect(old.pass).toBe(false);
  });

  it("the ink-on-whatsapp-green pair is in the contract and its CSS variables resolve", () => {
    const pair = SEMANTIC_PAIRS.find((p) => p.id === "ink-on-whatsapp-green");
    expect(pair).toBeDefined();
    expect(checkPair(pair!).pass).toBe(true);
    expect(norm(rootVars["--ink-on-whatsapp"])).toBe(norm(pair!.fg));
    expect(norm(rootVars["--whatsapp-green"])).toBe(norm(pair!.bg));
    // Fixed anchors: the same green and ink in dark mode too.
    expect(norm(darkResolved["--ink-on-whatsapp"])).toBe(norm(pair!.fg));
    expect(norm(darkResolved["--whatsapp-green"])).toBe(norm(pair!.bg));
  });

  it("the gap entry is gone — no white-on-whatsapp-green gap remains", () => {
    expect(
      KNOWN_CONTRAST_GAPS.map((g) => g.id),
    ).not.toContain("white-on-whatsapp-green");
  });
});

/* ---------------- chrome roles (R2-1) ---------------- */
describe("chrome tokens — premium light/dark, contrast-gated", () => {
  it.each(CHROME_PAIRS)("$id ≥ $minRatio:1 ($kind, $theme)", (pair) => {
    expect(checkPair(pair).ratio, `${pair.id} ${pair.fg} on ${pair.bg}`).toBeGreaterThanOrEqual(pair.minRatio);
    const vars = pair.theme === "light" ? rootVars : darkResolved;
    expect(norm(vars[pair.css[0]])).toBe(norm(pair.fg));
    expect(norm(vars[pair.css[1]])).toBe(norm(pair.bg));
  });
  it("tokens.css mirrors every chrome var in both modes", () => {
    for (const [role, name] of Object.entries(CHROME_CSS_VARS)) {
      expect(rootVars[name], `${name} light`).toBe(norm(CHROME_LIGHT[role as keyof typeof CHROME_LIGHT]));
      expect(darkVars[name], `${name} dark`).toBe(norm(CHROME_DARK[role as keyof typeof CHROME_DARK]));
    }
  });
  it("gold solid is never body text on light chrome (fill/border only)", () => {
    expect(contrastRatio(CHROME_LIGHT.accentSolid, CHROME_LIGHT.bg)).toBeLessThan(3);
    expect(contrastRatio(CHROME_LIGHT.accent, CHROME_LIGHT.bg)).toBeGreaterThanOrEqual(4.5);
    const globalsCss = fs.readFileSync(path.join(__dirname, "..", "src", "app", "globals.css"), "utf8");
    const solid = globalsCss.match(/\.chrome-accent-solid\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(solid).toContain("background-color: var(--chrome-accent-solid)");
    expect(solid).toContain("color: var(--chrome-on-accent)");
  });
  it("migrated chrome surfaces carry no opacity-as-text or raw gold hex", () => {
    for (const f of ["src/components/HostHeader.tsx", "src/app/home/page.tsx"]) {
      const code = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
      expect(code, f).not.toMatch(/opacity-(60|70|75|80)\b/);
      expect(code, f).not.toMatch(/#C9A227/i);
    }
    const ui = fs.readFileSync(path.join(__dirname, "..", "src/components/ui.tsx"), "utf8");
    // disabled:opacity-50 (state) and opacity-0 (mount placeholder) are not text roles.
    expect(ui).not.toMatch(/(?<!disabled:)opacity-(60|70|75|80)\b/);
    expect(ui).not.toMatch(/bg-white|text-red-|bg-red-/);
  });
  it("card-admin is chrome-tokenised; its html.dark patch is deleted", () => {
    const globalsCss = fs.readFileSync(path.join(__dirname, "..", "src", "app", "globals.css"), "utf8");
    expect(globalsCss).not.toMatch(/html\.dark \.card-admin/);
    const card = globalsCss.match(/\.card-admin\s*\{([^}]*)\}/)?.[1] ?? "";
    // S9 Tier 3: card tokens resolve to the chrome pair in tokens.css.
    expect(card).toContain("var(--card-bg)");
    expect(card).toContain("var(--card-ink)");
    expect(cssNoComments).toContain("--card-bg: var(--chrome-surface)");
    expect(cssNoComments).toContain("--card-ink: var(--chrome-ink)");
  });
});
