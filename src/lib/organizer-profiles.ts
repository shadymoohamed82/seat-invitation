// LEGACY SHIM (step 1, feature boundaries, 1c) — do not add imports
// here. organizer-profiles.ts moved to
// src/features/organizer/profiles.ts; the schema lives in shared
// (organizer-profile-schema.ts) and the logo gates in shared
// (organizer-logo-server.ts). This shim exists only for the callers
// that cannot import the feature yet: src/lib/event-create.ts (row
// 5, shared) and src/features/ai/* (row 7, another feature). Delete
// it once those callers re-point (rows 5/7).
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
