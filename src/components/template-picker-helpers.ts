/**
 * Template-picker pure helpers — extracted verbatim from
 * src/components/TemplatePicker.tsx (check11 slice A, god-file
 * ratchet): the starter-template id scheme, its dictionary keys,
 * and the last-write-wins select sequence guard. TemplatePicker
 * re-exports every symbol, so callers and tests are unchanged.
 */
import type { BuiltinTemplateKey } from "@/lib/shared/template-types";
import type { Dict } from "@/lib/i18n-client";

/**
 * Step 5 (integration round, D3) — the starter-template id scheme.
 * A starter's id is `builtin-<key>`; the key is what the picker
 * uses to render the localized name + description from the
 * dictionary. Exported so the mapping itself is unit-testable
 * without rendering (an unknown id is never a starter).
 */
export function builtinKeyFromId(id: string): BuiltinTemplateKey | null {
  if (!id.startsWith("builtin-")) return null;
  const key = id.slice("builtin-".length);
  return key === "annual-dinner" ||
    key === "wedding" ||
    key === "engagement" ||
    key === "katb-kitab" ||
    key === "henna" ||
    key === "birthday" ||
    key === "graduation" ||
    key === "baby-shower" ||
    key === "standing-reception" ||
    key === "conference"
    ? key
    : null;
}

const STARTER_NAME_KEYS: Record<BuiltinTemplateKey, keyof Dict> = {
  "annual-dinner": "starterAnnualDinnerName",
  wedding: "starterWeddingName",
  engagement: "starterEngagementName",
  "katb-kitab": "starterKatbKitabName",
  henna: "starterHennaName",
  birthday: "starterBirthdayName",
  graduation: "starterGraduationName",
  "baby-shower": "starterBabyShowerName",
  "standing-reception": "starterStandingReceptionName",
  conference: "starterConferenceName",
};

const STARTER_DESC_KEYS: Record<BuiltinTemplateKey, keyof Dict> = {
  "annual-dinner": "starterAnnualDinnerDesc",
  wedding: "starterWeddingDesc",
  engagement: "starterEngagementDesc",
  "katb-kitab": "starterKatbKitabDesc",
  henna: "starterHennaDesc",
  birthday: "starterBirthdayDesc",
  graduation: "starterGraduationDesc",
  "baby-shower": "starterBabyShowerDesc",
  "standing-reception": "starterStandingReceptionDesc",
  conference: "starterConferenceDesc",
};

export function starterNameKey(key: BuiltinTemplateKey): keyof Dict {
  return STARTER_NAME_KEYS[key];
}

export function starterDescKey(key: BuiltinTemplateKey): keyof Dict {
  return STARTER_DESC_KEYS[key];
}

/**
 * Step 1 (integration round) — last-write-wins for template
 * selects. The ?template= pre-select and a row tap are two async
 * selects racing the same onSelect: a slow pre-select resolving
 * after a tap must not clobber the tap. The picker holds one of
 * these in a ref; each select takes the next sequence number, and
 * only the select holding the newest number may apply or report.
 * Exported so the guard itself is unit-testable without rendering
 * (see tests/template-apply-in-place.test.ts) — the rows are also
 * disabled={loadingOne} while a fetch is in flight, but a disabled
 * attribute is a UI guard, not a logic guard: the sequence is what
 * makes a stale resolution a no-op even when a tap gets through.
 */
export function createSelectSeq(): {
  next: () => number;
  isCurrent: (seq: number) => boolean;
} {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isCurrent(seq: number): boolean {
      return seq === current;
    },
  };
}
