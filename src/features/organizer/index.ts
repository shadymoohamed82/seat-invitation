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
 *
 * Step 1 (feature boundaries) landed the rest: profiles.ts,
 * event-overrides.ts, identity-resolution.ts — see the per-step notes
 * below. profile-draft.ts landed in 1b and was promoted to shared in
 * 1g (organizer-profile-draft.ts). organizer-home.ts is an app-level
 * assembler, not a feature module (src/app/home/organizer-home.ts,
 * D-FB7). The auth files never move (D-FB8).
 * Step 1 (1c): profiles.ts has now landed in the feature, and the
 * profile input schema + the server logo gates live in shared (see
 * the 1c notes below). Step 1 (1d): AccountPanel.tsx and
 * HostHeader.tsx were moved into the feature, then REVERTED in 1g
 * (see the build note below) — they stay shared UI in
 * src/components. Step 1 (1e): organizer-home.ts has now landed as the
 * app-level assembler in src/app/home/organizer-home.ts (D-FB7 —
 * composition, not a feature module). The auth files never move
 * (D-FB8).
 */

// Step 1 (1a): the pilot's identity.ts + logo.ts were promoted to
// shared (src/lib/shared/organizer-identity.ts, organizer-logo.ts) —
// feature siblings cannot import each other's values (checker R2),
// and shared code needs these pure helpers too. The index
// re-exports them unchanged: this is still the feature's public
// surface, and every name below keeps its exact previous meaning.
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
} from "@/lib/shared/organizer-identity";
export type {
  OrganizerNameFields,
  ProfileLang,
  ResolvedName,
} from "@/lib/shared/organizer-identity";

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
} from "@/lib/shared/organizer-logo";
export type { LogoErrorCode } from "@/lib/shared/organizer-logo";

// Step 1 (1a): the effective-identity resolver (renamed by
// responsibility: event-identity.ts -> identity-resolution.ts).
// Step 1 (1g): identity-resolution.ts was promoted to shared
// (organizer-identity-resolution.ts) — the settings section is a
// client component and reaching the resolver through this index
// pulled the server barrel into the client bundle, breaking the
// production build. The index re-exports it unchanged.
// resolveMark lives in the shared module but is NOT exported
// here — the table is tested through resolveEffectiveIdentity, the
// public resolver.
export { resolveEffectiveIdentity } from "@/lib/shared/organizer-identity-resolution";
export type {
  EffectiveMark,
  EffectiveOrganizerIdentity,
  EventIdentityOverride,
} from "@/lib/shared/organizer-identity-resolution";

// Step 1 (1c): the server-side logo gates moved from the feature
// leaf logo-server.ts to shared (organizer-logo-server.ts) —
// profiles.ts needs them as values, and feature leaves cannot
// import each other's values (checker R2). Same gates, same
// messages; the index re-exports them unchanged.
export {
  LOGO_SERVER_MESSAGES,
  validateLogoDataUrl,
} from "@/lib/shared/organizer-logo-server";

// Step 1 (1c): the profile input schema (organizerColoursSchema,
// organizerProfileInputSchema, profileNameField) is a cross-leaf
// contract — profiles.ts AND event-overrides.ts both need it — so
// it lives in shared (organizer-profile-schema.ts). Same schemas,
// same messages, same caps.
export {
  organizerColoursSchema,
  organizerProfileInputSchema,
  profileNameField,
} from "@/lib/shared/organizer-profile-schema";
export type {
  OrganizerColours,
  OrganizerProfileInput,
} from "@/lib/shared/organizer-profile-schema";

// Step 1 (1c): the organizer profile store (renamed by
// responsibility: organizer-profiles.ts -> profiles.ts), with the
// upsert split into normalise / validate / write (see profiles.ts).
export {
  getOrganizerProfile,
  organizerProfileSummary,
  publicOrganizerProfile,
  resolveOrganizerProfileForEvent,
  upsertOrganizerProfile,
} from "./profiles";
// Step 1 (1g): the profile shapes live in shared
// (organizer-profile.ts) — the client-safe draft module needs them
// as types, and shared code cannot import the feature.
export type {
  OrganizerProfile,
  PublicOrganizerProfile,
} from "@/lib/shared/organizer-profile";

// Step 1 (1b): the per-event overrides (renamed by responsibility:
// event-identity-overrides.ts -> event-overrides.ts) and the merged
// profile draft + meals mapping (profile-draft.ts + profile-meals.ts
// -> profile-draft.ts; the checker forbids feature leaves from
// importing each other's values, so the draft's meals mapping lives
// in the draft module, not in a sibling).
export {
  eventIdentityOverrideInputSchema,
  getEventIdentityOverrides,
  upsertEventIdentityOverrides,
} from "./event-overrides";
export type { EventIdentityOverrideInput } from "./event-overrides";

// The effective-identity read path, composed here (see
// createEffectiveIdentityResolver): the overrides leaf takes the
// profile reader + the resolver as parameters, and only this index
// may wire feature leaves together. The three imports below are
// LOCAL bindings for the composition call; the public exports stay
// the export-from statements above.
import { createEffectiveIdentityResolver } from "./event-overrides";
import { resolveEffectiveIdentity } from "@/lib/shared/organizer-identity-resolution";
import { resolveOrganizerProfileForEvent } from "./profiles";
export { createEffectiveIdentityResolver };
export const resolveEffectiveIdentityForEvent =
  createEffectiveIdentityResolver(
    resolveOrganizerProfileForEvent,
    resolveEffectiveIdentity,
  );

// Step 1 (1g): the merged profile draft + meals mapping now lives
// in shared (organizer-profile-draft.ts) — the profile editor is a
// client component and reaching the draft helpers through this index
// pulled the server barrel (profiles.ts -> db -> pg) into the client
// bundle, breaking the production build. The index re-exports them
// unchanged for server callers.
export {
  draftFromProfile,
  mealsEditAssertsDefault,
  profileDraftIsDirty,
  profileMealsDraft,
  profileMealsSave,
} from "@/lib/shared/organizer-profile-draft";
export type { ProfileDraft, ProfileMealRow } from "@/lib/shared/organizer-profile-draft";

// Wave 3 Slice 4: private client labels for the organizer
// portfolio (migration 029) — owner-scoped, never in public
// payloads. See client-labels.ts.
export { getClientLabels, setClientLabel } from "./client-labels";
export type { SetClientLabelResult } from "./client-labels";
