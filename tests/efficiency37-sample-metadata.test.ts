import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("Efficiency37 sample share metadata is per-world", () => {
  it("unique title/description/canonical/share from the world's own words", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page).toContain("worldEntry(def.key)");
    expect(page).toContain("dict[entry.nameKey]");
    expect(page).toContain("dict[entry.whoKey]");
    expect(page).toContain("alternatesFor(`/templates/sample/${def.key}`");
    expect(page).toContain("publicShareMetadata(lang, dict.brand, title, description)");
  });
  it("samples stay deliberately non-indexed", () => {
    const seo = read("src/lib/shared/seo.ts");
    expect(seo).toContain('"/en/templates/sample/"');
    expect(seo).toContain('"/ar/templates/sample/"');
  });
});
