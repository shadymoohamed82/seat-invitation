/**
 * Transform1 (whole-platform harness first transformation):
 * studio one step open / rest summary, link+reply decided once
 * via chips, ghost seats title dies in Studio, template card =
 * preview+name+start, landing demo explained once.
 * Fail-first on base 54e4955c.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("studio: one step open, rest summary", () => {
  const client = read("src/components/studio/StudioClient.tsx");

  it("exactly one open-step state drives five summary rows", () => {
    expect(client).toContain("openStep");
    expect(count(client, "<StudioStep")).toBe(5);
    expect(read("src/components/studio/StudioStep.tsx")).toContain(
      "data-studio-step-summary");
    // Summary rows are the wayfinding; the duplicate guide dies.
    expect(client).not.toMatch(/<StudioGuide[\s>]/);
    expect(existsSync(join(process.cwd(), "src/components/studio/StudioGuide.tsx"))).toBe(false);
  });

  it("link/reply decided once via chips; ghost seats title dies", () => {
    expect(count(client, "<StudioChips")).toBe(1);
    expect(client).not.toContain("dialTitle");
    expect(client).not.toContain("linkModeTitle");
    expect(client).not.toContain("dialInstantHelp");
    expect(client).not.toContain("linkGeneralGuide");
  });

  it("preview is the real guest page, touchable (Slice D kills inert)", () => {
    const preview = read("src/components/studio/StudioPreview.tsx");
    expect(preview).toContain("alwaysSealed");
    expect(preview).not.toMatch(/\binert\b/);
    // Design42: tap-to-edit is edit-mode only; guest-test walks as guest.
    expect(preview).toContain("onPreviewTap={guestTest ? undefined : onPreviewTap}");
  });
});

describe("template card = preview + name + start", () => {
  const card = read("src/components/templates/TemplateLiveCard.tsx");
  it("no description paragraph competing with the preview", () => {
    expect(card).not.toContain("DESC_KEYS");
    expect(card).not.toContain("starterWeddingDesc");
    expect(card).toContain("copy.startWith"); // Efficiency37: distinct named start per world
    expect(card).toContain("sampleHref");
    expect(card).toContain("starterName");
  });
});

describe("studio SEO: canonical/hreflang, tool surface noindex", () => {
  it("metadata carries alternates + description + robots", () => {
    const page = read("src/app/studio/page.tsx");
    expect(page).toContain('alternatesFor("/studio", lang)');
    expect(page).toContain("index: false");
    expect(page).toContain("description: dict.studioGuideWhat");
  });
});

describe("landing: demo explained once", () => {
  const page = read("src/app/page.tsx");
  it("one explanation, no repeating trust list", () => {
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    expect(count(artefact, "data-demo-explained")).toBe(1); // Design40 caption in artefact
    expect(count(page, "data-demo-explained")).toBe(0);
    expect(page).not.toContain("data-proof-trust");
    expect(page).not.toContain("landingProof");
  });
});
