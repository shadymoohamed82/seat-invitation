/**
 * Reimagined reference contract (Shady, 2026-12-17 evening):
 * BOTH the invitations niche AND full organizing, one big
 * platform earning in every direction. Few masterpiece
 * invitation templates — wedding, engagement, birthday,
 * graduation only, NO baby on the invitation niche surface
 * (the baby starter itself keeps working for existing events;
 * it is simply not sold here) — Christmas stays a seasonal
 * marketing edition, gated by edition-season. Organizing
 * (company / conference / halls) is its own earning door,
 * never mixed into the invitation shelf. Everything available,
 * nothing forced: quiet traditions stay one deliberate tap away.
 */

export const MASTERPIECE_KEYS = [
  "wedding",
  "engagement",
  "birthday",
  "graduation",
] as const;

export const ORGANIZING_KEYS = [
  "annual-dinner",
  "conference",
  "standing-reception",
] as const;

/** Quiet traditions: present, never competing, never deleted. */
export const QUIET_TRADITION_KEYS = ["katb-kitab", "henna"] as const;

export type GalleryFamilyId = "masterpieces" | "organizing" | "quiet";

export interface GalleryFamily {
  id: GalleryFamilyId;
  keys: readonly string[];
  quiet?: boolean;
}

export const GALLERY_FAMILIES: readonly GalleryFamily[] = [
  { id: "masterpieces", keys: MASTERPIECE_KEYS },
  { id: "organizing", keys: ORGANIZING_KEYS },
  { id: "quiet", keys: QUIET_TRADITION_KEYS, quiet: true },
];

/** The two earning doors on the landing, in reading order. */
export const EARNING_DOORS = [
  { id: "invitations", href: "/templates" },
  { id: "organizing", href: "/home" },
] as const;

/**
 * Honest plan state: hybrid EGP founding amounts approved
 * 2026-12-21, manual-first payment, and the access lock is
 * NOT flipped — free to build, no fake checkout, nothing
 * locks occasions today.
 */
export const PLAN_STATE = {
  paymentTakenToday: false,
  accessLockOn: false,
} as const;

/**
 * Shape S3 gallery choice diet (2026-12-18): the public gallery
 * is the launch-4 invitation worlds only. Professional starters
 * live behind the Organizing entrance / Create picker; quiet
 * traditions and baby keep working as starters in Create and
 * are not sold on the public wall. One key source, so persona
 * soup is impossible by construction: a couple path can only
 * ever receive launch-4 keys, a professional legacy door only
 * its own starter (halls: its halls entry, no starter card).
 */
export const PUBLIC_GALLERY_KEYS = MASTERPIECE_KEYS;

export type GalleryPersona = "weddings" | "halls" | "conferences" | "companies";

export function galleryKeysForPersona(
  persona: GalleryPersona | null,
): readonly string[] {
  if (persona === null || persona === "weddings") return PUBLIC_GALLERY_KEYS;
  if (persona === "conferences") return ["conference"];
  if (persona === "companies") return ["annual-dinner"];
  return [];
}
