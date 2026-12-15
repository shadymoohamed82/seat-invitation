/**
 * Homepage occasions door — CLIENT-SAFE (pure).
 *
 * Market-readiness (Shady 2026-12-14): individuals with a personal
 * occasion stand beside the professionals on the front door, not
 * buried in /templates. The four persona worlds stay exactly as
 * they are; this is one calm index under them — two family groups,
 * seven occasions, each with its live sample and its start.
 * Nothing here creates anything: sample = the pure preview,
 * start = the existing creation flow with the starter pre-loaded.
 * No price, lock or registration copy (guest/door constant).
 */
import type { SampleKey } from "./template-sample";

export type OccasionGroupId = "couple" | "family";

export interface Occasion {
  /** Starter key; the builtin template id is `builtin-${key}`. */
  key: Extract<
    SampleKey,
    "wedding" | "engagement" | "katb-kitab" | "henna" | "birthday" | "graduation" | "baby-shower"
  >;
  group: OccasionGroupId;
  nameKey:
    | "starterWeddingName"
    | "starterEngagementName"
    | "starterKatbKitabName"
    | "starterHennaName"
    | "starterBirthdayName"
    | "starterGraduationName"
    | "starterBabyShowerName";
  whatKey:
    | "occasionWeddingWhat"
    | "occasionEngagementWhat"
    | "occasionKatbKitabWhat"
    | "occasionHennaWhat"
    | "occasionBirthdayWhat"
    | "occasionGraduationWhat"
    | "occasionBabyShowerWhat";
}

export const OCCASIONS: Occasion[] = [
  { key: "wedding", group: "couple", nameKey: "starterWeddingName", whatKey: "occasionWeddingWhat" },
  { key: "engagement", group: "couple", nameKey: "starterEngagementName", whatKey: "occasionEngagementWhat" },
  { key: "katb-kitab", group: "couple", nameKey: "starterKatbKitabName", whatKey: "occasionKatbKitabWhat" },
  { key: "henna", group: "couple", nameKey: "starterHennaName", whatKey: "occasionHennaWhat" },
  { key: "birthday", group: "family", nameKey: "starterBirthdayName", whatKey: "occasionBirthdayWhat" },
  { key: "graduation", group: "family", nameKey: "starterGraduationName", whatKey: "occasionGraduationWhat" },
  { key: "baby-shower", group: "family", nameKey: "starterBabyShowerName", whatKey: "occasionBabyShowerWhat" },
];

export const OCCASION_GROUPS: {
  id: OccasionGroupId;
  titleKey: "occasionsCoupleTitle" | "occasionsFamilyTitle";
  /** Group art from the group's own world — couple occasions open
   *  on the engagement terrace, family occasions on the birthday
   *  table; never the halls ballroom (persona worlds separated). */
  photo: "engagement" | "birthday";
}[] = [
  { id: "couple", titleKey: "occasionsCoupleTitle", photo: "engagement" },
  { id: "family", titleKey: "occasionsFamilyTitle", photo: "birthday" },
];

export function occasionsInGroup(group: OccasionGroupId): Occasion[] {
  return OCCASIONS.filter((o) => o.group === group);
}

/** Start = the existing creation flow, starter pre-loaded. */
export function occasionStartHref(occasion: Occasion): string {
  return `/events/new?template=${encodeURIComponent(`builtin-${occasion.key}`)}`;
}
