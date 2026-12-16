/**
 * LEGACY SHIM — do not add code here.
 *
 * The per-event identity overrides moved to
 * src/features/organizer/event-overrides.ts (step 1, feature
 * boundaries). This file exists only so the old import path
 * "@/lib/event-identity-overrides" keeps working while callers move
 * to "@/features/organizer". It re-exports the exact previous
 * public surface from the feature's public index — nothing more.
 * Registered in scripts/check-feature-boundaries.mjs (LEGACY_SHIMS).
 * Check11 slice B drained the ai scope-context caller to app
 * composition; the one remaining importer is guests invite-payload
 * (R3). Delete this file once that caller re-points.
 */
export {
  eventIdentityOverrideInputSchema,
  getEventIdentityOverrides,
  resolveEffectiveIdentityForEvent,
  upsertEventIdentityOverrides,
} from "@/features/organizer";
export type {
  EffectiveOrganizerIdentity,
  EventIdentityOverride,
  EventIdentityOverrideInput,
} from "@/features/organizer";
