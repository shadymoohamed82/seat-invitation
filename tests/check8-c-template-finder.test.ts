/**
 * Check8 slice C — two taps to one template + share preview.
 * Pins: every finder path lands on a real starter (or the
 * halls entry), unknown answers never guess, the finder is
 * all-gallery only (persona worlds stay pure), finder copy
 * exists in both languages with purity (no price/lock/jargon,
 * EN free of Arabic, AR free of Latin prose), and the root +
 * gallery previews carry the seal PNG.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  FINDER_FAMILIES,
  FINDER_OPTIONS,
  finderResult,
} from "@/lib/shared/template-finder";
import { SAMPLE_KEYS } from "@/lib/shared/template-sample";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

describe("template finder logic", () => {
  it("every option lands on a real starter with a live sample", () => {
    for (const family of ["couple", "family", "work"] as const) {
      for (const option of FINDER_OPTIONS[family]) {
        expect(SAMPLE_KEYS).toContain(option.starter);
        expect(finderResult(family, option.id)).toEqual({
          kind: "starter",
          starter: option.starter,
        });
      }
    }
  });

  it("covers all ten starters exactly once across families", () => {
    const landed = Object.values(FINDER_OPTIONS).flatMap((opts) =>
      opts.map((o) => o.starter),
    );
    expect([...landed].sort()).toEqual(
      SAMPLE_KEYS.filter((k) => k !== "halls").sort(),
    );
  });

  it("hall family needs no second answer; unknown input never guesses", () => {
    expect(finderResult("hall", null)).toEqual({ kind: "halls" });
    expect(finderResult(null, null)).toBeNull();
    expect(finderResult("couple", null)).toBeNull();
    expect(finderResult("couple", "birthday")).toBeNull();
    expect(FINDER_FAMILIES).toEqual(["couple", "family", "work", "hall"]);
  });
});

describe("template finder copy", () => {
  const keys = Object.keys(en).filter((k) => k.startsWith("finder")) as (keyof typeof en)[];
  it("has finder keys in both languages", () => {
    expect(keys.length).toBeGreaterThanOrEqual(16);
    for (const k of keys) {
      expect(en[k].trim().length).toBeGreaterThan(0);
      expect((ar as Record<string, string>)[k]?.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps EN/AR purity and carries no price, lock or jargon", () => {
    for (const k of keys) {
      expect(en[k]).not.toMatch(/[\u0600-\u06FF]/);
      expect((ar as Record<string, string>)[k]).not.toMatch(/[A-Za-z]{3,}/);
      expect(en[k].toLowerCase()).not.toMatch(/price|pay|lock|qr|template id/);
    }
  });
});

describe("template finder placement + share preview", () => {
  it("renders on the all-gallery only, never inside a persona world", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).toContain("persona === null && <Reveal><TemplateFinder");
    expect(page.match(/<TemplateFinder/g)).toHaveLength(1);
  });

  it("root layout and gallery preview with the seal PNG, never the SVG", () => {
    for (const p of ["src/app/layout.tsx", "src/app/templates/page.tsx"]) {
      const src = read(p);
      expect(src).toContain('"/og-seal.png"');
      expect(src).toContain("summary_large_image");
      expect(src).not.toMatch(/images:\s*\[\s*"?\/?favicon\.svg"?/);
    }
  });

  it("finder result offers one gold start and one quiet sample", () => {
    const src = read("src/components/templates/TemplateFinder.tsx");
    expect(src).toContain("/events/new?template=");
    expect(src).toContain("sampleHref(result.starter)");
    expect(src).not.toMatch(/\b(price|lock|locked)\b/i);
  });
});
