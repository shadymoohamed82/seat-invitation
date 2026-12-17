import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const page = readFileSync("src/app/templates/sample/[key]/page.tsx", "utf8");
describe("template journey", () => {
  it("links sample to editor to share", () => {
    expect(page).toContain("data-template-journey");
    expect(page).toContain("sampleJourneyMake");
    expect(page).toContain("/events/new?template=");
  });
});
