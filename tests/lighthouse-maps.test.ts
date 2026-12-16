import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ceremonyDirectionsUrl } from "../src/components/invite/ceremony-logic";

describe("venue directions experience", () => {
  it("opens Google Maps directions, not search, for the host place", () => {
    const url = ceremonyDirectionsUrl({ mapQuery: "قاعة النيل، التجمع الخامس" });
    expect(url).toContain("google.com/maps/dir/?api=1&destination=");
    expect(url).not.toContain("/maps/search/");
  });
  it("host maps link still wins; fictional hall gets nothing", () => {
    expect(ceremonyDirectionsUrl({ mapsUrl: "https://maps.app.goo.gl/x" }))
      .toBe("https://maps.app.goo.gl/x");
    expect(ceremonyDirectionsUrl({ venueId: "grand-hall", venueName: "The Grand Hall" }))
      .toBeNull();
  });
  it("sample preview never maps-links its fictional venue", () => {
    const src = readFileSync("src/components/templates/SamplePreview.tsx", "utf8");
    expect(src).not.toContain("maps.google.com");
  });
});

describe("lighthouse ci config", () => {
  it("gates accessibility as error on public surfaces", () => {
    const cfg = JSON.parse(readFileSync(".lighthouserc.json", "utf8"));
    expect(cfg.ci.assert.assertions["categories:accessibility"][0]).toBe("error");
    expect(cfg.ci.collect.url.length).toBeGreaterThanOrEqual(3);
    const doc = readFileSync("docs/lighthouse.md", "utf8");
    expect(doc).toContain("not load proof");
  });
});
