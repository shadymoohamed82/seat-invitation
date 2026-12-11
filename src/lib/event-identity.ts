/**
 * LEGACY SHIM — do not add code here.
 *
 * The effective-identity resolver moved to
 * src/features/organizer/identity-resolution.ts (step 1, feature
 * boundaries). This file exists only so the old import path
 * "@/lib/event-identity" keeps working while callers move to
 * "@/features/organizer". It re-exports the exact previous public
 * surface from the feature's public index — nothing more.
 * Registered in scripts/check-feature-boundaries.mjs (LEGACY_SHIMS);
 * delete this file once no caller imports it.
 */
export {
  resolveEffectiveIdentity,
} from "@/features/organizer";
export type {
  EffectiveMark,
  EffectiveOrganizerIdentity,
  EventIdentityOverride,
} from "@/features/organizer";
