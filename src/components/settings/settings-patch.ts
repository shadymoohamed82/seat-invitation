/**
 * Transform4 — the settings PATCH body, pure.
 * Each room hosts its own form instance, so a save must send
 * ONLY the fields that moved against the loaded originals:
 * a stale instance in another room can never clobber a newer
 * saved edit by resending its old copy. (Date, deadline, door
 * mode and the pick dial already worked this way; name, meals,
 * invite words, questions and look now join them.)
 */
import type { DoorMode, VenueTheme } from "@/lib/types";

export interface SettingsPatchInput {
  name: string;
  dateMoved: boolean;
  date: string;
  meals: { en: string; ar: string }[];
  inviteText: string;
  aiApproved: boolean;
  questions: string[];
  themeKey: string;
  themeOverride: VenueTheme | null;
  confirmMealRemoval: boolean;
  deadline: string;
  originalDeadline: string;
  doorMode: DoorMode;
  originalDoorMode: DoorMode;
  pickMode: "instant" | "approval";
  originalPickMode: "instant" | "approval";
  approvalExpectation: string;
  originalExpectation: string;
  autoApproveClean: boolean;
  originalAutoClean: boolean;
  original: {
    name: string;
    meals: { en: string; ar: string }[];
    inviteText: string;
    questions: string[];
    themeKey: string;
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function mealsChanged(i: SettingsPatchInput): boolean {
  return !same(i.meals, i.original.meals);
}

export function buildSettingsPatch(
  i: SettingsPatchInput,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (i.name.trim() !== i.original.name) patch.name = i.name.trim();
  // Only when it moved — an unmoved date is not resent.
  if (i.dateMoved) patch.date = i.date;
  if (mealsChanged(i)) {
    patch.mealOptions = i.meals.map((m) => m.en.trim()).filter(Boolean);
    patch.mealOptionsAr = i.meals.map((m) => m.ar.trim());
    // v2.5 (A9): the host confirmed removing meals guests chose.
    if (i.confirmMealRemoval) patch.confirmMealRemoval = true;
  }
  if (i.inviteText !== i.original.inviteText) {
    patch.inviteText = i.inviteText.trim() || null;
    if (i.aiApproved) patch.aiApproved = true;
  }
  if (!same(i.questions, i.original.questions)) {
    patch.customQuestions = i.questions.map((q) => q.trim()).filter(Boolean);
  }
  if (i.themeKey !== i.original.themeKey) {
    patch.themeOverride = i.themeOverride;
  }
  // Transform3: no doorPin here — the Night room is its one home.
  // v2.6 (P1-4): the deadline, only when it moved — null clears it.
  if (i.deadline !== i.originalDeadline) {
    patch.numbersDeadline = i.deadline
      ? new Date(i.deadline).toISOString()
      : null;
  }
  // Door rule — only when it moved; the server enforces the
  // mid-night lock (409 DOOR_MODE_LOCKED).
  if (i.doorMode !== i.originalDoorMode) patch.doorMode = i.doorMode;
  // v2.8 Wave 2 (control dial): only when they moved.
  if (i.pickMode !== i.originalPickMode) patch.pickMode = i.pickMode;
  if (i.approvalExpectation.trim() !== i.originalExpectation) {
    patch.approvalExpectation = i.approvalExpectation.trim() || null;
  }
  if (i.autoApproveClean !== i.originalAutoClean) {
    patch.autoApproveClean = i.autoApproveClean;
  }
  return patch;
}
