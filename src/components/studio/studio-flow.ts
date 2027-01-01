/**
 * Rebuild38 studio flow — pure core for the fastest honest
 * creation path. Research integrated while building (study,
 * never copy): specialist invitation editors (Paperless Post's
 * choose → personalize → share, Zola/Joy fill-in-the-design)
 * win by one visible next action and editing the object
 * itself; form research (GOV.UK/NN/g/Baymard line) says mark
 * optional, put the error next to its field, and move focus
 * to the first problem on submit. This module is those three
 * rules as data: what is still missing, the one next step,
 * and the exact field a preview tap edits. No state, no send.
 */
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import type { StudioDraft } from "@/lib/shared/studio-draft";

/** The only two things publishing truly requires. Everything
 *  else — place, words, photo, programme — is the host's
 *  choice (persona-true defaults), so readiness never invents
 *  extra homework. A past date is missing, not ready. */
export type StudioMissing = "names" | "date";

export function studioMissing(
  draft: Pick<StudioDraft, "name" | "date">,
  now: number,
): StudioMissing[] {
  const missing: StudioMissing[] = [];
  if (draft.name.trim() === "") missing.push("names");
  const when = draft.date ? new Date(draft.date).getTime() : NaN;
  if (Number.isNaN(when) || when < now) missing.push("date");
  return missing;
}

/** Preview truth (Product41): the guest renderer needs a name
 *  and a date before the host has typed theirs, so sample values
 *  stand in (studioPreviewEvent). Preview data must equal the
 *  form — where it cannot yet, the stand-in is labelled in the
 *  caption, never passed off as the host's own. A past date is
 *  the host's real entry and shows as typed, so it is not a
 *  stand-in. */
export type StudioSampleStandIn = "names" | "date";

export function studioSampleStandIns(
  draft: Pick<StudioDraft, "name" | "date">,
): StudioSampleStandIn[] {
  const standIns: StudioSampleStandIn[] = [];
  if (draft.name.trim() === "") standIns.push("names");
  if (draft.date === "") standIns.push("date");
  return standIns;
}


/** Direct manipulation, completed: tapping a part of the
 *  opened invitation lands on the exact field that edits it
 *  (highlighted), not merely the top of its step. Parts the
 *  Studio cannot edit (families/story/music/gifts render from
 *  later rooms) land on the nearest honest field — the words
 *  for text parts, the date for the rest of details. */
export function studioFieldForPreviewPart(part: PreviewPart): string {
  switch (part) {
    case "names":
      return "studio-field-names";
    case "countdown":
    case "details":
      return "studio-field-date";
    case "location":
      return "studio-field-place";
    case "photo":
      return "studio-field-photo";
    case "programme":
      return "studio-field-programme";
    case "inviteText":
    case "families":
    case "story":
    case "music":
    case "gifts":
      return "studio-field-invite-text";
  }
}

/** "Start from an example" fills gaps only. It used to replace
 *  the whole draft whenever the name was empty — a typed date,
 *  place, photo or programme vanished without a word. The
 *  host's own entries always win; the example supplies the
 *  rest, and identity (draftId/publish state) is the caller's. */
export function mergeExamplePreserving(
  draft: StudioDraft,
  example: StudioDraft,
): StudioDraft {
  return {
    ...example,
    name: draft.name.trim() ? draft.name : example.name,
    date: draft.date || example.date,
    place: draft.place.trim() ? draft.place : example.place,
    inviteText: draft.inviteText.trim()
      ? draft.inviteText
      : example.inviteText,
    coverPhoto: draft.coverPhoto ?? example.coverPhoto,
    program: draft.program.length ? draft.program : example.program,
    hiddenSections: draft.hiddenSections.length
      ? draft.hiddenSections
      : example.hiddenSections,
    linkMode: draft.linkMode,
    pickMode: draft.pickMode,
    designId: draft.designId,
    patternId: draft.patternId,
  };
}

/** WAI-ARIA radio-group keyboard contract for the world/look
 *  pickers: arrows move and wrap, Home/End jump, horizontal
 *  arrows follow reading direction. Returns the target index
 *  or null when the key is not the group's to handle. */
export function radioKeyTarget(
  key: string,
  index: number,
  count: number,
  rtl: boolean,
): number | null {
  if (count <= 0) return null;
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const backward = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === forward || key === "ArrowDown") return (index + 1) % count;
  if (key === backward || key === "ArrowUp") {
    return (index - 1 + count) % count;
  }
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
