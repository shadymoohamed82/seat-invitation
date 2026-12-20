import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/app/globals.css");
const slice = css.slice(css.indexOf("Agentic7 slice D")).split("former layer:")[0]; // S-A bound

describe("agentic7-d screens depth: trust (/help + /privacy)", () => {
  it("tokens only, logical properties, no specificity war", () => {
    expect(slice).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(slice).not.toContain("!important");
    expect(slice).not.toMatch(/(margin|padding|border|inset)-(left|right)\s*:/);
    expect(slice).not.toMatch(/text-align:\s*(left|right)/);
    expect(slice).not.toContain("html.dark");
    expect(slice).toContain('html[dir="rtl"] .trust-section h2');
    expect(slice.split("\n").length).toBeLessThanOrEqual(600); // S-A: section cap, globals is the merged base layer
  });

  it("foil is a thread, never a fill; gold stays the contact step only", () => {
    expect(slice).not.toMatch(/background:\s*var\(--foil/);
    expect(slice).toMatch(
      /\.trust-section::before \{[^}]*height: 2px;[^}]*background: var\(--depth-hairline\)/,
    );
    expect(slice).not.toMatch(/\.trust-screen \.btn-gold \{[^}]*background/);
    // The shell itself adds no gold: contact gold is env-gated in
    // TrustChrome, section steps stay quiet accent links.
    const chrome = read("src/components/trust/TrustChrome.tsx");
    expect(chrome.match(/btn-gold/g)).toHaveLength(1);
    expect(chrome).toContain("hasSupportContact(contact)");
  });

  it("44px targets: footer links, section step, contact pair; gold thumb height", () => {
    expect(slice).toMatch(
      /\.trust-screen \.quiet-link \{[^}]*min-height: var\(--screen-touch\)/,
    );
    expect(slice).toMatch(/\.trust-action \{[^}]*min-height: var\(--screen-touch\)/);
    expect(slice).toMatch(
      /\.trust-screen \.chrome-btn-secondary \{[^}]*min-height: var\(--screen-touch\)/,
    );
    expect(slice).toMatch(/\.trust-screen \.btn-gold \{[^}]*min-height: 3\.5rem/);
    expect(slice).toContain(".trust-screen a:focus-visible");
    expect(slice).toContain(".trust-section:focus-within");
  });

  it("arch distinct element, hooks on the one shell, no copy/i18n change", () => {
    const chrome = read("src/components/trust/TrustChrome.tsx");
    expect(chrome).toContain('className="trust-screen rise core-motion');
    expect(chrome.match(/trust-section chrome-card/g)).toHaveLength(2);
    expect(chrome).toContain('className="trust-action mt-3');
    // Both trust pages ride the one shell; neither grows its own.
    for (const f of ["src/app/help/page.tsx", "src/app/privacy/page.tsx"]) {
      expect(read(f)).toContain("TrustShell");
      expect(read(f)).not.toContain("btn-gold");
    }
    expect(slice).toMatch(
      /\.trust-section \{[^}]*border-radius: var\(--screen-arch-card\)/,
    );
    expect(slice).toMatch(/\.trust-section h2 \{[^}]*text-wrap: balance/);
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
  });

  it("stillness, forced colours and print cover the new surface", () => {
    const reduce = slice.slice(
      slice.indexOf("@media (prefers-reduced-motion: reduce)"),
    );
    expect(reduce).toContain(".trust-section");
    expect(reduce).toContain("transition: none");
    expect(slice).not.toMatch(/animation:/);
    expect(slice).toContain("@media (forced-colors: active)");
    expect(slice).toContain(".trust-section::before { background: CanvasText; }");
    expect(slice).toContain("@media print");
    const declarations = slice.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase();
    expect(declarations).not.toMatch(/price|subscription|register/);
  });
});
