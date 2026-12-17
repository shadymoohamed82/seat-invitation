import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const page = readFileSync("src/app/templates/sample/[key]/page.tsx", "utf8");
const entry = readFileSync("src/lib/shared/world-entry.ts", "utf8");
describe("template journey", () => {
  it("links sample to editor to share", () => {
    expect(page).toContain("data-template-journey");
    expect(entry).toContain("sampleJourneyMake");
    expect(entry).toContain("/events/new?template=");
  });
});
