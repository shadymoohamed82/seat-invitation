import { describe, it, expect } from "vitest";
import fs from "node:fs";
const read = (p: string) => fs.readFileSync(p, "utf8");
const weddingCss = read("src/components/invite/wedding-ceremony.module.css");
const occasionCss = read("src/components/invite/occasion-worlds.module.css");
const motif = read("src/components/invite/OccasionMotif.tsx");
const samplePage = read("src/app/templates/sample/[key]/page.tsx");
const samplePreview = read("src/components/templates/SamplePreview.tsx");
const weddingSample = read("src/components/invite/WeddingSampleCeremony.tsx");
const occasionCeremony = read("src/components/invite/OccasionCeremony.tsx");

describe("efficiency37 art gate: dirty signals absent", () => {
  it("linen is cloth, not graph paper", () => {
    expect(weddingCss).not.toMatch(/repeating-linear-gradient\(0deg, color-mix\(in srgb, var\(--w-ink\) [456]%.*transparent 1px 4px\)/);
    expect(weddingCss).not.toContain("border-style: dashed");
  });
  it("kosha velvet has no curtain stripes; roses are not donuts", () => {
    expect(weddingCss).not.toContain("rgba(0, 0, 0, 0.3) 0 18px");
    const worlds = read("src/components/invite/wedding-worlds.tsx");
    expect(worlds).not.toContain("r * 0.58");
  });
  it("dusk is a scene: sky + palm horizon, sun-disc layer deleted", () => {
    expect(weddingCss).not.toContain("duskSun");
    expect(weddingCss).toContain(".sceneFoot");
    expect(weddingCss).toMatch(/worldDusk \.paper \{[^}]*linear-gradient\(180deg/);
  });
  it("no lime pill inside invitation art", () => {
    expect(weddingCss).not.toMatch(/\.tapPill,\s*\n\.replyVerb \{[^}]*--vivid/);
    expect(occasionCeremony).not.toContain('background: "var(--vivid)"');
  });
  it("birthday confetti is one designed system, no lime/blue random dots", () => {
    expect(occasionCss).not.toContain("#c8f542");
    expect(occasionCss).not.toContain("#7dd7ff");
  });
  it("graduation/engagement motifs are scenes, not clip-art icons", () => {
    expect(motif).not.toMatch(/mortarboard|crest/i);
  });
  it("sample: compact header, invitation next, no phone frame (WorldClass39 mobile)", () => {
    expect(samplePreview).not.toContain("rounded-[2.5rem]");
    expect(samplePage.indexOf("<h1")).toBeLessThan(samplePage.indexOf("<SamplePreview"));
    expect(samplePage.indexOf("<SamplePreview")).toBeLessThan(samplePage.indexOf("data-template-journey"));
  });
  it("sample wedding hero is not the empty hall, no disclaimer on art", () => {
    expect(weddingSample).not.toContain('"/imagery/weddings.jpg"');
    expect(weddingSample).not.toContain("caption: dict.samplePreviewBadge");
  });
});

describe("efficiency37 matrix: confirmed guest can withdraw", () => {
  it("entry card wires two-tap withdraw, never for arrived/waiting", () => {
    const card = read("src/components/invite/EntryCard.tsx");
    const flow = read("src/components/InviteFlow.tsx");
    expect(card).toContain("onWithdraw");
    expect(card).toContain("withdrawArmed");
    expect(flow).toContain("onWithdraw={guest.status === \"ARRIVED\" ? undefined : decline}");
  });
});
