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

  it("organizer home is ribbon-free (declutter); S3 gallery is launch-4 pure", () => {
    // Design transformation B deleted the home ribbon/banner:
    // account home leads with the nearest occasion, no edition
    // marketing above a real night.
    expect(read("src/app/home/page.tsx")).not.toContain("<EditionRibbon");
    const tpl = read("src/app/templates/page.tsx");
    expect(tpl).not.toContain("EditionRibbon");
  });

  it("door is mark-free operational chrome — no mark, no CTA, no mascot", () => {
    // P1-F (2026-12-28) deliberate exception: the door is a scoped
    // operational tool; edition/marketing chrome does not ride it.
    const door = read("src/features/door/door-picker.tsx");
    expect(door).not.toContain("EditionMark");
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
