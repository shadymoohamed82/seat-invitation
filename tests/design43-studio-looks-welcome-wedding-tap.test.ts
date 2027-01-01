/**
 * Design43 lane A — three deletions/completions, checks first:
 *  1. StudioWelcome is deleted whole: the occasion step's world
 *     picker already asks Q0, names/date/place are steps 2/4 —
 *     the three-question card only re-asked them. Newcomer lands
 *     on step 1 (occasion), steps always present, no welcome
 *     state, no orphan dict keys in either language.
 *  2. Look step: non-wedding worlds get their OWN catalogue
 *     (existing DESIGN_PATTERNS whose occasions include the
 *     world, curated order, choice diet 2–3, wedding seal/winter
 *     never leak in); wedding keeps its arch/seal catalogue.
 *     Picking a look writes patternId (+ catalogue id when the
 *     pattern has one) so preview = published genesis.
 *  3. Wedding preview tap-to-edit: sealed opens exactly as
 *     guests do (published behaviour), opened parts tap to the
 *     step that edits them; guests (no onPreviewTap) see the
 *     ceremony byte-for-byte as before; guest-test stays tap-free.
 *     Hint promises opening + part editing for every world.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  studioLookPatch,
  studioLookPatterns,
  studioLookSelected,
} from "@/lib/shared/studio-looks";
import { DESIGN_PATTERNS } from "@/lib/agent-design";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";
import { studioGenesisDoc } from "@/lib/shared/design-studio";
import { validateInvitationDesignDoc } from "@/lib/invitation-design";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const client = read("src/components/studio/StudioClient.tsx");
const column = read("src/components/studio/StudioPreviewColumn.tsx");
const preview = read("src/components/studio/StudioPreview.tsx");
const wedding = read("src/components/invite/WeddingCeremony.tsx");

describe("1 · StudioWelcome deleted whole, newcomer lands on step 1", () => {
  it("the component file is gone and nothing mounts or names it", () => {
    expect(existsSync(join(process.cwd(),
      "src/components/studio/StudioWelcome.tsx"))).toBe(false);
    for (const src of [client, column, preview]) {
      expect(src).not.toMatch(/StudioWelcome|welcomeOpen|WELCOME_DONE|finishWelcome/);
    }
  });

  it("steps render unconditionally; newcomer starts at occasion", () => {
    expect(client).toContain('initialOccasion ? "names" : "occasion"');
    expect(client).toContain("<StudioWorldPicker");
    expect(client).toContain("data-studio-preview-tap");
  });

  it("welcome + open-only hint keys are gone in BOTH languages", () => {
    for (const lang of ["en", "ar"] as const) {
      const d = getDict(lang) as unknown as Record<string, unknown>;
      for (const k of Object.keys(d)) {
        expect(k.startsWith("studioWelcome"), `${lang}.${k}`).toBe(false);
      }
      expect(d.studioPreviewOpenHint).toBeUndefined();
      expect(d.studioPreviewTapHint).toBeTruthy();
    }
  });
});

describe("2 · Look catalogue per non-wedding world, not wedding renamed", () => {
  const worlds = ["engagement", "birthday", "graduation"] as const;

  it("each world: 2–3 looks, distinct sets, patterns that belong to it", () => {
    const sets = worlds.map((w) => studioLookPatterns(w).map((l) => l.patternId));
    for (const [i, w] of worlds.entries()) {
      expect(sets[i].length).toBeGreaterThanOrEqual(2);
      expect(sets[i].length).toBeLessThanOrEqual(3);
      expect(new Set(sets[i]).size).toBe(sets[i].length);
      // Wedding ritual/edition never leaks into another world.
      expect(sets[i]).not.toContain("seal-envelope");
      expect(sets[i]).not.toContain("winter-night");
      for (const id of sets[i]) {
        const pattern = DESIGN_PATTERNS.find((p) => p.id === id)!;
        expect(pattern.occasions, `${w}:${id}`).toContain(w);
      }
    }
    // No two worlds share the same catalogue.
    expect(sets[0]).not.toEqual(sets[1]);
    expect(sets[0]).not.toEqual(sets[2]);
    expect(sets[1]).not.toEqual(sets[2]);
  });

  it("suggested look is first; untouched wears the occasion world (Coherence36 root 1)", () => {
    for (const w of worlds) {
      const draft = defaultStudioDraft(w, 1);
      expect(draft.designId, w).toBeNull();
      expect(draft.patternId, w).toBeNull();
      const selected = studioLookPatterns(w)
        .filter((l) => studioLookSelected(l, draft));
      expect(selected, w).toHaveLength(0);
    }
  });

  it("more-looks only ever adds same-world patterns", () => {
    for (const w of worlds) {
      for (const look of studioLookPatterns(w, true)) {
        const pattern = DESIGN_PATTERNS.find((p) => p.id === look.patternId)!;
        expect(pattern.occasions).toContain(w);
      }
    }
    expect(studioLookPatterns("engagement", true).length)
      .toBeGreaterThan(studioLookPatterns("engagement").length);
  });

  it("picking writes pattern identity the genesis doc carries exactly", () => {
    for (const w of worlds) {
      for (const look of studioLookPatterns(w, true)) {
        const draft = { ...defaultStudioDraft(w, 1),
          ...studioLookPatch(look, defaultStudioDraft(w, 1).designId) };
        expect(draft.patternId).toBe(look.patternId);
        if (look.catalogueId) expect(draft.designId).toBe(look.catalogueId);
        const doc = studioGenesisDoc(draft);
        expect(doc.patternId).toBe(look.patternId);
        expect(validateInvitationDesignDoc(doc).ok).toBe(true);
        expect(studioLookSelected(look, draft)).toBe(true);
      }
    }
  });

  it("look copy is language-pure in both languages", () => {
    for (const w of worlds) {
      for (const look of studioLookPatterns(w, true)) {
        expect(look.name.en).not.toMatch(/[\u0600-\u06FF]/);
        expect(look.why.en).not.toMatch(/[\u0600-\u06FF]/);
        expect(look.name.ar).toMatch(/[\u0600-\u06FF]/);
        expect(look.name.ar).not.toMatch(/[A-Za-z]/);
        expect(look.why.ar).not.toMatch(/[A-Za-z]/);
      }
    }
  });

  it("client: wedding catalogue only for wedding, look picker otherwise", () => {
    expect(client).toContain("StudioLookPicker");
    expect(client).toMatch(/draft\.occasion === "wedding" \? \(?\s*<WeddingDesignPicker/);
    const picker = read("src/components/studio/StudioLookPicker.tsx");
    expect(picker).toContain("studioLookPatterns");
    expect(picker).toContain("data-studio-look");
    expect(picker).not.toMatch(/arch-ivory|winter-arch|WeddingDesign/);
  });
});

describe("3 · wedding preview: seal opens, opened parts edit", () => {
  it("every studio-reachable part taps to its editor part", () => {
    expect(wedding).toContain("onPreviewTap?: (part: PreviewPart) => void");
    for (const part of ["names", "photo", "countdown", "programme",
      "location", "story", "music"] as const) {
      expect(wedding, part).toMatch(new RegExp(`(?:onPreviewTap|tap)\\("${part}"`));
    }
  });

  it("guests see published behaviour: h1, real links, music toggle", () => {
    // Names are a button only in editor preview, an h1 for guests.
    expect(wedding).toMatch(/onPreviewTap \? \([\s\S]{0,400}data-part="names"/);
    expect(wedding).toContain('namesHeadingLevel = 1'); // guests: names are the h1
    expect(wedding).toContain('const NamesHeading = namesHeadingLevel === 2 ? "h2" : "h1"');
    // Music pill edits in preview, plays/pauses for guests.
    expect(wedding).toContain('onClick={onPreviewTap ? () => onPreviewTap("music") : toggleMusic}');
    // Sealed envelope untouched: tap still opens, no edit verb.
    expect(wedding).toContain("onOpen={open}");
    const envelope = read("src/components/invite/WeddingSealedEnvelope.tsx");
    expect(envelope).not.toContain("onPreviewTap");
  });

  it("studio passes tap to BOTH ceremonies, off in guest-test; hint honest", () => {
    expect(preview.match(/onPreviewTap=\{guestTest \? undefined : onPreviewTap\}/g))
      .toHaveLength(2);
    expect(preview).toMatch(/guestTest\s*\? dict\.studioGuestTestWhat\s*: dict\.studioPreviewTapHint/);
    expect(preview).not.toContain("studioPreviewOpenHint");
    const en = getDict("en");
    expect(en.studioPreviewTapHint).toMatch(/open/i);
    expect(en.studioPreviewTapHint).toMatch(/edit/i);
    expect(getDict("ar").studioPreviewTapHint).toMatch(/[\u0600-\u06FF]/);
    expect(getDict("ar").studioPreviewTapHint).not.toMatch(/[A-Za-z]/);
  });
});
