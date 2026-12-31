/**
 * REC-1 P1-B — studio preview=published parity + teddy-pill
 * occlusion (checks defined before code, 2026-12-28).
 *
 * Parity law: the Studio preview feeds the REAL guest renderer
 * (WeddingCeremony / OccasionCeremony, sealed-first) the same
 * ceremony feed a published guest receives through
 * guestInvitationSource(studioGenesisDoc, studioFilm) — for every
 * launch occasion, every catalogue design, every studio look and
 * both languages. A preview that wears a different look, hides a
 * section guests see, or shows one guests never see is F7.
 *
 * Occlusion law (R21): teddy + "lost? ask me" pill stay (the
 * teddy-vs-pill decision is Shady's, deferred) but on the Studio
 * at phone width neither may sit over the preview names/CTA at
 * the fold: the pill stacks clear of the disc's row and the
 * studio reserves safe-area so preview content scrolls clear.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  STUDIO_OCCASIONS,
  defaultStudioDraft,
  studioFilm,
  studioPreviewEvent,
  type StudioDraft,
} from "@/lib/shared/studio-draft";
import {
  guestDesignForPattern,
  studioGenesisDoc,
} from "@/lib/shared/design-studio";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";
import { guestInvitationSource } from "@/lib/invitation-design";
import { studioLookPatterns, studioLookPatch } from "@/lib/shared/studio-looks";
import { WEDDING_DESIGNS } from "@/lib/shared/wedding-design";
import { getDict } from "@/lib/i18n";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

/** Exactly what StudioPreview constructs today. */
function previewRich(draft: StudioDraft, lang: "en" | "ar") {
  const film = { ...studioFilm(draft), enabled: true };
  const patternDesign = guestDesignForPattern(draft.patternId);
  const feed = ceremonyFeedFromFilm(
    film,
    draft.occasion,
    patternDesign ?? undefined,
  );
  if (!feed) return undefined;
  const localized = localizeCeremonyFeed(feed, lang);
  return draft.occasion === "wedding"
    ? localized
    : occasionRichFromFeed(localized);
}

/** Exactly what a published guest receives (wedding-film route). */
function publishedRich(draft: StudioDraft, lang: "en" | "ar") {
  const source = guestInvitationSource(
    studioGenesisDoc(draft),
    studioFilm(draft),
  );
  const feed = ceremonyFeedFromFilm(
    source.film,
    draft.occasion,
    source.design,
  );
  if (!feed) return undefined;
  const localized = localizeCeremonyFeed(feed, lang);
  return draft.occasion === "wedding"
    ? localized
    : occasionRichFromFeed(localized);
}

function filled(draft: StudioDraft): StudioDraft {
  return {
    ...draft,
    name: "Layla & Omar",
    date: "2027-06-12T19:00",
    place: "The Palm Court, Cairo",
    inviteText: "We cannot wait to celebrate with you.",
    program: [{ time: "19:00", label: "Welcome" }],
  };
}

describe("P1-B preview = published parity (F7)", () => {
  it("every occasion default wears the published feed, EN + AR", () => {
    for (const o of STUDIO_OCCASIONS) {
      for (const lang of ["en", "ar"] as const) {
        const draft = filled(defaultStudioDraft(o.id, NOW));
        expect(previewRich(draft, lang), `${o.id}/${lang}`).toEqual(
          publishedRich(draft, lang),
        );
        expect(previewRich(draft, lang)).toBeDefined();
      }
    }
  });

  it("every wedding catalogue design previews as published", () => {
    for (const design of WEDDING_DESIGNS) {
      const draft = filled({
        ...defaultStudioDraft("wedding", NOW),
        designId: design.id,
        patternId: null,
      });
      expect(previewRich(draft, "en"), design.id).toEqual(
        publishedRich(draft, "en"),
      );
      expect(previewRich(draft, "ar"), design.id).toEqual(
        publishedRich(draft, "ar"),
      );
    }
  });

  it("every studio look (incl. more-looks) previews as published", () => {
    for (const o of STUDIO_OCCASIONS) {
      if (o.id === "wedding") continue;
      for (const look of studioLookPatterns(o.id, true)) {
        const base = filled(defaultStudioDraft(o.id, NOW));
        const draft = { ...base, ...studioLookPatch(look, base.designId) };
        expect(previewRich(draft, "en"), `${o.id}/${look.patternId}`).toEqual(
          publishedRich(draft, "en"),
        );
        expect(previewRich(draft, "ar"), `${o.id}/${look.patternId}`).toEqual(
          publishedRich(draft, "ar"),
        );
      }
    }
  });

  it("hidden sections stay hidden in preview AND published (no ghost)", () => {
    for (const o of STUDIO_OCCASIONS) {
      const draft = filled({
        ...defaultStudioDraft(o.id, NOW),
        hiddenSections: ["countdown", "location", "programme"],
      });
      const preview = previewRich(draft, "en");
      expect(preview).toEqual(publishedRich(draft, "en"));
      expect(preview?.hiddenSections).toEqual([
        "countdown",
        "location",
        "programme",
      ]);
      expect(preview?.showCountdown).toBe(false);
      expect(preview?.showMap).toBe(false);
    }
  });

  it("preview event carries the host's own name/date/text, sample only until typed", () => {
    const dict = getDict("en");
    const empty = defaultStudioDraft("wedding", NOW);
    expect(studioPreviewEvent(empty, dict.sampleNameWedding).name).toBe(
      dict.sampleNameWedding,
    );
    const draft = filled(empty);
    const event = studioPreviewEvent(draft, dict.sampleNameWedding);
    expect(event.name).toBe("Layla & Omar");
    expect(event.inviteText).toContain("celebrate");
    expect(event.eventType).toBe("wedding");
    expect(event.mealOptions).toEqual([]);
  });

  it("StudioPreview renders the real guest renderer, sealed-first, no second markup", () => {
    const src = read("src/components/studio/StudioPreview.tsx");
    expect(src).toContain("WeddingCeremony");
    expect(src).toContain("OccasionCeremony");
    expect(src.match(/alwaysSealed/g)?.length).toBe(2);
    // No price/lock/registration props on the preview face
    // (the header comment naming the ban is not a prop).
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/price|lock|register|signUp/i);
  });
});

describe("P1-B teddy pill occlusion at the studio fold (R21)", () => {
  const css = read("src/app/globals.css");
  const client = read("src/components/studio/StudioClient.tsx");

  it("neither teddy nor pill is removed", () => {
    expect(css).toContain(".ai-icon {");
    expect(css).toContain(".ai-icon-hint {");
    expect(read("src/features/ai-assistant/icon.tsx")).toContain("ai-icon-hint");
  });

  it("studio phone layout reserves safe-area under the preview", () => {
    // The preview column must carry a named safe-area hook so the
    // fixed teddy/pill row never covers preview names or the
    // guest-test toggle at the fold; content scrolls clear.
    expect(client).toContain("data-studio-safe-area");
    expect(css).toContain("[data-studio-safe-area]");
  });

  it("floating preview pill stays away while the preview is on screen", () => {
    // Before geometry (390, fold): tap pill overlapped the
    // preview 7,920px² EN / 5,940px² AR, hint 3,240/2,490,
    // disc 3,136 — names covered. The pill is for the steps;
    // at the fold it must not render over the names.
    expect(client).toContain("previewInView");
    expect(client).toContain("IntersectionObserver");
    const tap = client.slice(client.indexOf("data-studio-preview-tap") - 200);
    expect(tap).toContain("!previewInView");
  });

  it("guest-test choice follows the preview, never above the names", () => {
    const column = read("src/components/studio/StudioPreviewColumn.tsx");
    expect(column.indexOf("<StudioPreview")).toBeLessThan(
      column.indexOf("data-studio-guest-test-toggle"),
    );
  });

  it("pill stacks above the disc on studio phones instead of across the preview", () => {
    // Beside-the-disc placement stretches the pill across the
    // preview width (AR fold overlap, R21). On studio phones it
    // sits in the disc's column, above it — same words, same
    // teddy, no names covered.
    // Coherence36 union: stacking law generalised to every
    // phone surface (sample names covered too), disc column.
    expect(css).toMatch(
      /\.ai-icon-hint:not\(\[data-side\]\) \{[^}]*bottom: calc\(var\(--ai-icon-offset\)/,
    );
    expect(css).toContain("[data-studio-safe-area], [data-sample-safe-area]");
  });
});
