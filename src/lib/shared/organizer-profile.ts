/**
 * Organizer profile shapes — pure types (step 1, feature boundaries, 1g).
 *
 * CANONICAL HOME: these two interfaces live in src/lib/shared/
 * because the client-safe draft module (organizer-profile-draft.ts,
 * also shared) AND the server profile store (features/organizer/
 * profiles.ts) both need them — and the boundary checker forbids
 * shared code from importing a feature, so the types cannot live in
 * the feature. Moved verbatim from src/features/organizer/profiles.ts
 * (step 1, 1c); the feature's public index re-exports them unchanged.
 */
import type { OrganizerColours } from "./organizer-profile-schema";

/** The stored profile — the OWNER read (account-only, logo included). */
export interface OrganizerProfile {
  accountId: string;
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  /** Data URL. Owner-only: never leaves the server except to its own account. */
  logo: string | null;
  /** NULL = "use event/venue theme". */
  colours: OrganizerColours | null;
  contact: string | null;
  /** O4: WhatsApp number and/or email (the contact split). */
  contactWhatsapp: string | null;
  contactEmail: string | null;
  /** O4: the organizer-level "show on invitations" switch. */
  showOnInvitations: boolean;
  /** O4: event defaults — NULL = "no default", [] = an explicit
   * "no meals" default (Step 2, D2 sentinel: an empty list stores
   * as the JSON text "[]" so it reads back as [], while NULL
   * stays NULL — a host who never serves meals must not get the
   * built-in two meals on every new event). */
  defaultVenueId: string | null;
  defaultMealOptions: string[] | null;
  defaultMealOptionsAr: string[] | null;
  defaultDoorMode: "qr" | "name-list" | null;
  defaultLanguage: "en" | "ar" | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * What a guest surface may show: names + accent + the logo bytes +
 * whether a logo exists. No contact, no account id, no email —
 * the `publicEvent()` stripping precedent, applied to the profile.
 * The logo bytes ride here (decision (b), O5 amendment): the mark
 * renders small on the guest invitation and entry card, so the
 * bytes have to reach the guest. O4 adds the show switch: O5's
 * guest surfaces read it to decide whether the host line renders
 * at all. Defaults never leave the server — they are host-only.
 */
export interface PublicOrganizerProfile {
  displayName: string | null;
  displayNameAr: string | null;
  organizationName: string | null;
  organizationNameAr: string | null;
  colours: OrganizerColours | null;
  /**
   * The logo data URL (O4-gated), or null. The resolver only
   * exposes it to a guest surface when the effective mark IS the
   * logo (see resolveEffectiveIdentity) — this field existing
   * here does not by itself put a logo on any surface.
   */
  logo: string | null;
  hasLogo: boolean;
  showOnInvitations: boolean;
}
