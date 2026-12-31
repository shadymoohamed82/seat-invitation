/**
 * Coherence36 union — remaining-root characterisation.
 * Shady 2026-12-31: invitations scattered, templates wrong.
 * One identity per occasion from picker → summary → preview →
 * published, and no wedding palette on a non-wedding ceremony
 * absent a confirmed pattern (including already-published
 * garden-dusk/quiet-line films from the old defaults).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import {
  defaultStudioDraft, parseStudioDraft, repickStudioOccasion,
  serializeStudioDraft, studioCreateBody, studioFilm,
  STUDIO_OCCASIONS,
} from "@/lib/shared/studio-draft";
import {
  studioLookPatch, studioLookPatterns, studioLookSelected,
} from "@/lib/shared/studio-looks";
import { studioLookName } from "@/components/studio/studio-look-truth";
import { ceremonyFeedFromFilm } from "@/lib/shared/ceremony-feed";
import { guestDesignForPattern } from "@/lib/shared/design-studio";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import { DESIGN_PATTERNS, proposalForPattern, reviewDesignProposal } from "@/lib/agent-design";
import { WEDDING_DESIGNS } from "@/lib/shared/wedding-design";
import { guestInvitationSource } from "@/lib/invitation-design";
import { localizedHref } from "@/lib/shared/public-lang";
import {
  occasionEditorSections, previewPartSection,
} from "@/lib/shared/invitation-editor";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const NOW = 1_800_000_000_000;

describe("picker = summary = preview = published, every launch occasion", () => {
  it("fresh drafts: wedding catalogue, others occasion world (null/null)", () => {
    for (const def of STUDIO_OCCASIONS) {
      const draft = { ...defaultStudioDraft(def.id, NOW), name: "Sample" };
      const film = studioFilm(draft);
      const feed = ceremonyFeedFromFilm(
        { ...film, storyEn: "Ours." }, def.id,
        guestDesignForPattern(draft.patternId) ?? undefined,
      );
      const body = studioCreateBody(
        { ...draft, date: "2027-06-01T19:00" }, getDict("en"), "en",
      );
      if (def.id === "wedding") {
        expect(draft.designId).toBe("arch-ivory");
        expect(film.designId).toBe("arch-ivory");
        expect(feed?.designId).toBe("arch-ivory");
        expect(feed?.design?.theme.bg).toBe(
          WEDDING_DESIGNS[0].theme.bg,
        );
        expect(body.designId).toBe("arch-ivory");
        expect(studioLookName(draft, getDict("en"), "en"))
          .toBe("The Linen Letter");
      } else {
        expect(draft.designId, def.id).toBeNull();
        expect(draft.patternId, def.id).toBeNull();
        expect(film.designId, def.id).toBeNull();
        expect(feed?.designId, def.id).toBeNull();
        expect(feed?.design, def.id).toBeNull();
        expect("designId" in body, def.id).toBe(false);
        expect(
          studioLookPatterns(def.id, true)
            .filter((look) => studioLookSelected(look, draft)),
          def.id,
        ).toHaveLength(0);
        expect(studioLookName(draft, getDict("en"), "en"))
          .toBe(getDict("en")[def.nameKey]);
      }
    }
  });

  it("picking a non-wedding look writes pattern only, summary+feed follow", () => {
    for (const def of STUDIO_OCCASIONS) {
      if (def.id === "wedding") continue;
      const draft = defaultStudioDraft(def.id, NOW);
      const look = studioLookPatterns(def.id, true)[0];
      const picked = { ...draft, ...studioLookPatch(look, draft.designId) };
      expect(picked.designId, def.id).toBeNull();
      expect(picked.patternId).toBe(look.patternId);
      expect(studioLookSelected(look, picked)).toBe(true);
      expect(studioLookName(picked, getDict("en"), "en"))
        .toBe(look.name.en);
      const feed = ceremonyFeedFromFilm(
        { ...studioFilm(picked), storyEn: "Ours." }, def.id,
        guestDesignForPattern(picked.patternId) ?? undefined,
      );
      expect(feed?.design?.theme).toEqual(look.theme);
      expect(feed?.designId).toBeNull();
    }
  });

  it("re-pick: untouched follows the world, hand wedding design rides inert", () => {
    const birthday = repickStudioOccasion(
      defaultStudioDraft("wedding", NOW), "birthday",
    );
    expect(birthday.designId).toBeNull();
    expect(studioFilm(birthday).designId).toBeNull();
    const back = repickStudioOccasion(birthday, "wedding");
    expect(back.designId).toBe("arch-ivory");
    const hand = repickStudioOccasion(
      { ...defaultStudioDraft("wedding", NOW), designId: "garden-dusk" as const },
      "graduation",
    );
    // Kept for the switch back, never dresses the graduation.
    expect(hand.designId).toBe("garden-dusk");
    expect(studioFilm(hand).designId).toBeNull();
    const feed = ceremonyFeedFromFilm(
      { ...studioFilm(hand), storyEn: "Ours." }, "graduation",
    );
    expect(feed?.design).toBeNull();
  });

  it("legacy local draft with wedding suggestion restores untouched", () => {
    const legacy = {
      ...defaultStudioDraft("birthday", NOW),
      name: "Mona", designId: "garden-dusk" as const,
    };
    const parsed = parseStudioDraft(serializeStudioDraft(legacy), NOW);
    expect(parsed?.designId).toBeNull();
    expect(parsed?.patternId).toBeNull();
  });
});

describe("already-published non-wedding films wear no wedding palette", () => {
  it("garden-dusk/quiet-line absent confirmed pattern: feed + guest source null", () => {
    for (const occasion of ["engagement", "birthday", "graduation", "henna"]) {
      for (const designId of ["garden-dusk", "quiet-line"] as const) {
        const film = { ...emptyWeddingFilm(), designId, storyEn: "Ours." };
        const feed = ceremonyFeedFromFilm(film, occasion);
        expect(feed?.design, `${occasion}/${designId}`).toBeNull();
        expect(feed?.designId).toBeNull();
        expect(guestInvitationSource(null, film, occasion).design)
          .toBeNull();
      }
    }
    const weddingFilm = {
      ...emptyWeddingFilm(), designId: "garden-dusk" as const,
      storyEn: "Ours.",
    };
    expect(ceremonyFeedFromFilm(weddingFilm, "wedding")?.design?.theme.bg)
      .toBe("#0D2A20");
    expect(guestInvitationSource(null, weddingFilm, "wedding").design)
      .not.toBeNull();
  });

  it("garden-letter/quiet-editorial decoupled: own light theme, no catalogue id", () => {
    for (const id of ["garden-letter", "quiet-editorial"]) {
      const pattern = DESIGN_PATTERNS.find((p) => p.id === id)!;
      expect(pattern.catalogueId, id).toBeNull();
      expect(pattern.groundTone).toBe("light");
      for (const design of WEDDING_DESIGNS) {
        expect(pattern.theme.bg, id).not.toBe(design.theme.bg);
      }
      const proposal = proposalForPattern(id)!;
      expect(reviewDesignProposal(proposal).ok, id).toBe(true);
    }
  });
});

describe("sample/link/editor parity roots", () => {
  it("sample links carry language; Christmas + TodayHero thread it", () => {
    expect(localizedHref("/templates/sample/wedding?design=winter-arch", "en"))
      .toBe("/en/templates/sample/wedding?design=winter-arch");
    expect(localizedHref("/templates/sample/conference", "ar"))
      .toBe("/ar/templates/sample/conference");
    for (const file of [
      "src/components/design/ChristmasEdition.tsx",
      "src/components/design/ChristmasStartPaths.tsx",
      "src/components/design/EditionRibbon.tsx",
      "src/app/home/TodayHero.tsx",
      "src/components/new-event/EventDetails.tsx",
    ]) {
      expect(read(file), file).toContain("localizedHref(");
      expect(read(file), file).not.toMatch(/href="\/templates\/sample/);
    }
  });

  it("professional sample depicts through the published masthead", () => {
    const sample = read("src/components/templates/SamplePreview.tsx");
    expect(sample).toContain("InvitationMasthead");
    expect(sample).toContain("data-sample-masthead");
    expect(sample).not.toContain("TemplateWorldPreview");
    const masthead = read("src/components/invite/InvitationMasthead.tsx");
    expect(masthead).toContain("eventTypeStandingReception");
  });

  it("wedding picker mini-previews consume the catalogue depiction", () => {
    const picker = read("src/components/design/WeddingDesignPicker.tsx");
    expect(picker).toContain("TemplateWorldPreview");
    expect(picker).toContain('catalogueEntry("wedding")');
    expect(picker).toContain('variant="picker"');
  });

  it("guest-view back link is 44px and badge wears sample grammar", () => {
    const guest = read("src/components/invite/GuestViewSample.tsx");
    expect(guest).toContain("inline-flex min-h-11 items-center px-2");
    expect(guest).toContain("bg-[var(--chrome-surface)] px-2.5 py-1");
  });

  it("details/gifts tap-edit parity, editor sections guest-true", () => {
    expect(previewPartSection("details")).toBe("details");
    expect(previewPartSection("gifts")).toBe("gifts");
    for (const key of ["engagement", "birthday", "graduation"]) {
      expect(occasionEditorSections(key)).toContain("details");
      expect(occasionEditorSections(key)).toContain("gifts");
      expect(occasionEditorSections(key)).toContain("story");
      expect(occasionEditorSections(key)).not.toContain("hall");
    }
    expect(read("src/components/invite/WeddingCeremony.tsx"))
      .toContain('tap("details"');
    expect(read("src/components/invite/WeddingCeremony.tsx"))
      .toContain('tap("gifts"');
    expect(read("src/components/invite/OccasionCeremonySections.tsx"))
      .toContain('tap("details")');
    expect(read("src/components/invite/OccasionCeremonySections.tsx"))
      .toContain('tap("gifts")');
  });
});
