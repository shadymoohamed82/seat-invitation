import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { winterEditionInSeason } from "@/lib/shared/edition-season";
import { sampleForKey } from "@/lib/shared/template-sample";
import { CHRISTMAS_START_PATHS } from "@/components/design/ChristmasStartPaths";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

/**
 * Christmas template slice (Shady, 2026-12-17): Christmas is a
 * template people start from and elegant seasonal marketing —
 * company party, winter wedding, end-of-year dinner — never a
 * wedding-only poster, never invented proof.
 */
describe("christmas season boundaries", () => {
  it("opens Nov 15, closes after Jan 15, across the year turn", () => {
    expect(winterEditionInSeason(new Date(2026, 10, 14))).toBe(false);
    expect(winterEditionInSeason(new Date(2026, 10, 15))).toBe(true);
    expect(winterEditionInSeason(new Date(2026, 11, 17))).toBe(true);
    expect(winterEditionInSeason(new Date(2026, 11, 31))).toBe(true);
    expect(winterEditionInSeason(new Date(2027, 0, 1))).toBe(true);
    expect(winterEditionInSeason(new Date(2027, 0, 15))).toBe(true);
    expect(winterEditionInSeason(new Date(2027, 0, 16))).toBe(false);
    expect(winterEditionInSeason(new Date(2026, 6, 16))).toBe(false);
    expect(winterEditionInSeason(new Date(2028, 1, 29))).toBe(false);
    expect(winterEditionInSeason(new Date(NaN))).toBe(false);
  });
});

describe("christmas is a start-from template, not wedding-only", () => {
  it("three occasions, each landing on a real live sample", () => {
    expect(CHRISTMAS_START_PATHS.map((p) => p.id)).toEqual(["party", "wedding", "dinner"]);
    for (const path of CHRISTMAS_START_PATHS) {
      const key = path.href.replace("/templates/sample/", "").split("?")[0];
      expect(sampleForKey(key), path.href).not.toBeNull();
    }
    // Winter design preselects only where a design exists today.
    expect(CHRISTMAS_START_PATHS[1].href).toContain("design=winter-arch");
    expect(CHRISTMAS_START_PATHS[0].href).not.toContain("design=");
    expect(CHRISTMAS_START_PATHS[2].href).not.toContain("design=");
  });

  it("band and ribbon both mount the start paths, one primary CTA kept", () => {
    const band = read("src/components/design/ChristmasEdition.tsx");
    const ribbon = read("src/components/design/EditionRibbon.tsx");
    expect(band).toContain("<ChristmasStartPaths dict={dict} lang={lang} />");
    expect(ribbon).toContain("<ChristmasStartPaths dict={dict} lang={lang} compact />");
    expect(band.split("data-christmas-cta").length - 1).toBe(1);
    expect(band).not.toContain("btn-primary");
    expect(ribbon).not.toContain("btn-primary");
  });

  it("door edition mark is seasonal like every other surface", () => {
    const ribbon = read("src/components/design/EditionRibbon.tsx");
    const mark = ribbon.slice(ribbon.indexOf("export function EditionMark"));
    expect(mark).toContain("if (!winterEditionInSeason()) return null;");
  });

  it("copy purity: EN keys carry no Arabic, AR keys carry no Latin", () => {
    for (const key of ["christmasStartLabel", "christmasParty", "christmasDinner"] as const) {
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key]).not.toMatch(/[A-Za-z]/);
      expect(en[key].length).toBeGreaterThan(3);
      expect(ar[key].length).toBeGreaterThan(3);
    }
  });
});
