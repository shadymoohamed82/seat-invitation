/**
 * Slice D tap-to-edit: which Studio step edits the part of the
 * guest invitation the host just tapped. Names have their own
 * step; cover photo, date/countdown, programme and place all
 * live in Details. Story/music cannot render in the Studio
 * preview (the draft carries no such content), but the map
 * stays total so a future part never lands nowhere.
 */
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import type { StudioGuideStepId } from "@/lib/shared/studio-guide";

export function studioStepForPreviewPart(
  part: PreviewPart,
): Extract<StudioGuideStepId, "names" | "details"> {
  return part === "names" ? "names" : "details";
}
