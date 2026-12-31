import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("Efficiency37 integration gates", () => {
  it("sample opens on the invitation before sales copy", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page.indexOf("<SamplePreview")).toBeLessThan(page.indexOf("journey.ritual"));
    expect(page.indexOf("<SamplePreview")).toBeLessThan(page.indexOf("display-promise"));
  });
  it("public header is one row, nav never wraps to a second layer", () => {
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).toContain("flex-nowrap");
    expect(header).not.toContain("flex-wrap items-center justify-between");
  });
  it("teddy dock respects safe-area inset", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("env(safe-area-inset-bottom");
  });
});
