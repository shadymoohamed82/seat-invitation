/**
 * LEGACY SHIM — do not add code here.
 *
 * The organizer-logo module moved to src/features/organizer/
 * (premium round, feature boundaries). This file exists only so the
 * old import path "@/lib/organizer-logo" keeps working while callers
 * move to "@/features/organizer". It re-exports the exact previous
 * public surface from the feature's public index — nothing more.
 * Registered in scripts/check-feature-boundaries.mjs (LEGACY_SHIMS);
 * delete this file once no caller imports it.
 */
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
} from "@/features/organizer";
export type { LogoErrorCode } from "@/features/organizer";
