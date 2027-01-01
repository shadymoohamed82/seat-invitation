import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Design transformation slice A (2026-12-22, spec
// public-invitation.md §3): simplify/delete first. The landing
// disclaimer is one quiet caption, not a headline paragraph;
// pricing honesty is said once; template worlds carry one
// emotional line each, never the repeated ritual skeleton;
// help/privacy open with a plain summary; studio names appear
// live inside the arch as typed. Waheed: emotion before
// features, one distinct element + one next step, choice diet.
const read = (p: string) => readFileSync(p, "utf8");
const count = (src: string, needle: string) => src.split(needle).length - 1;

describe("landing — arch doorway, one step, no paragraph wall", () => {
  const page = read("src/app/page.tsx");
  it("deletes the hint + disclaimer paragraphs; sample is one quiet caption", () => {
    expect(page).not.toContain("makeYoursHint");
    expect(page).not.toContain("demoExplained");
    // Design40: caption lives in TwoFaceArtefact, once under both faces.
    expect(count(read("src/components/design/TwoFaceArtefact.tsx"), "data-sample-caption")).toBe(1);
    // Coherence36: seal lives in the one catalogue preview.
    expect(read("src/components/templates/TemplateWorldPreview.tsx")).toContain("data-hero-seal");
    expect(page).toContain("TemplateWorldPreview");
    expect(page).toContain("data-landing-eyebrow");
  });
  it("company dinner is one quiet line, no narration", () => {
    expect(page).not.toContain("resets every day");
    expect(page).not.toContain("بتتصفّر كل يوم");
    expect(page).not.toContain("anything you try there");
  });
  it("one gold primary stays; how-it-works deleted, nothing-sent once (Design40)", () => {
    const landing = page + read("src/components/design/TwoFaceArtefact.tsx");
    expect(count(landing, "btn-primary")).toBe(1);
    expect(page).not.toContain("data-how-beats"); // dead surface named
    expect(count(page, "nothing is ever sent for you")).toBe(1); // Product41 subline carries it once
  });
});

describe("templates — four worlds, one emotional line each", () => {
  const card = read("src/components/templates/TemplateLiveCard.tsx");
  it("card drops the repeated ritual skeleton for a per-world line", () => {
    expect(card).not.toContain("journey.ritual");
    // Coherence36: the line map lives in the one catalogue.
    const catalogue = read("src/components/templates/template-catalogue.ts");
    expect(catalogue).toContain("WORLD_LINE");
    expect(card).toContain("entry.worldLine");
    for (const key of ["wedding", "engagement", "birthday", "graduation"]) {
      expect(catalogue, key).toContain(`${key}:`);
    }
  });
  it("heading before the preview; two actions per world, wedding worlds each named (Efficiency37)", () => {
    expect(card.indexOf("<h2")).toBeLessThan(card.indexOf("<TemplateWorldPreview"));
    expect(count(card, "data-world-action")).toBe(4); // guest + start, plus wedding see-it/start-world
  });
});

describe("pricing — honesty once, couple first, refund rows", () => {
  const page = read("src/app/pricing/page.tsx");
  it("founding honesty said once, in the banner (finish2: no repeated founding line)", () => {
    expect(count(page, "copy.founding")).toBe(0);
    expect(count(page, "data-pricing-honesty")).toBe(1);
    expect(page).toContain("These founding amounts show what opening will cost");
    expect(page).toContain("no payment is taken here yet");
    expect(page).toContain("مبالغ التأسيس دي");
  });
  it("amount lines use gap spacing, no logical-margin defect in LTR amounts", () => {
    expect(page).not.toContain("ms-2 align-middle");
  });
  it("refund terms are short rows, not a bullet wall", () => {
    const terms = read("src/components/trust/RefundTerms.tsx");
    expect(terms).toContain("data-refund-row");
    expect(terms).not.toContain("list-disc");
  });
});

describe("help/privacy — editorial summary first, grouped questions", () => {
  it("privacy opens with باختصار / In short before the sections", () => {
    const page = read("src/app/privacy/page.tsx");
    expect(page).toContain("data-editorial-summary");
    expect(page).toContain("باختصار");
    expect(page.indexOf("data-editorial-summary")).toBeLessThan(
      page.indexOf("c.promiseTitle"),
    );
  });
  it("help opens with the summary and groups journeys by person", () => {
    const page = read("src/app/help/page.tsx");
    expect(page).toContain("data-editorial-summary");
    expect(page).toContain("باختصار");
    expect(page).toContain("data-help-group");
    expect(page).toContain("data-help-journey");
  });
});

describe("studio entry — names live inside the world object as typed", () => {
  it("world picker + live preview carry the typed name; welcome deleted", () => {
    // Design43: StudioWelcome (arch preview + ticks) deleted —
    // the name lives in each world's closed object (picker)
    // and in the real guest preview beside the steps.
    const client = read("src/components/studio/StudioClient.tsx");
    expect(client).toContain("<StudioWorldPicker");
    expect(client).toContain("hostName={draft.name}");
    expect(client).not.toContain("StudioWelcome");
    expect(read("src/components/studio/StudioWorldPicker.tsx"))
      .toContain("sealInitials(name)");
  });
});
