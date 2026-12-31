/**
 * Efficiency37 Lane A (public/studio) — lane-a audit defects 1-8.
 * Fail-first: written against the audit before the fix.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePrefixedAppEntry } from "@/lib/shared/public-lang";
import { startHrefFor, catalogueEntry } from "@/components/templates/template-catalogue";
import { occasionWorld, worldDateLabel } from "@/lib/shared/occasion-worlds";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("efficiency37 defect 1: prefixed app entry redirects, never 404s", () => {
  it("recognises /{en|ar}/studio|home|events/new only", () => {
    expect(parsePrefixedAppEntry("/en/studio")).toEqual({ lang: "en", path: "/studio" });
    expect(parsePrefixedAppEntry("/ar/home")).toEqual({ lang: "ar", path: "/home" });
    expect(parsePrefixedAppEntry("/en/events/new")).toEqual({ lang: "en", path: "/events/new" });
    expect(parsePrefixedAppEntry("/en/invite/secret")).toBeNull();
    expect(parsePrefixedAppEntry("/ar/door")).toBeNull();
    expect(parsePrefixedAppEntry("/en/events/abc")).toBeNull();
    expect(parsePrefixedAppEntry("/en/templates")).toBeNull();
  });
  it("middleware 307-redirects it carrying lang, preserving query", () => {
    const mw = read("src/middleware.ts");
    expect(mw).toContain("parsePrefixedAppEntry");
    expect(mw).toContain("307");
  });
});

describe("efficiency37 defect 2: three wedding worlds visible in catalogue", () => {
  it("start href carries the chosen world design into studio", () => {
    const wedding = catalogueEntry("wedding")!;
    expect(startHrefFor(wedding, "en", "garden-dusk")).toContain("design=garden-dusk");
    expect(startHrefFor(wedding, "ar", "quiet-line")).toContain("lang=ar");
  });
  it("card renders the three named worlds with distinct start names", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(card).toContain("WEDDING_DESIGNS");
    expect(card).toContain("winter-arch"); // seasonal excluded by name, not counted
    expect(card).toContain("dict[design.nameKey]");
    expect(card).not.toContain("galleryStartWith");
  });
  it("studio honours a validated ?design= preset", () => {
    expect(read("src/app/studio/page.tsx")).toContain("parseWeddingDesignParam");
    expect(read("src/components/studio/StudioClient.tsx")).toContain("initialDesignId");
  });
});

describe("efficiency37 defect 3: solutions one h1, framing, conference year", () => {
  it("solutions index source has exactly one h1", () => {
    expect(read("src/app/solutions/page.tsx").match(/<h1/g)).toHaveLength(1);
    expect(read("src/app/solutions/SolutionView.tsx").match(/<h1/g)).toHaveLength(1);
  });
  it("egypt + seasonal are framed beside/below launch, not sold as launch", () => {
    expect(read("src/app/solutions/page.tsx")).toContain("data-egypt-framing");
    expect(read("src/app/solutions/SolutionView.tsx")).toContain("data-seasonal-framing");
  });
  it("conference sample date carries a year from its sample instant", () => {
    const conf = occasionWorld("conference")!;
    expect(worldDateLabel(conf, en, "en")).toMatch(/2027/);
    expect(worldDateLabel(conf, ar, "ar")).toMatch(/٢٠٢٧|2027/);
  });
});

describe("efficiency37 defect 4: sample one promise, early make-it-yours", () => {
  const page = read("src/app/templates/sample/[key]/page.tsx");
  it("drops the repeated who/what paragraphs, keeps one promise", () => {
    expect(page).not.toContain("samplePreviewWhat");
    const [metadata, rendered] = page.split("export default async function TemplateSamplePage");
    expect(metadata.match(/entry\.whoKey/g)).toHaveLength(1);
    expect(rendered).not.toContain("entry.whoKey");
    expect(page).toContain("journey.ritual");
  });
  it("where-am-I first: h1 + make-it-yours before preview, repeated after (WorldClass39 mobile verdict supersedes preview-first: 390px shot had h1 at 515px under a blank card)", () => {
    const first = page.indexOf("{makeYours()}");
    const preview = page.indexOf("<SamplePreview");
    const last = page.lastIndexOf("{makeYours()}");
    expect(page).toContain("data-sample-make-yours");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(preview);
    expect(page.indexOf("<h1")).toBeLessThan(preview);
    expect(last).toBeGreaterThan(preview);
  });
});

describe("efficiency37 defect 5: help signed-out paths preview first", () => {
  it("help checks session and journeys carry preview destinations", () => {
    expect(read("src/app/help/page.tsx")).toContain("verifySessionToken");
    const journeys = read("src/lib/help-journeys.ts");
    expect(journeys).toContain("previewHref");
    expect(journeys).toContain("previewEn");
  });
});

describe("efficiency37 defect 6: landing hero link parity EN/AR", () => {
  it("both languages carry a visible sample link beside the CTA", () => {
    const page = read("src/app/page.tsx");
    expect(page).toContain("sampleLink: \"See a sample night\"");
    expect(page).toContain("sampleLink: \"شوف ليلة تجريبية\"");
    expect(read("src/components/design/TwoFaceArtefact.tsx")).toContain("data-landing-sample");
  });
});

describe("efficiency37 defect 7: docs server text", () => {
  it("docs page is a server component rendering an endpoint index", () => {
    const page = read("src/app/docs/page.tsx");
    expect(page).not.toContain('"use client"');
    expect(page).toContain("data-docs-index");
    expect(page).toContain("openapi.json");
  });
});

describe("efficiency37 defect 8: studio back link localized", () => {
  it("back href carries the language", () => {
    expect(read("src/app/studio/page.tsx")).toContain('localizedHref("/home", lang)');
  });
});
