/**
 * Design-lead rebuild (Shady 2026-12-14 13:35): visual system v2.
 * Checks: own-art atmosphere (no external imagery), motion system
 * with reduced-motion + transform/opacity only, persona-true hues,
 * type/spacing scale tokens, doors as art panels not text rows.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("visual system v2", () => {
  it("design-system.css carries scale, rhythm, motion, reduced-motion", () => {
    const css = read("src/app/globals.css").split("former layer: design-system.css")[1].split("former layer:")[0] /* S-A: merged into globals */ + read("src/app/tokens.css"); // S9 tokens
    for (const token of [
      "--ds-display", "--ds-section", "--ds-lede",
      "--shape-space-section", "--ds-ease", "--ds-dur", // Design40: section rhythm on the shape scale
    ]) expect(css).toContain(token);
    expect(css).toContain("prefers-reduced-motion");
    // Motion budget: transform/opacity only, no layout animation.
    expect(css).not.toMatch(/transition:[^;]*(width|height|margin|padding|top|left)/);
    expect(css).not.toMatch(/@keyframes[^}]*\{[^}]*(width|height|margin):/s);
  });
  it("atmosphere art is own SVG, zero external imagery", () => {
    const src = read("src/components/design/Atmosphere.tsx");
    expect(src).toContain("<svg");
    expect(src).not.toMatch(/https?:\/\//);
    expect(src).not.toContain("<img");
    // Persona-true palettes, one per world.
    for (const p of ["weddings", "halls", "conferences", "companies"])
      expect(src).toContain(p);
  });
  it("homepage doors are art panels; hero carries atmosphere", () => {
    // Simplify1: PersonaCards deleted; photography over the
    // Atmosphere underlay now pinned on the landing hero itself.
    const cards = read("src/app/page.tsx");
    expect(cards).toContain("data-live-demo-artefact");
    expect(read("src/components/design/PersonaPhoto.tsx")).toContain("Atmosphere");
    const page = read("src/app/page.tsx");
    expect(page).toContain("p41-hero"); // Product41 hero ground
  });
  it("reveal motion is IO-driven and reduced-motion safe", () => {
    const src = read("src/components/design/Reveal.tsx");
    expect(src).toContain("IntersectionObserver");
    expect(src).toContain("prefers-reduced-motion");
  });
  it("layout loads the system after globals", () => {
    const layout = read("src/app/layout.tsx");
    // S-A: design-system rules live in globals (base+components);
    // identity loads after it.
    expect(layout.indexOf("identity.css")).toBeGreaterThan(
      layout.indexOf("globals.css"),
    );
  });
});
