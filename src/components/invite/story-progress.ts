/**
 * Guest story progress (check12 slice A): extracted verbatim from
 * InviteFlow.tsx, which re-exports these names so its public
 * surface is unchanged.
 */
import type { InviteStep } from "./useInviteFlow";
import { frameIndexForStep, type GuestFrame } from "@/lib/shared/guest-journey";

/**
 * B-INVITE — the story progress bar: the four guest frames
 * (invitation → hall → confirm → entry card) as four segments.
 * Completed frames are filled, the frame the guest is on is half,
 * frames ahead are empty — so the bar always shows where the guest
 * is. Change flows ride on their base frame (change-map = the hall,
 * change-confirm / change-meal = confirm); the waiting room is the
 * hall frame, the declined screen is the invitation frame.
 */
export function storyStepIndex(step: InviteStep): number {
  switch (step) {
    case "invite":
    case "declined":
      return 0;
    case "map":
    case "waiting":
    case "change-map":
      return 1;
    case "confirm":
    case "change-confirm":
    case "change-meal":
      return 2;
    case "card":
      return 3;
  }
}

export type StorySegment = "filled" | "half" | "empty";

export function storySegments(
  step: InviteStep,
  frames: GuestFrame[] = ["invite", "hall", "confirm", "card"],
): StorySegment[] {
  // Slice E: segments are THIS guest's frames — a no-hall guest
  // walks three frames and never sees a ghost hall segment.
  const current = frameIndexForStep(frames, step);
  const last = frames.length - 1;
  return frames.map((_, i) =>
    i < current || (current === last && i === last)
      ? "filled"
      : i === current
        ? "half"
        : "empty",
  );
}
