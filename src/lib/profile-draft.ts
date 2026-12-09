/**
 * Organizer profile draft (Step 4, integration round).
 *
 * The editor's draft shape + the two pure helpers the editor and
 * its tests share — kept out of ProfileEditor.tsx (a client
 * component) so the helpers are unit-testable without rendering
 * anything, and so the dirty check has exactly one definition.
 * Client-safe: only profile-meals.ts (already client-safe) and a
 * type-only import of the server profile type.
 */
import type { OrganizerProfile } from "./organizer-profiles";
import { profileMealsDraft, profileMealsSave } from "./profile-meals";

export interface ProfileMealRow {
  en: string;
  ar: string;
}

export interface ProfileDraft {
  displayName: string;
  displayNameAr: string;
  organizationName: string;
  organizationNameAr: string;
  logo: string | null;
  accent: string | null;
  contactWhatsapp: string;
  contactEmail: string;
  legacyContact: string | null;
  showOnInvitations: boolean;
  defaultVenueId: string;
  meals: ProfileMealRow[];
  /**
   * Step 2 (integration round, D2) — whether a meals default
   * exists at all. NULL ("no default") and [] ("no meals, on
   * purpose") both load as an empty-looking list, and only this
   * flag tells them apart. D2 gap fix (market readiness): it is
   * false until the host makes a REAL meals choice — a non-blank
   * meal, or removing the last row — so a type-then-erase keystroke
   * never flips "no default" into an explicit empty list (see
   * mealsEditAssertsDefault in profile-meals.ts). Fix round: the
   * editor RECOMPUTES this flag from the rows on every meals edit
   * (ProfileEditor.set), so it is derivable from current editor
   * state, never sticky — blank rows after an erase un-assert it.
   * The editor's "No default" control is the way back. The load/save mapping
   * itself lives in profileMealsDraft / profileMealsSave
   * (profile-meals.ts — client-safe, not the server module); this
   * flag is the only editor state the sentinel needs.
   */
  mealsDefault: boolean;
  defaultDoorMode: "" | "qr" | "name-list";
  defaultLanguage: "" | "en" | "ar";
}

/** Build the editable draft from the saved profile. */
export function draftFromProfile(p: OrganizerProfile | null): ProfileDraft {
  // Step 2 (D2): the meals load mapping lives in
  // profileMealsDraft — a NULL list ("no default") loads as one
  // blank row with hasDefault false; an explicit [] ("no meals,
  // on purpose") loads as zero rows with hasDefault true.
  const mealsState = profileMealsDraft(p);
  return {
    displayName: p?.displayName ?? "",
    displayNameAr: p?.displayNameAr ?? "",
    organizationName: p?.organizationName ?? "",
    organizationNameAr: p?.organizationNameAr ?? "",
    logo: p?.logo ?? null,
    accent: p?.colours?.accent ?? null,
    contactWhatsapp: p?.contactWhatsapp ?? "",
    contactEmail: p?.contactEmail ?? "",
    legacyContact: p?.contact ?? null,
    showOnInvitations: p?.showOnInvitations ?? true,
    defaultVenueId: p?.defaultVenueId ?? "",
    meals: mealsState.rows,
    mealsDefault: mealsState.hasDefault,
    defaultDoorMode: p?.defaultDoorMode ?? "",
    defaultLanguage: p?.defaultLanguage ?? "",
  };
}

/** Step 4: true when the draft differs from the last saved one —
 * a field-by-field JSON comparison (the draft is plain data, so a
 * serialised comparison is exact and cheap at this size). */
export function profileDraftIsDirty(
  current: ProfileDraft,
  saved: ProfileDraft,
): boolean {
  return JSON.stringify(current) !== JSON.stringify(saved);
}

/** The meals half of the save mapping (Step 2, D2) — re-exported
 * so the editor imports draft helpers from one place. */
export { profileMealsSave };
