/**
 * Newcomer guided first steps inside the Studio — pure core
 * (2026-12-17, Shady 20:50: creative helping aids for newcomers,
 * one interconnected system, premium original identity).
 *
 * Research (study, never copy): specialist invitation studios
 * win the first minute with a working example and one visible
 * next step, not a tutorial wall. Waheed visible: emotion
 * before features (names before design), one distinct element
 * (the guest preview), one next step, choice diet (four steps,
 * one example), calm words. The little bear assists in context
 * from the app shell — nameless, draggable, never on the formal
 * guest or door face, never inside the preview.
 *
 * The guide only reads the draft and offers an example; it owns
 * no state of its own and sends nothing anywhere.
 */
import type { Dict } from "@/lib/i18n-client";
import {
  STUDIO_OCCASIONS,
  defaultStudioDraft,
  type StudioDraft,
  type StudioOccasion,
} from "./studio-draft";

export type StudioGuideStepId =
  | "occasion" | "names" | "look" | "details" | "share";

export interface StudioGuideStep {
  id: StudioGuideStepId;
  /** Section id in StudioClient the step gently points to. */
  anchor: string;
  labelKey:
    | "studioGuideStepOccasion"
    | "studioGuideStepNames"
    | "studioGuideStepDesign"
    | "studioGuideStepDetails"
    | "studioGuideStepShare";
}

/** The one calm path. Door count is not sacred; this order is:
 *  who it is for, then how it looks, then sending it yourself. */
export const STUDIO_GUIDE_STEPS: readonly StudioGuideStep[] = [
  { id: "occasion", anchor: "studio-occasion", labelKey: "studioGuideStepOccasion" },
  { id: "names", anchor: "studio-names", labelKey: "studioGuideStepNames" },
  { id: "look", anchor: "studio-design", labelKey: "studioGuideStepDesign" },
  { id: "details", anchor: "studio-details", labelKey: "studioGuideStepDetails" },
  { id: "share", anchor: "studio-share", labelKey: "studioGuideStepShare" },
];

export interface StudioGuideState {
  done: StudioGuideStepId[];
  /** The one next step; "share" when the invitation is ready. */
  next: StudioGuideStepId;
}

/**
 * Where the newcomer stands, derived from the draft alone.
 * A starting occasion is always ready (persona-true default,
 * changeable in one tap), so the first ask is the names —
 * emotion before features. Design counts as chosen once it
 * differs from the occasion's suggestion; keeping the
 * suggestion is equally fine, the guide simply keeps pointing
 * at the look until the host has seen it.
 */
export function studioGuideState(draft: StudioDraft): StudioGuideState {
  const suggested = STUDIO_OCCASIONS.find(
    (o) => o.id === draft.occasion,
  )!.suggestedDesign;
  const namesDone = draft.name.trim() !== "";
  const lookDone = draft.designId !== suggested || draft.patternId != null;
  const detailsDone = draft.date !== "";
  const done: StudioGuideStepId[] = ["occasion"];
  if (namesDone) done.push("names");
  if (namesDone && lookDone) done.push("look");
  if (namesDone && lookDone && detailsDone) done.push("details");
  const next: StudioGuideStepId = !namesDone
    ? "names"
    : !lookDone
      ? "look"
      : !detailsDone
        ? "details"
        : "share";
  return { done, next };
}

const EXAMPLE_KEYS: Record<
  StudioOccasion,
  {
    placeKey:
      | "studioExamplePlaceWedding"
      | "studioExamplePlaceEngagement"
      | "studioExamplePlaceBirthday"
      | "studioExamplePlaceGraduation";
    textKey:
      | "studioExampleTextWedding"
      | "studioExampleTextEngagement"
      | "studioExampleTextBirthday"
      | "studioExampleTextGraduation";
  }
> = {
  wedding: { placeKey: "studioExamplePlaceWedding", textKey: "studioExampleTextWedding" },
  engagement: { placeKey: "studioExamplePlaceEngagement", textKey: "studioExampleTextEngagement" },
  birthday: { placeKey: "studioExamplePlaceBirthday", textKey: "studioExampleTextBirthday" },
  graduation: { placeKey: "studioExamplePlaceGraduation", textKey: "studioExampleTextGraduation" },
};

function exampleDate(now: number): string {
  const d = new Date(now + 90 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T19:00`;
}

/**
 * A finished example to start from — sample names, a place, a
 * sentence and two programme rows, in the host's language.
 * Every word is theirs to change; persona-true defaults (one
 * link, instant reply) are untouched, and no photo is invented.
 */
export function exampleStudioDraft(
  occasion: StudioOccasion,
  dict: Dict,
  now: number,
): StudioDraft {
  const def = STUDIO_OCCASIONS.find((o) => o.id === occasion)!;
  const keys = EXAMPLE_KEYS[occasion];
  return {
    ...defaultStudioDraft(occasion, now),
    name: dict[def.sampleNameKey],
    date: exampleDate(now),
    place: dict[keys.placeKey],
    inviteText: dict[keys.textKey],
    program: [
      { time: "19:00", label: dict.studioExampleWelcome },
      { time: "20:00", label: dict.studioExampleCelebration },
    ],
  };
}
