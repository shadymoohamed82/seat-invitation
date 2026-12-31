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
 * curated order puts the suggested alternative first
 * (engagement/birthday: Garden Letter; graduation: Quiet
 * Editorial — both decoupled from the wedding catalogue,
 * Coherence36). Untouched, NO card is selected: the draft
 * wears its own occasion world (designId/patternId null),
 * exactly what the preview and the published invitation show.
 * Picking writes the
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

/** Selected = the confirmed pattern only. A wedding catalogue
 *  id never selects a non-wedding look (Coherence36 root: the
 *  old garden-dusk/quiet-line defaults made Garden Letter /
 *  Quiet Editorial read selected while the preview wore a
 *  wedding world). Untouched = occasion world, none selected. */
export function studioLookSelected(
  look: StudioLook,
  draft: Pick<StudioDraft, "patternId" | "designId">,
): boolean {
  return draft.patternId != null && draft.patternId === look.patternId;
}

/** The draft patch a pick writes — pattern identity only.
 *  Non-wedding looks never write a wedding catalogue id into
 *  the draft (Coherence36); designId stays whatever wedding
 *  choice rides inert across a re-pick, or null untouched. */
export function studioLookPatch(
  look: StudioLook,
  currentDesignId: WeddingDesignId | null,
): Pick<StudioDraft, "patternId" | "designId"> {
  return { patternId: look.patternId, designId: currentDesignId };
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
