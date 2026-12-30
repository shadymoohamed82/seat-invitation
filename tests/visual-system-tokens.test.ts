/**
 * Visual-system tokens (2026-12-22 spec §2-§8, slice C): brass is a
 * rationed material (<=3%), accent budgets are tokens not vibes,
 * Arabic type rules live in tokens, motion has one duration/easing
 * scale with a reduced-motion collapse, radius/elevation is a closed
 * set, and rule layers carry no raw colour (hex or rgb) at all.
 * Builds on S-A (tests/shape-sa-tokens): three layers, per-world
 * palettes — this file gates the gaps S-A left open.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const tokens = read("src/app/tokens.css");
const globals = read("src/app/globals.css");
const identity = read("src/app/identity.css");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function token(name: string): string {
  const m = strip(tokens).match(new RegExp(`${name}:\\s*([^;]+);`));
  expect(m, name).toBeTruthy();
  return m![1].trim();
}

describe("visual system: brass material + accent budgets (spec §2.2-2.3)", () => {
  it("budgets are tokens: 60/30/10, ops accent 5%, brass 3%", () => {
    expect(token("--budget-ground")).toBe("60%");
    expect(token("--budget-structure")).toBe("30%");
    expect(token("--budget-accent")).toBe("10%");
    expect(token("--budget-accent-ops")).toBe("5%");
    expect(token("--budget-brass")).toBe("3%");
  });

  it("brass-ink is AA body text on paper and ivory; decorative brass is graphic-only", () => {
    const brassInk = token("--brass-ink");
    expect(brassInk).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(brassInk, "#faf6ef")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(brassInk, "#f5eedd")).toBeGreaterThanOrEqual(4.5);
    // Decorative brass never carries body text on light ground: it
    // only clears the 3:1 graphic bar there, and clears AA on night.
    const brass = token("--brass");
    expect(contrast(brass, "#faf6ef")).toBeGreaterThanOrEqual(3);
    expect(contrast(brass, "#171310")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("--brass-on-night"), "#171310")).toBeGreaterThanOrEqual(4.5);
  });

  it("no gold gradient anywhere: foil gradient token and uses are gone", () => {
    for (const [name, css] of [["tokens", tokens], ["globals", globals], ["identity", identity]] as const) {
      expect(strip(css), name).not.toContain("--foil-gradient");
    }
  });

  it("semantic role aliases resolve through chrome tokens (spec §2.1)", () => {
    expect(token("--ground")).toBe("var(--chrome-bg)");
    expect(token("--surface")).toBe("var(--chrome-surface)");
    expect(token("--ink")).toBe("var(--chrome-ink)");
    expect(token("--ink-muted")).toBe("var(--chrome-ink-2)");
    expect(token("--line")).toBe("var(--chrome-line)");
    expect(token("--accent")).toBe("var(--chrome-accent-strong)");
    expect(token("--success")).toBe("var(--chrome-success)");
    expect(token("--warning")).toBe("var(--chrome-warning)");
    expect(token("--focus")).toBe("var(--chrome-focus)");
  });
});

describe("visual system: Arabic type rules in tokens (spec §4.1)", () => {
  it("Arabic scale/leading/tracking tokens carry the spec values", () => {
    expect(token("--type-ar-scale")).toBe("1.1");
    expect(token("--leading-ar-body")).toBe("1.75");
    expect(token("--leading-ar-heading")).toBe("1.25");
    expect(token("--leading-body")).toBe("1.55");
    expect(token("--tracking-ar")).toBe("0");
  });

  it("RTL body consumes the Arabic leading + tracking tokens", () => {
    expect(identity).toContain("line-height: var(--leading-ar-body)");
    expect(identity).toContain("letter-spacing: var(--tracking-ar)");
  });

  it("every letterspaced class is neutralised under RTL", () => {
    // Selectors that set letter-spacing in the rule layers must have
    // an html[dir=rtl] (or [dir=rtl]) zeroing rule beside them.
    for (const sel of [".night-viz-centre-label", ".world-panel-num", ".landing-secondary-cta"]) {
      const css = globals + identity;
      const escaped = sel.replace(".", "\\.");
      expect(css, sel).toMatch(new RegExp(`\\[dir="rtl"\\][^{]*${escaped}[^{]*\\{[^}]*letter-spacing:\\s*0`));
    }
  });
});

describe("visual system: motion tokens (spec §7)", () => {
  it("one duration + easing scale, staged moment capped at 900ms", () => {
    expect(token("--motion-micro")).toBe("120ms");
    expect(token("--motion-standard")).toBe("200ms");
    expect(token("--motion-enter")).toBe("280ms");
    expect(token("--motion-exit")).toBe("180ms");
    expect(token("--motion-staged")).toBe("900ms");
    expect(token("--ease-enter")).toBe("cubic-bezier(0.16, 1, 0.3, 1)");
    expect(token("--ease-exit")).toBe("cubic-bezier(0.5, 0, 0.75, 0)");
    expect(token("--ease-standard")).toBe("cubic-bezier(0.2, 0, 0, 1)");
  });

  it("reduced motion collapses staged/enter motion to a 120ms crossfade budget", () => {
    const block = strip(tokens).match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);
    expect(block).toBeTruthy();
    expect(block![1]).toContain("--motion-staged: 120ms");
    expect(block![1]).toContain("--motion-enter: 120ms");
  });
});

describe("visual system: radius / elevation / touch discipline (spec §5)", () => {
  it("closed radius + elevation + touch token set", () => {
    expect(token("--radius-control")).toBe("18px"); // Identity33 pill/soft controls
    expect(token("--radius-guest-control")).toBe("18px");
    expect(token("--radius-surface")).toBe("26px"); // board radius 26-36
    expect(token("--radius-sheet")).toBe("32px");
    expect(token("--elev-0")).toBe("none");
    expect(token("--elev-1")).toBe("none");
    expect(token("--elev-2")).toContain("0 8px 24px");
    expect(token("--touch-min")).toBe("44px");
    expect(token("--touch-door")).toBe("56px");
    expect(token("--focus-width")).toBe("2px");
    expect(token("--focus-offset")).toBe("2px");
  });
});

describe("visual system: no raw colour in rule layers (spec §2.1)", () => {
  it("globals + identity carry no raw hex and no raw rgb()/rgba()", () => {
    for (const [name, css] of [["globals", globals], ["identity", identity]] as const) {
      const clean = strip(css).split(String.raw`.bg-\[\#FAF6EF\]`).join(".bg-arbitrary");
      expect(clean.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], `${name} hex`).toEqual([]);
      expect(clean.match(/rgba?\([^)]*\)/g) ?? [], `${name} rgb`).toEqual([]);
    }
  });

  it("no glassmorphism: backdrop blur never appears as a panel treatment", () => {
    for (const css of [globals, identity]) {
      expect(strip(css)).not.toMatch(/backdrop-filter:\s*(?!none\b)[a-z]/);
    }
  });
});
