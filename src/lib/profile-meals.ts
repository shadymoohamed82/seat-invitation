/**
 * The profile editor's meals load/save mapping (Step 2,
 * integration round, D2 sentinel).
 *
 * This module is PURE and client-safe — zero imports except the
 * OrganizerProfile TYPE (erased at compile time). It must stay
 * that way: the profile editor is a client component, and
 * importing the server module (organizer-profiles.ts → db → pg)
 * into the client bundle breaks the production build
 * ("Can't resolve 'tls'"). The storage sentinel itself (upsert +
 * mapProfile + types) lives in organizer-profiles.ts; this file
 * holds only the editor's view of the distinction, so the
 * no-default / explicit-empty rule is unit-testable without
 * rendering React.
 *
 * Load: a NULL meals list means "no default" — the editor shows
 * one blank row (the host has never set a meals default) and
 * hasDefault is false, so a no-op save writes NULL back, never an
 * explicit empty list. An explicit [] means "no meals, on
 * purpose" — the editor shows zero rows and hasDefault is true,
 * so a no-op save writes [] back. A non-empty list maps to one
 * row per meal.
 *
 * Save: hasDefault false → NULL (no default, whatever the rows
 * hold — the blank row is not a choice); hasDefault true → the
 * non-blank rows (possibly [] = explicit no meals).
 */
import type { OrganizerProfile } from "./organizer-profiles";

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
