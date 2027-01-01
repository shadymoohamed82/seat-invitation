import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("Efficiency37 integration gates", () => {
  it("sample: where-am-I header, then invitation, then journey (WorldClass39 mobile)", () => {
    // Before, a phone met a blank-ish card and the h1 a screen
    // later. Compact honesty header + one next step first, the
    // invitation immediately after, sales journey below it.
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page.indexOf("data-sample-honesty")).toBeLessThan(page.indexOf("<SamplePreview"));
    expect(page.indexOf("<h1")).toBeLessThan(page.indexOf("<SamplePreview"));
    expect(page.indexOf("journey.ritual")).toBeLessThan(page.indexOf("<SamplePreview"));
    expect(page.indexOf("<SamplePreview")).toBeLessThan(page.indexOf("data-template-journey"));
    expect(page).toContain("dict.samplePreviewTitle");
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
