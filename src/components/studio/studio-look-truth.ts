/**
 * Studio look-name truth (Coherence36 lane B).
 *
 * One template identity from picker card → step summary →
 * preview → published invitation. The wedding catalogue ids
 * (arch-ivory / garden-dusk / quiet-line) were rebuilt as
 * wedding WORLDS in Invite35 (The Linen Letter / Night of the
 * Kosha / The Dusk Bank), but a non-wedding draft still carries
 * one of those ids as its untouched suggestion. Naming a fresh
 * birthday/engagement draft "Night of the Kosha" (or a
 * graduation "The Dusk Bank") in the Look step summary was the
 * scattered-templates defect: the picker card said Garden
 * Letter / Quiet Editorial, the summary said a wedding world,
 * the world picker said Party Poster / Rose Garden.
 *
 * Resolution, in order (Coherence36 root fix):
 *  1. A confirmed pattern names itself (every occasion).
 *  2. Wedding: the catalogue design's world name.
 *  3. Non-wedding, no pattern: the occasion itself — the draft
 *     wears its own occasion world (designId null), no picker
 *     card is selected, and the summary must not claim a look
 *     (or a wedding world) the preview does not show.
 */
import type { Dict, Lang } from "@/lib/i18n-client";
import { WEDDING_DESIGNS } from "@/lib/shared/wedding-design";
import { studioPatternName } from "@/lib/shared/studio-looks";
import type { StudioDraft } from "@/lib/shared/studio-draft";

export function studioLookName(
  draft: Pick<StudioDraft, "occasion" | "designId" | "patternId">,
  dict: Dict,
  lang: Lang,
): string {
  const pattern = studioPatternName(draft.patternId, lang);
  if (pattern) return pattern;
  if (draft.occasion === "wedding") {
    const design = WEDDING_DESIGNS.find((d) => d.id === draft.designId);
    return dict[design?.nameKey ?? "designArchIvory"];
  }
  // Untouched non-wedding: occasion world stands, no card
  // selected. Naming a suggested look — or a wedding world —
  // would claim a look the preview does not show.
  const occasionKey = {
    engagement: "starterEngagementName",
    birthday: "starterBirthdayName",
    graduation: "starterGraduationName",
  } as const;
  return dict[occasionKey[draft.occasion]];
}
