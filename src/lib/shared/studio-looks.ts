/**
 * Studio Look catalogue for the non-wedding worlds (Design43).
 *
 * Screens-before-code: the Look step shows 2–3 cards per world,
 * each card the world's own closed-object motif (engagement
 * ribbon, birthday candles, graduation folio — never the wedding
 * arch/seal) over the look's measured 60-30-10 ground, the
 * host's name in the look's type voice, the look's name and one
 * plain line in the host's language, a suggested badge on the
 * first card. One distinct element (the name), one next step
 * (pick, then Details), choice diet, calm.
 *
 * Data is the existing DESIGN_PATTERNS allowlist — no new look
 * vocabulary, no wedding catalogue renamed. A look belongs to a
 * world only when the pattern's own `occasions` say so; the
 * curated order puts the world's untouched default first
 * (engagement/birthday: Garden Letter = garden-dusk;
 * graduation: Quiet Editorial = quiet-line), so a fresh draft
 * always shows exactly one selected card. Picking writes the
 * pattern identity the publish genesis already carries
 * (studioGenesisDoc), so preview = published, server-validated.
 * Wedding keeps its own arch/seal catalogue (WeddingDesignPicker)
 * and is deliberately absent here: gold arch is wedding-only.
 */
import { DESIGN_PATTERNS } from "../agent-design";
import type { VenueTheme } from "@/lib/types";
import type { WeddingDesignId } from "./wedding-design";
import type { StudioDraft, StudioOccasion } from "./studio-draft";

export type StudioLookWorld = Exclude<StudioOccasion, "wedding">;

export interface StudioLook {
  patternId: string;
  catalogueId: WeddingDesignId | null;
  name: { en: string; ar: string };
  why: { en: string; ar: string };
  theme: VenueTheme;
  nameStyle: "script" | "serif" | "modern";
  motif: string;
}

/** Curated per world, suggested first; beyond three waits
 *  behind "more looks" (engagement's Courtyard Dawn). The
 *  first view already differs per world — engagement reads
 *  romantic-editorial (garden / salon / manuscript), birthday
 *  photo-first playful (garden / courtyard / salon),
 *  graduation paper-or-foil. Every
 *  id's pattern must list the world in its occasions — pinned
 *  in tests/design43, so data and catalogue cannot drift. */
const LOOK_ORDER: Record<StudioLookWorld, readonly string[]> = {
  engagement: ["garden-letter", "rosewood-salon", "olive-manuscript", "courtyard-dawn"],
  birthday: ["garden-letter", "courtyard-dawn", "rosewood-salon"],
  graduation: ["quiet-editorial", "midnight-foil"],
};

const FIRST_VIEW = 3;

export function studioLookPatterns(
  world: StudioLookWorld,
  all = false,
): StudioLook[] {
  const ids = all ? LOOK_ORDER[world] : LOOK_ORDER[world].slice(0, FIRST_VIEW);
  return ids.flatMap((id) => {
    const p = DESIGN_PATTERNS.find((pattern) => pattern.id === id);
    if (!p || !p.occasions.includes(world)) return [];
    return [{
      patternId: p.id,
      catalogueId: p.catalogueId,
      name: p.name,
      why: p.why,
      theme: p.theme,
      nameStyle: p.nameStyle,
      motif: p.motif,
    }];
  });
}

/** Selected = the confirmed pattern, or (no pattern yet) the
 *  catalogue design the draft already wears. Exactly one card
 *  is selected on a fresh draft of every world. */
export function studioLookSelected(
  look: StudioLook,
  draft: Pick<StudioDraft, "patternId" | "designId">,
): boolean {
  if (draft.patternId) return draft.patternId === look.patternId;
  return look.catalogueId !== null && look.catalogueId === draft.designId;
}

/** The draft patch a pick writes — same law as a confirmed
 *  teddy direction: pattern identity, plus its catalogue id
 *  when it has one; a pattern-only look keeps the design id
 *  the film already carries (genesis keeps the pattern while
 *  the film design stands). */
export function studioLookPatch(
  look: StudioLook,
  currentDesignId: WeddingDesignId,
): Pick<StudioDraft, "patternId" | "designId"> {
  return {
    patternId: look.patternId,
    designId: look.catalogueId ?? currentDesignId,
  };
}

/** Any confirmed pattern's name for the Look step summary —
 *  including a hand-touched look carried across a world switch,
 *  named honestly even when it is not in this world's cards. */
export function studioPatternName(
  patternId: string | null | undefined,
  lang: "en" | "ar",
): string | null {
  const p = DESIGN_PATTERNS.find((pattern) => pattern.id === patternId);
  return p ? p.name[lang] : null;
}

/** Whether "more looks" has anything honest to reveal. */
export function studioHasMoreLooks(world: StudioLookWorld): boolean {
  return LOOK_ORDER[world].length > FIRST_VIEW;
}
