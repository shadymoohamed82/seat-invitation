/**
 * Identity unification — Christmas Edition is one system across
 * the whole platform, not a landing campaign + guest theme.
 * Pins: shared ribbon/mark component, mounted on organizer home,
 * templates gallery and door; edition badge in the editor picker;
 * guest winter ceremony + landing band still present; the little
 * teddy stays nameless and off operational surfaces.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("one edition system, every surface", () => {
  it("shared component carries the identity tokens, no hex, one CTA", () => {
    const src = read("src/components/design/EditionRibbon.tsx");
    expect(src).toContain("edition-ribbon");
    expect(src).toContain("EditionMark");
    expect(src).toContain("/templates/sample/wedding?design=winter-arch");
    expect(src).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(src).not.toContain("SeatMascot");
  });

  it("organizer home and templates gallery mount the ribbon", () => {
    expect(read("src/app/home/page.tsx")).toContain("<EditionRibbon dict={dict} />");
    const tpl = read("src/app/templates/page.tsx");
    expect(tpl).toContain("<EditionRibbon dict={dict} />");
    // Persona worlds stay pure: ribbon only on the all-personas view.
    expect(tpl).toContain("persona === null && <Reveal><EditionRibbon");
  });

  it("door gets the quiet mark only — no CTA, no mascot", () => {
    const door = read("src/features/door/door-picker.tsx");
    expect(door).toContain("<EditionMark dict={dict} />");
    expect(door).not.toContain("<EditionRibbon");
    expect(door).not.toContain("SeatMascot");
  });

  it("editor picker badges Winter Arch as the edition", () => {
    const picker = read("src/components/design/WeddingDesignPicker.tsx");
    expect(picker).toContain('design.id === "winter-arch"');
    expect(picker).toContain("dict.christmasEyebrow");
  });

  it("landing band and guest winter ceremony remain the same system", () => {
    expect(read("src/app/page.tsx")).not.toContain("ChristmasEdition"); // S2: edition off landing, system intact elsewhere
    expect(read("src/lib/shared/wedding-design.ts")).toContain("winter-arch");
    const css = read("src/app/identity.css");
    expect(css).toContain(".edition-ribbon");
    expect(css).toContain(".edition-mark");
    expect(css).toContain("var(--xmas-ground)");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("CI252: AI test imports only the public API", () => {
    const t = read("tests/ai/usefulness-round.test.ts");
    expect(t).toContain('from "@/features/ai"');
    expect(t).not.toContain("@/features/ai/");
  });
});
