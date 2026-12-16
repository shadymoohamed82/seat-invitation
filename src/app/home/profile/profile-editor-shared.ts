/**
 * Profile editor shared pieces — extracted verbatim from
 * ProfileEditor.tsx (check8 slice A, god-component split).
 * Behaviour identical: field styling constants, the logo error
 * dictionary keys, client-side draft validation, and the save
 * request body mapping. No copy/i18n changes.
 */
import type { Dict } from "@/lib/i18n-client";
import {
  profileMealsSave,
  type ProfileDraft,
} from "@/lib/shared/organizer-profile-draft";
import {
  accentPassesContrast,
  containsArabicScript,
  containsLatinLetters,
} from "@/lib/shared/organizer-identity";
import type { LogoErrorCode } from "@/lib/shared/organizer-logo";

export interface ProfileVenueOption {
  id: string;
  nameEn: string;
  nameAr: string;
}

/** The editor's field setter — one draft key at a time. */
export type SetProfileDraftField = <K extends keyof ProfileDraft>(
  key: K,
  value: ProfileDraft[K],
) => void;

export const MAX_MEALS = 8;

export const LOGO_ERROR_KEY: Record<LogoErrorCode, keyof Dict> = {
  "wrong-type": "profileLogoWrongType",
  "too-big": "profileLogoTooBig",
  "too-small": "profileLogoTooSmall",
  "too-wide": "profileLogoTooWide",
  "too-large": "profileLogoTooLarge",
  unreadable: "profileLogoUnreadable",
};

export const inputClass = "mt-1 block w-full rounded-xl border px-3 py-3 text-base font-normal";

/**
 * Step 7 (F P7): fields on the dark identity card keep a white
 * ground with the page's dark ink (the EventDetails F-A rule) —
 * a transparent field on #171310 would vanish. The defaults
 * card keeps the plain border style (its ground is cream).
 */
export const darkFieldStyle = {
  borderColor: "#C9A22744",
  background: "#FFFFFF",
  color: "#3B2A1E",
} as const;

/** Client-side validation. Returns the notice reason, or null when the draft is fine. */
export function validateProfileDraft(draft: ProfileDraft, dict: Dict): string | null {
  const names: [string, "en" | "ar"][] = [
    [draft.displayName, "en"],
    [draft.displayNameAr, "ar"],
    [draft.organizationName, "en"],
    [draft.organizationNameAr, "ar"],
  ];
  for (const [value, script] of names) {
    if (value.length > 120) return dict.profileNameTooLong;
    if (script === "en" && containsArabicScript(value))
      return dict.profileNameWrongScriptEn;
    if (script === "ar" && containsLatinLetters(value))
      return dict.profileNameWrongScriptAr;
  }
  if (draft.accent && !accentPassesContrast(draft.accent))
    return dict.profileColourLow;
  for (const meal of draft.meals) {
    if (!meal.en && !meal.ar) continue;
    if (!meal.en) return "A meal option needs a name";
    if (meal.en.length > 40 || meal.ar.length > 40)
      return "A meal option is too long — at most 40 characters";
    if (containsArabicScript(meal.en))
      return "The English meal name must use English letters — Arabic text would show up in the English invitation.";
    if (containsLatinLetters(meal.ar))
      return "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.";
  }
  if (draft.contactWhatsapp.length > 120 || draft.contactEmail.length > 120)
    return dict.profileNameTooLong;
  return null;
}

/**
 * The PUT /api/organizer/profile body for a draft. Step 2 (D2):
 * the meals save mapping lives in profileMealsSave — no default
 * saves as NULL, an explicit empty list as [].
 */
export function buildProfileSaveBody(draft: ProfileDraft) {
  const mealSave = profileMealsSave(draft.meals, draft.mealsDefault);
  return {
    displayName: draft.displayName || null,
    displayNameAr: draft.displayNameAr || null,
    organizationName: draft.organizationName || null,
    organizationNameAr: draft.organizationNameAr || null,
    logo: draft.logo,
    colours: draft.accent ? { accent: draft.accent } : null,
    contact: draft.legacyContact,
    contactWhatsapp: draft.contactWhatsapp || null,
    contactEmail: draft.contactEmail || null,
    showOnInvitations: draft.showOnInvitations,
    defaultVenueId: draft.defaultVenueId || null,
    defaultMealOptions: mealSave.defaultMealOptions,
    defaultMealOptionsAr: mealSave.defaultMealOptionsAr,
    defaultDoorMode: draft.defaultDoorMode || null,
    defaultLanguage: draft.defaultLanguage || null,
  };
}
