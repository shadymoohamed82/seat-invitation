/**
 * Leap slice B — worlds/doors visible exterior.
 * Each world specialized at entry: plain who-it-is-for, the guest
 * ritual in that world's words, preview = the real invitation as
 * the gold step, edit/share journey visible. Copy is leaf-local
 * bilingual (dicts untouched) and held to EN/AR purity.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SAMPLE_KEYS } from "@/lib/shared/template-sample";
import { worldJourney, PERSONA_SAMPLE } from "@/lib/shared/world-journey";

const read = (p: string) => readFileSync(p, "utf8");
const ARABIC = /[؀-ۿ]/;
const LATIN = /[A-Za-z]/;

describe("world journey copy leaf", () => {
  it("covers every sample key, both languages, purity held", () => {
    for (const key of SAMPLE_KEYS) {
      for (const lang of ["en", "ar"] as const) {
        const j = worldJourney(key, lang);
        const strings = [
          j.who, j.ritual, j.previewLabel, j.optIns, j.shortJourney,
          j.afterLook, ...j.steps.flatMap((s) => [s.title, s.what]),
        ];
        expect(j.steps, `${key}:${lang} steps`).toHaveLength(3);
        for (const s of strings) {
          expect(s.trim().length, `${key}:${lang}`).toBeGreaterThan(3);
          if (lang === "en") expect(s, `${key} en purity`).not.toMatch(ARABIC);
          else expect(s, `${key} ar purity`).not.toMatch(LATIN);
        }
      }
    }
  });

  it("one-link share belongs only to family worlds", () => {
    for (const key of SAMPLE_KEYS) {
      const en = worldJourney(key, "en");
      const all = [en.ritual, en.shortJourney, ...en.steps.map((s) => `${s.title} ${s.what}`)].join(" ");
      const family = !["annual-dinner", "conference", "halls"].includes(key);
      expect(/one link/i.test(all), key).toBe(family);
    }
  });

  it("wedding default is invitation + reply, extras opt-in only", () => {
    const en = worldJourney("wedding", "en");
    expect(en.ritual).toMatch(/seal/i);
    expect(en.optIns).toMatch(/only if you want/i);
    expect(en.steps[2].what).toMatch(/nothing to show/i);
  });

  it("professional worlds speak attendees / guest list / client night", () => {
    expect(worldJourney("conference", "en").who).toMatch(/attendee/i);
    expect(worldJourney("annual-dinner", "en").steps[1].what).toMatch(/guest list/i);
    expect(worldJourney("halls", "en").who).toMatch(/hall owner/i);
    expect(worldJourney("halls", "en").previewLabel).not.toMatch(/invitation/i);
  });

  it("no price, lock or registration copy anywhere in the leaf", () => {
    for (const key of SAMPLE_KEYS) {
      for (const lang of ["en", "ar"] as const) {
        const j = worldJourney(key, lang);
        const all = JSON.stringify(j);
        expect(all, `${key}:${lang}`).not.toMatch(/price|pay|lock|register|sign up/i);
      }
    }
  });

  it("every persona door maps to its own sample", () => {
    expect(PERSONA_SAMPLE).toEqual({
      weddings: "wedding",
      companies: "annual-dinner",
      conferences: "conference",
      halls: "halls",
    });
  });
});

describe("persona doors: every world has its panel", () => {
  it("templates page renders PersonaWorld for any persona, with lang", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).toContain("<PersonaWorld persona={persona} dict={dict} lang={lang} />");
    expect(page).not.toContain('persona === "halls" || persona === "conferences"');
  });

  it("panel: who, ritual, journey rows, opt-ins, preview link", () => {
    const panel = read("src/app/templates/PersonaWorld.tsx");
    for (const needle of [
      "world-panel", "worldVars", "data-persona-world", "worldJourney",
      "journey.who", "journey.ritual", "journey.optIns",
      "journey.previewLabel", "sampleHref", "min-h-11",
      // halls/conferences keep their dict rows (close-slice1 pin)
      "hallWorld", "confWorld",
    ]) expect(panel, needle).toContain(needle);
    expect(panel).not.toContain("builtin-wedding");
    expect(panel).not.toContain("builtin-annual-dinner");
  });
});

describe("gallery card: preview is the real invitation, gold step", () => {
  it("gold opens the invitation; start is the quiet step", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    expect(card).toContain("worldJourney");
    // Preview label names the guest action for AT; the visible
    // honesty cue is the Sample badge on the miniature itself
    // (design transformation 2026-12-22 — no duplicate CTA bar).
    // Axe gate 2026-12-22 (WCAG 2.5.3): the label rides as an
    // sr-only prefix, NOT aria-label — an aria-label excluding
    // the card's visible text from its accessible name is a
    // serious axe violation (label-content-name-mismatch).
    expect(card).toContain("`${journey.previewLabel}: ${starterName} — `");
    expect(card).not.toContain("aria-label={`${journey?.previewLabel");
    const preview = read("src/components/templates/TemplateWorldPreview.tsx");
    expect(preview).toContain('data-sample-badge');
    expect(preview).toContain('lang === "ar" ? "نموذج" : "Sample"');
    expect(card).not.toContain("journey.shortJourney"); // T1-T4 declutter: ritual bar already says it; body keeps desc + start
    expect(card).not.toContain("samplePreviewBadge"); // T1-T4: badge removed from card; sample page carries the honesty line
    // T1-T4: the miniature itself is the one preview step (no
    // duplicate gold CTA); quiet link targets creation.
    expect(card.match(/sampleHrefFor\(entry\.key/g)?.length).toBe(2); // Efficiency37: card preview + per-wedding-world see-it
    expect(card).not.toContain("btn-primary");
    // Design transformation 2026-12-22 §3.2 supersedes the leap
    // rank: start is the primary step, the miniature tap is the
    // quiet guest action — still exactly two actions, min-h-11.
    expect(card).toContain("data-world-action=\"start\"");
    expect(card).toContain("data-world-action=\"guest\"");
    expect(card).toContain('className="sys-link"'); // 44px floor in the system
    expect(card).toContain('className="template-start btn-secondary"');
    expect(card).toContain("copy.startWith"); // Efficiency37 named start
  });
});

describe("sample page: ritual first, journey after the phone", () => {
  it("ritual line, local journey steps, honesty + back door kept", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page).toContain("worldJourney(def.key, lang)");
    expect(page).toContain("journey.ritual");
    expect(page).toContain("journey.afterLook");
    expect(page).toContain("journey.steps");
    expect(page).not.toContain("samplePreviewWhat"); // Efficiency37: one promise, repeated paragraphs deleted
    expect(page).toContain("data-sample-make-yours");
    expect(page).toContain("entry.backHref");
    // Journey section renders after the phone preview.
    expect(page.indexOf("SamplePreview")).toBeLessThan(page.indexOf("journey.afterLook"));
  });
});

describe("solutions: worlds wear their own ground", () => {
  it("index cards: world vars, motif, photo, who, ritual, preview", () => {
    const page = read("src/app/solutions/page.tsx");
    for (const needle of [
      "solution-world-card", "worldVars", "occasionWorld",
      "TemplateWorldPreview", "worldJourney", "journey.who",
      "journey.previewLabel", "sampleHrefFor",
    ]) expect(page, needle).toContain(needle);
    // Rebuild38: index cards carry who only; ritual lives on
    // the world's own page/sample, not repeated on the index.
    expect(page).not.toContain("{journey.ritual}");
  });

  it("solution view: preview label + journey strip, one gold only", () => {
    const view = read("src/app/solutions/SolutionView.tsx");
    expect(view).toContain("worldJourney(solution.sample, lang)");
    expect(view).toContain("journey.previewLabel");
    expect(view).toContain("journey.steps");
    expect(view.match(/btn-primary/g)).toHaveLength(1);
    expect(view).toContain("solution-next-step");
  });
});
