/**
 * Motion tokens + own patterns (transitions.dev studied, never
 * copied: durations/easings/distances/scales as tokens, success
 * check, error shake, count-badge pop — implemented
 * in our own CSS, no package, no confetti).
 * Contract: token scale by usage, transform/opacity only,
 * reduced-motion = final state visible instantly, first paint
 * never washed/blank (reveal armed-opacity defect stays fixed).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const tokens = read("src/app/tokens.css");
const css = read("src/app/globals.css");
const identity = read("src/app/identity.css");
const block = identity.slice(identity.indexOf("Motion patterns (own tokens)"));

describe("motion token scale", () => {
  it("quick/base/slow + decelerate + distance/scale tokens exist", () => {
    for (const t of [
      "--motion-quick:", "--motion-base:", "--motion-slow:",
      "--ease-decelerate:", "--ease-standard:",
      "--motion-shift-sm:", "--motion-shift:",
      "--motion-scale-pop:", "--motion-scale-in:",
    ]) expect(tokens).toContain(t);
  });
  it("quick/base alias the existing scale (one source, no drift)", () => {
    expect(tokens).toContain("--motion-quick: var(--motion-micro)");
    expect(tokens).toContain("--motion-base: var(--motion-standard)");
    expect(tokens).toContain("--ease-decelerate: var(--ease-enter)");
  });
  it("reduced motion collapses slow to the crossfade budget", () => {
    const reduced = tokens.slice(tokens.lastIndexOf("prefers-reduced-motion: reduce"));
    expect(reduced).toContain("--motion-slow: 120ms");
    expect(reduced).toContain("--motion-micro: 0ms");
  });
  it("hover/state ad-hoc durations migrated to tokens by usage", () => {
    expect(css).not.toMatch(/transition:[^;]*\b(160|180)ms/);
    expect(css).toContain("animation: seat-shake var(--motion-base)");
    expect(css).toContain("animation: stat-flash var(--motion-base)");
  });
});

describe("own motion patterns", () => {
  it("pattern block exists, transform/opacity/stroke only, no magic durations", () => {
    expect(block.length).toBeGreaterThan(400);
    expect(block).not.toMatch(/\b\d+(\.\d+)?(ms|s)\b/);
    expect(block).not.toMatch(/transition:[^;]*(width|height|margin|padding|top|left|right|bottom)/);
    expect(block.toLowerCase()).not.toContain("confetti");
  });
  it("success check draws via stroke, final state is the default", () => {
    expect(block).toContain(".motion-success-check-path");
    expect(block).toContain("stroke-dashoffset");
    // drawn state outside no-preference: reduced/no-anim = visible check
    const base = block.slice(0, block.indexOf("no-preference"));
    expect(base).toContain("stroke-dashoffset: 0");
  });
  it("error shake is origin-aware, auto-reverts, message stays", () => {
    expect(block).toContain('.chrome-danger[role="alert"]');
    expect(block).toContain("transform-origin:");
    expect(block).toContain('[dir="rtl"]');
    const shake = block.slice(block.indexOf("@keyframes motion-error-shake"));
    expect(shake).toMatch(/100% \{ transform: none; \}/);
    expect(shake.slice(0, shake.indexOf("}\n}"))).not.toContain("opacity: 0");
  });
  it("count badge pops only on change, never first paint", () => {
    expect(block).toContain('.motion-count-badge[data-changed="true"]');
    expect(block).not.toMatch(/\.motion-count-badge \{[^}]*animation:/);
    const links = read("src/components/dashboard/LinksPanel.tsx");
    expect(links).toContain("motion-count-badge");
    expect(links).toContain("data-changed");
    expect(links).toContain("useRef"); // previous count compared
  });
  it("unwired icon-swap pattern stays deleted (R14: theme toggle owns its cross-fade)", () => {
    expect(block).not.toContain(".motion-icon-swap");
    expect(identity).not.toContain("motion-icon-swap");
  });
  it("reduced motion: patterns still, final states visible", () => {
    const motionBlock = block.split("State grammar (Detail30-D)")[0];
    const reduced = motionBlock.slice(motionBlock.lastIndexOf("prefers-reduced-motion: reduce"));
    expect(reduced).toContain("animation: none");
    expect(reduced).toContain("stroke-dashoffset: 0");
    expect(reduced).not.toContain("opacity: 0");
  });
  it("saved feedback wires the check without copy change", () => {
    const states = read("src/components/dashboard/DashboardStates.tsx");
    expect(states).toContain("motion-success-check");
    expect(states).toContain("data-saved-feedback");
    // Words live in the dicts (one source, both languages exact).
    expect(states).toContain("{dict.savedFeedback}");
    expect(read("src/lib/i18n/en.ts")).toContain('savedFeedback: "Saved"');
    expect(read("src/lib/i18n/ar.ts")).toContain('savedFeedback: "اتحفظ"');
  });
  it("reveal first-paint guard not regressed", () => {
    expect(css).toContain(".ds-reveal { opacity: 1; }");
    const armed = css.indexOf(".ds-reveal.ds-armed");
    const gate = css.lastIndexOf("prefers-reduced-motion: no-preference", armed);
    expect(gate).toBeGreaterThan(-1);
    expect(armed - gate).toBeLessThan(200);
  });
});
