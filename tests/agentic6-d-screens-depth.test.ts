import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/app/globals.css");
const slice = css.slice(css.indexOf("Agentic6 slice D")).split("former layer:")[0]; // S-A bound

describe("agentic6-d screens depth: solutions", () => {
  it("tokens only, logical properties, no specificity war", () => {
    expect(slice).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(slice).not.toContain("!important");
    expect(slice).not.toMatch(/(margin|padding|border|inset)-(left|right)\s*:/);
    expect(slice).not.toMatch(/text-align:\s*(left|right)/);
    expect(slice).not.toContain("html.dark");
    expect(slice).toContain('html[dir="rtl"] .solution-world-card h2');
    expect(slice.split("\n").length).toBeLessThanOrEqual(600); // S-A: section cap, globals is the merged base layer
  });

  it("foil is a thread/chip ring, never a fill; one gold only on world page", () => {
    expect(slice).not.toMatch(/background:\s*var\(--foil/);
    expect(slice).toMatch(/\.solution-world-card::before,[\s\S]*?height: 2px;[\s\S]*?background: var\(--depth-hairline\)/);
    expect(slice).toMatch(/\.solution-step-num \{[^}]*border: 1px solid var\(--foil-hairline\)/);
    expect(slice).not.toMatch(/\.solution-next-step \.btn-primary \{[^}]*background/);
    // Index + Egypt index: zero gold (choosing a world is the step).
    expect(read("src/app/solutions/page.tsx")).not.toContain("btn-primary");
    expect(read("src/app/solutions/egypt/page.tsx")).not.toContain("btn-primary");
    // Shared world view: exactly one gold next step.
    expect(read("src/app/solutions/SolutionView.tsx").match(/btn-primary/g)).toHaveLength(1);
  });

  it("44px targets: quiet links, open row, step chip; gold at thumb height", () => {
    expect(slice).toMatch(/\.solutions-screen \.quiet-link \{[^}]*min-height: var\(--screen-touch\)/);
    expect(read("src/app/tokens.css")).toContain("--screen-touch: 44px"); // S9
    expect(slice).toMatch(/\.solution-next-step \.btn-primary \{[^}]*min-height: 3\.5rem/);
    expect(slice).toMatch(/\.solution-step-num \{[^}]*min-width: 2\.75rem;[^}]*min-height: 2\.75rem/);
    expect(slice).toContain(".solutions-screen a:focus-visible");
    expect(slice).toContain(".solution-world-card:focus-within");
  });

  it("arch distinct element, hooks on all three solution surfaces, no copy change", () => {
    for (const f of [
      "src/app/solutions/page.tsx",
      "src/app/solutions/egypt/page.tsx",
      "src/app/solutions/SolutionView.tsx",
    ]) {
      expect(read(f)).toContain('className="solutions-screen rise core-motion');
    }
    expect(read("src/app/solutions/page.tsx")).toContain("solution-world-card");
    expect(read("src/app/solutions/egypt/page.tsx")).toContain('className="sys-link mt-3"'); // Design40: sys-link owns the 44px floor
    expect(read("src/app/globals.css")).toMatch(/\.sys-link\{[^}]*min-height:44px/);
    const view = read("src/app/solutions/SolutionView.tsx");
    // Journey panel replaced the duplicated numbered list
    // (copy.steps deleted from render, data kept): hooks are
    // the world-panel rows now, one steps surface only.
    for (const hook of ["solution-next-step", "solution-section", "data-world-journey", "world-panel-row", "world-panel-num", "solution-faq-item"]) {
      expect(view).toContain(hook);
    }
    expect(view).not.toContain("solution-step ");
    expect(view).not.toContain("copy.steps.map");
    expect(slice).toMatch(/\.solutions-screen \.ds-band \{[^}]*border-radius: var\(--screen-arch-card\)/);
    expect(slice).toMatch(/\.solution-faq-item \{[^}]*border-inline-start: 1px solid var\(--foil-hairline-soft\)/);
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
  });

  it("stillness, forced colours and print cover the new surface", () => {
    const reduce = slice.slice(slice.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduce).toContain(".solution-world-card");
    expect(reduce).toContain("transition: none");
    expect(reduce).toContain("transform: none");
    expect(slice).not.toMatch(/animation:/);
    expect(slice).toContain("@media (forced-colors: active)");
    expect(slice).toContain(".solution-step-num, .solution-faq-item { border-color: CanvasText; }");
    expect(slice).toContain("@media print");
    const declarations = slice.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase();
    expect(declarations).not.toMatch(/price|subscription|register/);
  });
});
