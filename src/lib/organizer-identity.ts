/**
 * LEGACY SHIM — do not add code here.
 *
 * The organizer-identity module moved to src/features/organizer/
 * (premium round, feature boundaries). This file exists only so the
 * old import path "@/lib/organizer-identity" keeps working while
 * callers move to "@/features/organizer". It re-exports the exact
 * previous public surface from the feature's public index — nothing
 * more. Registered in scripts/check-feature-boundaries.mjs
 * (LEGACY_SHIMS); delete this file once no caller imports it.
 */
export {
  ACCENT_MIN_CONTRAST_ON_BLACK,
  ARABIC_SCRIPT_RE,
  LATIN_LETTERS_RE,
  accentContrastOnBlack,
  accentPassesContrast,
  containsArabicScript,
  containsLatinLetters,
  organizerMonogram,
  relativeLuminance,
  resolveDisplayName,
  resolveName,
  resolveOrganizationName,
} from "@/features/organizer";
export type { OrganizerNameFields, ProfileLang, ResolvedName } from "@/features/organizer";
