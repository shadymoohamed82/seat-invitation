// LEGACY SHIM (step 1, feature boundaries, 1c) — do not add imports
// here. organizer-profiles.ts moved to
// src/features/organizer/profiles.ts; the schema lives in shared
// (organizer-profile-schema.ts) and the logo gates in shared
// (organizer-logo-server.ts). This shim exists only for the callers
// that cannot import the feature yet: ai scope-context and events
// creation-orchestration (R3). Check8 slice B drained the AI
// creation caller to app composition. Delete it once the last
// caller re-points.
export {
  getOrganizerProfile,
  organizerColoursSchema,
  organizerProfileInputSchema,
  organizerProfileSummary,
  profileNameField,
  publicOrganizerProfile,
  resolveOrganizerProfileForEvent,
  upsertOrganizerProfile,
} from "@/features/organizer";
export type {
  OrganizerColours,
  OrganizerProfile,
  OrganizerProfileInput,
  PublicOrganizerProfile,
} from "@/features/organizer";
