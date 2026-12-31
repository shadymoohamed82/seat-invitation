/**
 * Coherence36 lane B — catalogue/preview parity characterisation.
 * A fresh draft of every launch occasion must name ONE look:
 * the picker card that renders selected, the Look-step summary,
 * and (wedding) the world the guest ceremony opens. Before the
 * fix, fresh engagement/birthday drafts summarised as the
 * wedding world "Night of the Kosha" and graduation as "The
 * Dusk Bank", while their picker cards said Garden Letter /
 * Quiet Editorial — scattered template identity.
 */
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import { defaultStudioDraft, STUDIO_OCCASIONS } from "@/lib/shared/studio-draft";
import {
  studioLookPatterns,
  studioLookSelected,
} from "@/lib/shared/studio-looks";
import { studioLookName } from "@/components/studio/studio-look-truth";

const WEDDING_WORLD_NAMES = [
  "The Linen Letter", "Night of the Kosha", "The Dusk Bank",
  "رسالة الكتّان", "ليلة الكوشة", "ضفّة المغرب",
];

describe("studio look-name truth", () => {
  it("fresh non-wedding drafts wear their occasion world: no card selected, no wedding name", () => {
    // Coherence36 union root: untouched designId/patternId null;
    // picker cards are alternatives, summary names the occasion,
    // preview/published wear the occasion world.
    for (const def of STUDIO_OCCASIONS) {
      if (def.id === "wedding") continue;
      const draft = defaultStudioDraft(def.id, 0);
      expect(draft.designId, def.id).toBeNull();
      expect(draft.patternId, def.id).toBeNull();
      const selected = studioLookPatterns(def.id, true)
        .filter((look) => studioLookSelected(look, draft));
      expect(selected, def.id).toHaveLength(0);
      for (const lang of ["en", "ar"] as const) {
        const name = studioLookName(draft, getDict(lang), lang);
        expect(name, `${def.id}/${lang}`).toBe(getDict(lang)[def.nameKey]);
        expect(WEDDING_WORLD_NAMES).not.toContain(name);
      }
    }
  });

  it("fresh wedding draft names its catalogue world in both languages", () => {
    const draft = defaultStudioDraft("wedding", 0);
    expect(studioLookName(draft, getDict("en"), "en")).toBe("The Linen Letter");
    expect(studioLookName(draft, getDict("ar"), "ar")).toBe("رسالة الكتّان");
  });

  it("a confirmed pattern names itself on every occasion", () => {
    const draft = { ...defaultStudioDraft("birthday", 0), patternId: "courtyard-dawn" };
    expect(studioLookName(draft, getDict("en"), "en")).toBe("Courtyard Dawn");
    expect(studioLookName(draft, getDict("ar"), "ar")).toBe("فجر الفناء");
  });

  it("StudioClient summary consumes the one resolver, not the wedding catalogue", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/components/studio/StudioClient.tsx", "utf8");
    expect(src).toContain("studioLookName(draft, dict, lang)");
    expect(src).not.toContain("studioPatternName");
  });
});
