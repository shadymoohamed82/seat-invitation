import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/app/globals.css");
const slice = css.slice(css.indexOf("Agentic5 slice D")).split("former layer:")[0]; // S-A bound

describe("agentic5-d screens depth: invitation/door/editor/dashboard", () => {
  it("tokens only, logical properties, no specificity war (RTL/dark ride tokens)", () => {
    expect(slice).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(slice).not.toContain("!important");
    expect(slice).not.toMatch(/(margin|padding|border|inset)-(left|right)\s*:/);
    expect(slice).not.toMatch(/text-align:\s*(left|right)/);
    expect(slice).toContain('html[dir="rtl"] .night-curtain .font-script');
    expect(slice).toContain('html[dir="rtl"] .door-screen h1');
    // No second palette for dark: depth tokens re-derive in identity.css.
    expect(slice).not.toContain("html.dark");
    expect(slice.split("\n").length).toBeLessThanOrEqual(600); // S-A: section cap, globals is the merged base layer
  });

  it("invitation: arch paper, names lead, ONE gold step, ticket paper untouched", () => {
    expect(slice).toMatch(/\.night-curtain \{[^}]*border-radius: var\(--arch-radius\)/);
    expect(slice).toMatch(/\.night-curtain \.font-script \{[^}]*text-wrap: balance/);
    expect(slice).toMatch(/\.night-cta-gold \{[^}]*min-height: 3\.5rem/);
    expect(slice).toContain(".night-cta-gold:focus-visible");
    expect(slice).toMatch(/\.entry-ticket \{[^}]*border-radius: var\(--screen-arch-card\)/);
    expect(slice).toContain(".entry-ticket::before");
    // Paper ground/ink stay owned by globals in both modes; foil never fills.
    expect(slice).not.toMatch(/\.entry-ticket \{[^}]*background/);
    expect(slice).not.toMatch(/background:\s*var\(--foil-gradient\)/);
    expect(slice).not.toMatch(/\.night-cta-gold \{[^}]*background/);
  });

  it("door: named hook, loud progress, 56px vivid step and guest rows", () => {
    // Cohesion compact door header: pt-4 + min-h-12 header keeps
    // the scan above the fold on a phone; the named door-screen
    // hook and measure are unchanged from the pt-8 era.
    const shell = read("src/components/door/door-shell.tsx");
    // Identity33: the door mounts the one identity scope on the
    // same named hook + measure — scope added, hook never lost.
    // Product41 delete-first: same hook/scope, verdict ground is
    // full-bleed via viewport padding, no lane CSS module.
    expect(shell).toContain("door-screen min-h-dvh px-[max(1rem,calc((100vw-36rem)/2))]");
    expect(shell).toContain("backgroundColor: verdictGround");
    expect(shell).toContain(
      'import identity from "@/components/identity33/identity.module.css"',
    );
    expect(shell).toContain('className="flex min-h-12 items-center gap-2"');
    expect(slice).toMatch(/\.door-screen > section\.card-live:not\(\.sticky\) p\.font-serif \{[^}]*clamp\(2rem, 7vw, 2\.6rem\)/);
    expect(slice).toMatch(/\.door-screen \.btn-primary \{ min-height: 3\.5rem; max-inline-size: none; \}/);
    expect(slice).toMatch(/\.door-screen li > button \{ min-height: 3\.5rem; \}/);
    expect(slice).toMatch(/\.door-screen video \{ border-radius: var\(--screen-arch-card\); \}/);
    expect(slice).toContain(".door-screen button:focus-visible");
    // No price/lock/registration vocabulary enters the door sheet.
    const declarations = slice.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase();
    expect(declarations).not.toMatch(/price|subscription|register/);
  });

  it("editor: preview arch well on all three mutually-exclusive previews, focused field distinct", () => {
    const shell = read("src/components/settings/InvitationEditorShell.tsx");
    // Three branches, exactly one renders (2026-12-20: the third,
    // wedding film-off, previews the published ceremony sealed —
    // T1 parity). Guards asserted so a branch can never silently
    // overlap another and show two previews at once.
    expect(shell.match(/editor-preview-well mt-4/g)).toHaveLength(3);
    expect(shell).toContain("{occasion && previewEvent && eventDate && (");
    expect(shell).toContain("{!occasion && film.enabled && displayName && eventDate && (");
    expect(shell).toContain("{!occasion && !film.enabled && previewEvent && eventDate && (");
    expect(slice).toMatch(/\.editor-preview-well \{[^}]*border-radius: var\(--screen-arch-card\)/);
    expect(slice).toContain(".host-interior textarea:focus-visible");
    expect(slice).toMatch(/input\[type="range"\] \{[^}]*accent-color: var\(--chrome-accent-solid\)/);
  });

  it("dashboard: chapter rail mirrors in RTL, masthead photo is arch", () => {
    expect(slice).toMatch(/\.host-shell \.host-group-body \{[^}]*border-inline-start: 1px solid var\(--foil-hairline-soft\)/);
    expect(slice).toMatch(/\.host-masthead-photo \{ border-radius: var\(--screen-arch-card\); \}/);
    expect(slice).toContain(".host-tonight-grid > *:focus-within");
  });

  it("motion stills, forced colours and print covered; no copy/i18n change", () => {
    const reduce = slice.slice(slice.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduce).toContain(".night-cta-gold");
    expect(reduce).toContain("transition: none");
    expect(reduce).toContain("transform: none");
    expect(slice).not.toMatch(/animation:/);
    expect(slice).toContain("@media (forced-colors: active)");
    expect(slice).toContain("@media print");
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
  });
});
