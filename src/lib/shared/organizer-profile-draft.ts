/**
 * Organizer profile draft + meals mapping (Step 4, integration
 * round; merged in step 1, 1b).
 *
 * CANONICAL HOME (step 1, 1g): this file lives in src/lib/shared/.
 * It was src/features/organizer/profile-draft.ts, promoted because
 * the profile editor is a client component and importing the draft
 * helpers through the feature index pulled the server barrel
 * (profiles.ts -> db -> pg) into the client bundle, breaking the
 * production build ("Can't resolve 'tls'"). The feature's public
 * index re-exports every name below unchanged, so
 * "@/features/organizer" keeps working as the public surface for
 * server callers; import from shared only when the importer is a
 * client component (or other shared code).
 *
 * One module, two halves of the same editor state:
 * - the draft shape (ProfileDraft) + the two pure helpers the
 *   editor and its tests share (draftFromProfile,
 *   profileDraftIsDirty), kept out of ProfileEditor.tsx (a client
 *   component) so the helpers are unit-testable without rendering
 *   anything, and so the dirty check has exactly one definition;
 * - the meals load/save mapping (profileMealsDraft /
 *   profileMealsSave / mealsEditAssertsDefault) with the Step 2
 *   (D2) sentinel: NULL = "no default", [] = "no meals, on
 *   purpose".
 *
 * They were two files (profile-draft.ts + profile-meals.ts) and
 * are one now because the boundary checker forbids feature leaves
 * from importing each other's values — the draft calls the meals
 * mapping, so the mapping lives here, not in a sibling it cannot
 * import. Same functions, same behaviour, one definition each.
 *
 * Client-safe: only a TYPE-only import of the server profile type
 * (erased at compile time). It must stay that way: the profile
 * editor is a client component, and importing the server module
 * (profiles.ts -> db -> pg) into the client bundle breaks the
 * production build ("Can't resolve 'tls'"). The storage sentinel
 * itself (upsert + mapProfile + types) lives in profiles.ts; this
 * file holds only the editor's view of the distinction, so the
 * no-default / explicit-empty rule is unit-testable without
 * rendering React.
 */
import type { OrganizerProfile } from "./organizer-profile";

export interface ProfileMealRow {
  en: string;
  ar: string;
}

export function profileMealsDraft(p: OrganizerProfile | null): {
  rows: ProfileMealRow[];
  hasDefault: boolean;
} {
  if (p === null || p.defaultMealOptions === null) {
    return { rows: [{ en: "", ar: "" }], hasDefault: false };
  }
  return {
    rows: p.defaultMealOptions.map((en, i) => ({
      en,
      ar: p.defaultMealOptionsAr?.[i] ?? "",
    })),
    hasDefault: true,
  };
}

export function profileMealsSave(
  rows: ProfileMealRow[],
  hasDefault: boolean,
): {
  defaultMealOptions: string[] | null;
  defaultMealOptionsAr: string[] | null;
} {
  if (!hasDefault) return { defaultMealOptions: null, defaultMealOptionsAr: null };
  const kept = rows.filter((m) => m.en.trim() !== "" || m.ar.trim() !== "");
  return {
    defaultMealOptions: kept.map((m) => m.en),
    defaultMealOptionsAr: kept.map((m) => m.ar),
  };
}

/**
 * D2 gap fix (market readiness): which meals edits ASSERT a
 * default — and which must never. A mere keystroke must not create
 * one: typing a meal and erasing it again leaves only blank rows,
 * and blank rows are not a choice, so they assert nothing. Two
 * edits DO assert: typing a real (non-blank) meal, and removing the
 * last row (zero rows is the host saying "no meals, on purpose").
 * The editor's `set("meals", …)` calls this instead of asserting
 * on any edit; the "No default" control is the way back.
 */
export function mealsEditAssertsDefault(rows: ProfileMealRow[]): boolean {
  if (rows.length === 0) return true;
  return rows.some((m) => m.en.trim() !== "" || m.ar.trim() !== "");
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

