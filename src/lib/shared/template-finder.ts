/**
 * Template finder (check8 slice C) — pure leaf.
 *
 * The all-templates gallery asks a stranger to judge ten
 * miniature invitations at once. Specialist platforms never do
 * that: they ask whose night it is, then one plain question
 * about the night's shape, and answer with ONE starting point
 * (choice diet — Waheed: one distinct element, one next step).
 * Two taps here land on exactly one starter (or the halls
 * entry, whose library is the owner's own halls, not a preset).
 *
 * Honesty rules: the finder only POINTS. It creates nothing,
 * pre-fills nothing beyond the existing ?template= start link,
 * and every starter stays fully changeable in the creation
 * form — the result copy says so. No price, no lock, no
 * internal feature state ever reaches this surface.
 */
import type { SampleKey } from "./template-sample";

export type FinderFamily = "couple" | "family" | "work" | "hall";

/** One second-question answer: a dict label key + where it lands. */
export interface FinderOption {
  id: string;
  /** Dict key for the chip label (starter name or shape label). */
  labelKey: string;
  /** Starter key the answer recommends. */
  starter: Exclude<SampleKey, "halls">;
}

export const FINDER_FAMILIES: FinderFamily[] = ["couple", "family", "work", "hall"];

/**
 * Second question per family. Couple/family chips wear the
 * occasion's own name (the visitor recognises their moment);
 * work chips describe how the night runs, because a company
 * visitor thinks in shapes — seated dinner, talks, standing —
 * not in template names.
 */
export const FINDER_OPTIONS: Record<Exclude<FinderFamily, "hall">, FinderOption[]> = {
  couple: [
    { id: "wedding", labelKey: "starterWeddingName", starter: "wedding" },
    { id: "engagement", labelKey: "starterEngagementName", starter: "engagement" },
    { id: "katb-kitab", labelKey: "starterKatbKitabName", starter: "katb-kitab" },
    { id: "henna", labelKey: "starterHennaName", starter: "henna" },
  ],
  family: [
    { id: "birthday", labelKey: "starterBirthdayName", starter: "birthday" },
    { id: "graduation", labelKey: "starterGraduationName", starter: "graduation" },
    { id: "baby-shower", labelKey: "starterBabyShowerName", starter: "baby-shower" },
  ],
  work: [
    { id: "seated-dinner", labelKey: "finderWorkDinner", starter: "annual-dinner" },
    { id: "talks", labelKey: "finderWorkTalks", starter: "conference" },
    { id: "standing", labelKey: "finderWorkStanding", starter: "standing-reception" },
  ],
};

/** The one answer: a starter, or the halls entry. */
export type FinderResult =
  | { kind: "starter"; starter: Exclude<SampleKey, "halls"> }
  | { kind: "halls" };

/**
 * Resolve two answers to the one recommendation. The hall
 * family needs no second answer. Unknown input resolves to
 * null — the finder then simply stays on its question, never
 * guesses a template for a stranger.
 */
export function finderResult(
  family: FinderFamily | null,
  optionId: string | null,
): FinderResult | null {
  if (!family) return null;
  if (family === "hall") return { kind: "halls" };
  const option = FINDER_OPTIONS[family].find((o) => o.id === optionId);
  return option ? { kind: "starter", starter: option.starter } : null;
}
