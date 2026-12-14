/**
 * Live sample per template/persona (close slice 2) — pure leaf.
 *
 * Mithaq lesson (study, never copy): every design shows a live
 * sample of the real guest journey before anyone signs in.
 * Here the sample is a PURE in-memory preview derived from the
 * starter snapshot itself — no database row, no event id, no
 * guest, no booking, no count. That is the isolation guarantee:
 * a sample cannot leak into a real event or its numbers because
 * nothing is ever written; the demo event and its 12 sample
 * guests stay exactly as they were. Clearly labelled "sample"
 * on every step; the entry card carries no real code.
 *
 * Steps derive from the snapshot facts (the starterChips
 * precedent): a sample can never promise a seat or a meal its
 * template does not carry. Wedding = invitation + RSVP (seating
 * opt-in, never in the default sample); annual dinner = seat +
 * meal; conference/reception = RSVP. Halls owners preview the
 * hall night (annual-dinner starter) framed as their hall.
 */
import type { PersonaId } from "./persona-front-door";

export type SampleKey =
  | "annual-dinner"
  | "wedding"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower"
  | "standing-reception"
  | "conference"
  | "halls";

export const SAMPLE_KEYS: SampleKey[] = [
  "annual-dinner",
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
  "standing-reception",
  "conference",
  "halls",
];

export type SampleStep = "invitation" | "rsvp" | "seat" | "meal" | "entry-card" | "confirmation";

/** Snapshot facts a sample may claim — nothing else. */
export interface SampleFacts {
  hall: unknown | null;
  mealOptions: string[];
  linkMode: "private" | "general";
  doorMode: "qr" | "name-list";
}

/**
 * The guest journey a starter really gives: invitation first;
 * entry card last ONLY when the door is QR — confirmation-only
 * starters (name-list door) end on a simple confirmation card,
 * no QR/entry-code promise. Seat only with a hall, meal only
 * with meals, RSVP when there is no seat to pick.
 */
export function sampleSteps(facts: SampleFacts): SampleStep[] {
  const steps: SampleStep[] = ["invitation"];
  if (facts.hall) steps.push("seat");
  else steps.push("rsvp");
  if (facts.mealOptions.length > 0) steps.push("meal");
  steps.push(facts.doorMode === "qr" ? "entry-card" : "confirmation");
  return steps;
}

export interface SampleDef {
  key: SampleKey;
  /** Starter whose snapshot drives the steps. */
  starterKey: Exclude<SampleKey, "halls">;
  /** Dict keys for the sample's own (fictional, labelled) names. */
  nameKey: "sampleNameWedding" | "sampleNameEngagement" | "sampleNameKatbKitab" | "sampleNameHenna" | "sampleNameBirthday" | "sampleNameGraduation" | "sampleNameBabyShower" | "sampleNameDinner" | "sampleNameReception" | "sampleNameConference" | "sampleNameHalls";
  guestKey: "samplePreviewGuest";
}

const SAMPLES: Record<SampleKey, SampleDef> = {
  wedding: { key: "wedding", starterKey: "wedding", nameKey: "sampleNameWedding", guestKey: "samplePreviewGuest" },
  engagement: { key: "engagement", starterKey: "engagement", nameKey: "sampleNameEngagement", guestKey: "samplePreviewGuest" },
  "katb-kitab": { key: "katb-kitab", starterKey: "katb-kitab", nameKey: "sampleNameKatbKitab", guestKey: "samplePreviewGuest" },
  henna: { key: "henna", starterKey: "henna", nameKey: "sampleNameHenna", guestKey: "samplePreviewGuest" },
  birthday: { key: "birthday", starterKey: "birthday", nameKey: "sampleNameBirthday", guestKey: "samplePreviewGuest" },
  graduation: { key: "graduation", starterKey: "graduation", nameKey: "sampleNameGraduation", guestKey: "samplePreviewGuest" },
  "baby-shower": { key: "baby-shower", starterKey: "baby-shower", nameKey: "sampleNameBabyShower", guestKey: "samplePreviewGuest" },
  "annual-dinner": { key: "annual-dinner", starterKey: "annual-dinner", nameKey: "sampleNameDinner", guestKey: "samplePreviewGuest" },
  "standing-reception": { key: "standing-reception", starterKey: "standing-reception", nameKey: "sampleNameReception", guestKey: "samplePreviewGuest" },
  conference: { key: "conference", starterKey: "conference", nameKey: "sampleNameConference", guestKey: "samplePreviewGuest" },
  halls: { key: "halls", starterKey: "annual-dinner", nameKey: "sampleNameHalls", guestKey: "samplePreviewGuest" },
};

export function sampleForKey(key: string | null | undefined): SampleDef | null {
  return key && (SAMPLE_KEYS as string[]).includes(key)
    ? SAMPLES[key as SampleKey]
    : null;
}

/** Every persona door's sample (halls previews a hall night). */
export function sampleForPersona(persona: PersonaId): SampleDef {
  const byPersona: Record<PersonaId, SampleKey> = {
    weddings: "wedding",
    halls: "halls",
    conferences: "conference",
    companies: "annual-dinner",
  };
  return SAMPLES[byPersona[persona]];
}

export function sampleHref(key: SampleKey): string {
  return `/templates/sample/${key}`;
}
