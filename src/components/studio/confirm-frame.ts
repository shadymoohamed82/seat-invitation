/**
 * Studio confirm framing — pure model (Design43 lane B).
 * The last step speaks in the occasion's own world: its accent
 * is the ONE action colour (gold is the wedding world's accent,
 * never every occasion's), and the what-happens-next lines follow
 * the dials actually chosen — link mode, reply mode, and whether
 * an account is still to be asked for. Account truth: exploring
 * and editing needed none; it is asked only to save/publish.
 * Nothing here sends anything; the organizer sends links
 * themselves after publishing.
 */
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import type { StudioDraft, StudioOccasion } from "@/lib/shared/studio-draft";

export interface StudioConfirmFrame {
  /** The occasion world's accent — the one action colour. */
  accent: string;
  /** Readable text on that accent (the world's ground). */
  onAccent: string;
  /** World ground/soft/ink for the framing surface. */
  ground: string;
  soft: string;
  ink: string;
  /** What publishing does next, per link dial. */
  nextKey: "studioNextGeneral" | "studioNextPrivate";
  /** Reply truth when signed in; account truth when not. */
  secondKey:
    | "studioNextReplyInstant"
    | "studioNextReplyApproval"
    | "studioNextAccount";
  /** Publish label — private mode never promises one link. */
  publishKey: "studioPublish" | "studioPublishPrivate";
}

export function studioConfirmFrame(input: {
  occasion: StudioOccasion;
  linkMode: StudioDraft["linkMode"];
  pickMode: StudioDraft["pickMode"];
  signedIn: boolean;
}): StudioConfirmFrame {
  const { palette } = OCCASION_WORLDS[input.occasion];
  const priv = input.linkMode === "private";
  return {
    accent: palette.accent,
    onAccent: palette.ground,
    ground: palette.ground,
    soft: palette.soft,
    ink: palette.ink,
    nextKey: priv ? "studioNextPrivate" : "studioNextGeneral",
    secondKey: !input.signedIn
      ? "studioNextAccount"
      : input.pickMode === "approval"
        ? "studioNextReplyApproval"
        : "studioNextReplyInstant",
    publishKey: priv ? "studioPublishPrivate" : "studioPublish",
  };
}
