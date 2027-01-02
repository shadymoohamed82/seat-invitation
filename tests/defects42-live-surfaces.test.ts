import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

/**
 * Defects42 — live defects at de7a709, delete/replace pins:
 * templates dark contrast/button/badge, landing satellites,
 * sample music pill, studio AR. Each pin names the root cause
 * so the layered form cannot quietly return.
 */
describe("templates dark contrast, button shape, badge clipping", () => {
  const card = read("src/components/templates/TemplateLiveCard.tsx");
  const preview = read("src/components/templates/TemplateWorldPreview.tsx");
  const globals = read("src/app/globals.css");
  const identity = read("src/app/identity.css");

  it("world paper never carries chrome/sys ink (flips invisible in dark)", () => {
    expect(card).not.toContain("sys-muted");
    expect(card).toContain('color: "var(--w-muted)"');
    expect(card).toContain("color: design.theme.ink");
    expect(globals).toContain("display: inline-flex; align-items: center; justify-content: center;");
    expect(globals).toContain("color: var(--w-ground); background: var(--w-ink);");
    expect(globals).not.toContain(".template-start { color: var(--chrome-ink)");
  });

  it("sample badge is in flow on cards — the arch cannot clip it", () => {
    expect(preview).toContain('variant === "card"');
    expect(identity).not.toContain("[data-sample-badge] { inset-inline-start: 3rem");
    expect(preview).toContain("max-w-[calc(100%-1.5rem)]");
  });

  it("templates subline is a contrast token, not opacity", () => {
    expect(identity).toContain("color: var(--chrome-ink-2); max-inline-size: 36rem;");
  });
});

describe("landing satellites never cover the invitation words", () => {
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const page = read("src/app/page.tsx");
  const globals = read("src/app/globals.css");
  const identity = read("src/app/identity.css");

  it("the duplicate seat chip is deleted, not hidden", () => {
    expect(artefact).not.toContain("seatChip");
    expect(page).not.toContain("seatChip");
    expect(globals).not.toContain(".scene-chip-seat");
    expect(identity).not.toContain("scene-chip-seat");
  });

  it("centre leaves a gutter; cards sit in it; no dead hide layer", () => {
    expect(identity).toContain("inline-size: min(22rem, 64%)");
    expect(globals).not.toContain('[data-sys="landing"] .night-card,[data-sys="landing"] .scene-chip');
    expect(identity).toContain(".p41-hero .scene-chip-rsvp { display: none; }");
  });
});

describe("sample music pill and next bar never truncate each other", () => {
  it("pill is nowrap within the viewport in both ceremonies", () => {
    for (const p of [
      "src/components/invite/OccasionCeremony.tsx",
      "src/components/invite/WeddingCeremony.tsx",
    ]) {
      expect(read(p)).toContain("max-w-[calc(100vw-2rem)]");
      expect(read(p)).toContain("whitespace-nowrap");
    }
  });

  it("sample next bar rides above the pill zone on the invitation step", () => {
    const sample = read("src/components/templates/SamplePreview.tsx");
    expect(sample).toContain('step === "invitation" ? "calc(4.75rem + env(safe-area-inset-bottom))"');
  });
});

describe("studio AR: translated, one numeral system, aligned, not faded", () => {
  it("proLink is Arabic in the Arabic copy", () => {
    const copy = read("src/components/studio/studio-copy.ts");
    expect(copy).toContain("قاعة أو مقاعد أو وجبات أو فريق باب؟ افتح الإعداد الاحترافي");
    expect(copy.match(/Hall, seating, meals or a door team/g)).toHaveLength(1);
  });

  it("step and rail numbers use the Arabic numeral system in AR", () => {
    expect(read("src/components/studio/StudioStep.tsx")).toContain(
      'number.toLocaleString(lang === "ar" ? "ar-EG" : "en-US")',
    );
    // Rail numerals deleted (redundant with step summaries and
    // they clipped the fifth tool); step numbers stay localized.
    expect(read("src/components/studio/StudioClient.tsx")).not.toContain("{i + 1}");
  });

  it("header stacks, summary row aligns to the end, caption is solid", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    expect(client).toContain('<header className="max-w-3xl">');
    expect(read("src/components/studio/StudioStep.tsx")).toContain("min-w-0 flex-1 break-words text-end");
    const preview = read("src/components/studio/StudioPreview.tsx");
    expect(preview).toContain("justify-start");
    expect(preview).not.toContain("border-dashed");
    expect(preview).toContain("max-w-[15.5rem]");
  });
});
