/**
 * agentic8-a — screens matrix dark (EN/AR x 390/1280 x dark).
 * Defects measured in the dark audit (contrast computed from the
 * token values, WCAG 2.2 AA):
 *  1. Guest-review flag chips: text-amber-900 (#78350f) had no dark
 *     override — 1.83:1 on the dark surface, unreadable. The amber
 *     text family now resolves through --amber-text in dark, and
 *     the bg-black/10 chip gets a visible dark ground.
 *  2. Report stat numerals + home client-label chip hardcoded the
 *     light gold #8A6D1B as text — 3.39–3.77:1 on dark grounds
 *     (and a raw hex in a component). Identity33: they now use
 *     --vivid-deep, the vivid action's text pair re-derived per
 *     theme (AA on cloud/white light, on night dark).
 *  3. verify:screens DARK=1 set localStorage but never asserted
 *     the dark class actually applied — a silent light render
 *     would have passed as a "dark" screenshot. The harness now
 *     asserts theme + direction on every matrix cell.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const globals = read("src/app/globals.css");

describe("agentic8-a dark matrix defects", () => {
  it("amber flag-chip text resolves through the dark amber token", () => {
    expect(globals).toMatch(
      /html\.dark \.text-amber-900[^{]*\{[^}]*color: var\(--amber-text\)/,
    );
    // Tokenised in the CSS merge: the dark ground is the alpha
    // token, whose exact value stays pinned in tokens.css so the
    // measured 0.08 white ground cannot drift silently.
    expect(globals).toMatch(
      /html\.dark \.bg-black\\\/10 \{[^}]*background-color: var\(--alpha-white-8\)/,
    );
    expect(read("src/app/tokens.css")).toContain(
      "--alpha-white-8: rgb(255 255 255 / 0.08);",
    );
  });

  it("report numerals and client-label chip use --vivid-deep, no raw light gold", () => {
    for (const f of [
      "src/app/events/[id]/report/page.tsx",
      "src/app/home/ClientLabelEditor.tsx",
    ]) {
      const src = read(f);
      expect(src).not.toContain('color: "#8A6D1B"');
      expect(src).not.toContain('color: "var(--gold-text)"');
      expect(src).toContain('color: "var(--vivid-deep)"');
    }
    // The pair itself, both themes: light deep-lime on white
    // cloud surface, dark lifted lime on the night surface.
    const tokens = read("src/app/tokens.css");
    expect(tokens).toContain("--vivid-deep: #3f6212");
    expect(tokens).toContain("--vivid-deep: #a3d635");
    // Creation stepper current-step label: measured 3.77:1 in the
    // dark matrix (gold-deep on the night ground). Final-A: gold
    // is wedding-only — a non-wedding occasion label is its world
    // accent mixed toward chrome ink (AA in both modes); wedding
    // keeps var(--gold-text) exactly.
    const stepper = read("src/components/new-event/CreationStepper.tsx");
    expect(stepper).not.toContain('"#8A6D1B"');
    expect(stepper).toContain(': "var(--gold-text)"');
    expect(stepper).toContain("color-mix(in srgb, ${accent} 55%, var(--chrome-ink))");
  });

  it("persona-door numerals mix toward ink in dark, no brightness filter", () => {
    const ds = read("src/app/globals.css");
    expect(ds).not.toContain("filter: brightness(1.55)");
    expect(ds).toMatch(
      /html\.dark \.ds-door-num \{[^}]*color: color-mix\(in srgb, var\(--w-accent\) 55%, var\(--chrome-ink\)\)/,
    );
  });

  it("design-picker chip text mixes goldDeep toward the design ink", () => {
    // Suggested chip measured 2.9:1 (goldDeep on ivory paper);
    // mixing toward ink darkens on paper, lightens on Winter Arch.
    const picker = read("src/components/design/WeddingDesignPicker.tsx");
    expect(picker).not.toContain("color: design.theme.goldDeep");
    expect(picker).toContain(
      "color-mix(in srgb, ${design.theme.goldDeep} 60%, ${design.theme.ink})",
    );
  });

  it("error boxes ride danger tokens, no light-pink leak in dark", () => {
    for (const f of [
      "src/components/new-event/CreatedPanel.tsx",
      "src/components/new-event/StepDescribe.tsx",
    ]) {
      const src = read(f);
      expect(src).not.toContain("#FDF0F0");
      expect(src).not.toContain('color: "#8A1A2D"');
      expect(src).toContain("var(--danger-bg)");
      expect(src).toContain("var(--danger)");
    }
  });

  it("global-error honours the stored dark theme (no light flash)", () => {
    const src = read("src/app/global-error.tsx");
    expect(src).toContain('localStorage.getItem("theme")');
    // Identity33 cloud/night, vivid action — never the old warm
    // ivory ground or the evergreen night.
    expect(src).toContain('dark ? "#0b1740" : "#f2f7fc"');
    expect(src).toContain('"#c8f542"');
    expect(src).not.toContain("#171310");
    expect(src).not.toContain("#faf6ef");
    expect(src).not.toContain("#0d231a");
  });

  it("verify:screens asserts theme and direction on every cell", () => {
    const script = read("scripts/verify-screens.ts");
    expect(script).toContain("checkThemeAndDir");
    expect(script).toContain('classList.contains("dark")');
    // EN cells ltr, AR cells rtl — both asserted, not assumed.
    expect(script).toContain('checkThemeAndDir(page, `${p.name} @${tag}`, "ltr")');
    expect(script).toContain('checkThemeAndDir(page, `${p.name} @${tag}`, "rtl")');
  });

  it("no new hardcoded colour enters the dark overrides", () => {
    const block = globals.slice(
      globals.indexOf("html.dark .text-amber-900"),
      globals.indexOf("/* Inputs inherit"),
    );
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).not.toContain("!important");
  });
});
