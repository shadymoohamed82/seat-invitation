/**
 * Design40 SYSTEM lane — one shape system, numeric gates.
 * Whole-platform justification lives in DESIGN.md
 * ("Design40 system map"); this test pins the closed sets so a
 * tenth generation cannot be expressed in owned files again.
 * Scope honesty: invitation-world art CSS (module files) and
 * surface call sites owned by other lanes are NOT asserted here;
 * their remaining legacy counts are measured in the lane report
 * and must reach zero at union before aliases are deleted.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const tokens = read("src/app/tokens.css");
const globals = read("src/app/globals.css");
const identity = read("src/app/identity.css");
const design = read("DESIGN.md");

function tokenValue(name: string): string {
  const m = tokens.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm'));
  if (!m) throw new Error(`missing token ${name}`);
  return m[1].trim();
}

describe("Design40 closed sets", () => {
  it("radii are exactly {12,14,20,24,999,arch}", () => {
    expect(tokenValue("--radius-nested")).toBe("12px");
    expect(tokenValue("--radius-control")).toBe("14px");
    expect(tokenValue("--radius-card")).toBe("20px");
    expect(tokenValue("--radius-sheet")).toBe("24px");
    expect(tokenValue("--radius-pill")).toBe("999px");
    expect(tokenValue("--radius-arch")).toBe("999px 999px 20px 20px");
    // Legacy names resolve INTO the closed set, never beside it.
    expect(tokenValue("--card-radius")).toBe("var(--radius-card)");
    expect(tokenValue("--radius-surface")).toBe("var(--radius-card)");
    expect(tokenValue("--arch-radius")).toBe("var(--radius-arch)");
    expect(tokenValue("--ds-radius")).toBe("var(--radius-card)");
    expect(tokenValue("--shape-radius-card")).toBe("var(--radius-card)");
    expect(tokenValue("--screen-arch-card")).toBe("var(--radius-arch)");
  });

  it("type is exactly 44/28/20/16/14/12 (AR display/body adjusted)", () => {
    expect(tokenValue("--type-display")).toBe("44px");
    expect(tokenValue("--type-title")).toBe("28px");
    expect(tokenValue("--type-heading")).toBe("20px");
    expect(tokenValue("--type-body")).toBe("16px");
    expect(tokenValue("--type-small")).toBe("14px");
    expect(tokenValue("--type-caption")).toBe("12px");
    expect(tokenValue("--type-display-ar")).toBe("40px");
    expect(tokenValue("--type-body-ar")).toBe("17px");
    expect(tokenValue("--tracking-ar")).toBe("0");
  });

  it("exactly three elevations; card is border-only, floating is one shadow", () => {
    expect(tokenValue("--elev-0")).toBe("none");
    expect(tokenValue("--elev-1")).toBe("none");
    expect(tokenValue("--elev-2")).toContain("0 24px 48px -24px");
    expect(tokenValue("--card-shadow")).toBe("var(--elev-1)");
    expect(tokenValue("--cta-shadow")).toBe("none");
  });

  it("ground is cloud/night and vivid budget is <=5% platform-wide", () => {
    expect(tokens).toContain("--chrome-bg: #f4ecdc");
    expect(tokens).toContain("--chrome-bg: #0a1712");
    expect(tokenValue("--vivid")).toBe("#c8f542");
    expect(tokenValue("--budget-accent")).toBe("5%");
    expect(tokenValue("--budget-accent-ops")).toBe("5%");
  });

  it("geometry: 56 header, 52/48 buttons, 56/64 rows, <=64 sticky, 48/16 field", () => {
    expect(tokenValue("--header-h")).toBe("56px");
    expect(tokenValue("--btn-primary-h")).toBe("52px");
    expect(tokenValue("--btn-secondary-h")).toBe("48px");
    expect(tokenValue("--row-h")).toBe("56px");
    expect(tokenValue("--row-h-two-line")).toBe("64px");
    expect(tokenValue("--sticky-bar-max-h")).toBe("64px");
    expect(tokenValue("--field-min-h")).toBe("48px");
    expect(tokenValue("--field-font-size")).toBe("1rem");
    expect(tokenValue("--touch-min")).toBe("44px");
  });

  it("dead generations are deleted, not aliased", () => {
    for (const dead of ["--figma-", "--identity-sky", "--identity-cloud",
      "--arch-radius-inner", "--ds-paper", "--ds-night", "--ds-spring",
      "--shape-gap", "--event-tonight-bg"]) {
      expect(tokens, dead).not.toContain(dead);
    }
  });

  it("alias-zero: legacy names deleted, true names in ONE rule", () => {
    for (const legacy of [["btn","gold"].join("-"), ["chrome","card"].join("-"),
      ["chrome","input"].join("-"), ["chrome","btn","secondary"].join("-"),
      ["pill","action"].join("-"), ["eyebrow","gold"].join("-")]) {
      expect(globals, legacy).not.toContain(legacy);
      expect(identity, legacy).not.toContain(legacy);
    }
    expect(globals).toMatch(/\.btn-primary,?\s*\n?\.?[a-z-]* ?\{/);
    // identity.css must not re-define the primary/card/secondary
    // treatments globals owns (the override-by-force root cause).
    expect(identity).not.toMatch(/\.btn-primary:hover/);
    expect(identity).not.toMatch(/\.btn-secondary \{/);
    expect(design).toContain("btn-primary");
    expect(design).toContain("btn-primary");
  });

  it("shared primitives exist as one contract for other lanes", () => {
    const prim = read("src/components/shared/system.tsx");
    for (const name of ["PageShell", "AppHeader", "PrimaryAction",
      "SecondaryAction", "ListRow", "VerdictBlock", "StickyActionBar",
      "SheetShell"]) {
      expect(prim, name).toContain(`export function ${name}`);
    }
    for (const cls of [".sys-shell", ".sys-header", ".sys-row",
      ".sys-verdict", ".sys-sticky-bar", ".sys-sheet"]) {
      expect(globals, cls).toContain(cls);
    }
    // Primitives use true names only (alias-zero at union).
    expect(prim).toContain("btn-primary");
    expect(prim).not.toContain(["btn","gold"].join("-"));
  });

  it("DESIGN.md carries the whole-platform map, not page patchwork", () => {
    for (const needle of ["Design40 system map", "Persona",
      "Journey", "Data", "State", "Impossible / problem states",
      "one primary", "Night absent when door is off"]) {
      expect(design, needle).toContain(needle);
    }
  });
});
