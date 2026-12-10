/**
 * Organizer feature — public API (premium round, feature boundaries).
 *
 * This index.ts is the ONLY import surface of the organizer feature.
 * Anything outside src/features/organizer/ must import organizer
 * code through this file, never through a deep path
 * (scripts/check-feature-boundaries.mjs enforces it, rule R2).
 *
 * Pilot scope: identity + logo only — the two import-free leaf
 * modules. The rest of the organizer domain (organizer-profiles.ts,
 * organizer-home.ts, host-accounts.ts, auth-middleware.ts,
 * event-identity*.ts, organizer-logo-server.ts, profile-*.ts) still
 * lives in src/lib and is NOT re-exported here; see
 * docs/feature-boundary-audit.md for the migration plan. Adding a
 * module to this index is a deliberate public-API decision: only
 * what other features / the app genuinely need belongs here.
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
} from "./identity";
export type { OrganizerNameFields, ProfileLang, ResolvedName } from "./identity";

export {
  LOGO_ALLOWED_TYPES,
  LOGO_MAX_ASPECT,
  LOGO_MAX_FILE_BYTES,
  LOGO_MAX_SVG_BYTES,
  LOGO_MIN_SHORT_SIDE_PX,
  LOGO_TARGET_PX,
  ORGANIZER_LOGO_MAX_CHARS,
  processLogoFile,
  validateLogoFile,
} from "./logo";
export type { LogoErrorCode } from "./logo";
