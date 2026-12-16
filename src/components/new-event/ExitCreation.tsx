"use client";

/**
 * ExitCreation — the labelled way out of /events/new (clarity
 * slice B). Leaving was browser-back only, with the draft's
 * fate unstated. The core choices now persist on this device
 * (useNewEventDraft), so the note says that plainly, and a
 * restored draft is named with a quiet start-over beside it —
 * never a surprise pre-filled form. When the hall photo was too
 * large to keep on the device, the notice says so and asks for
 * it again instead of losing it silently. Quiet, never gold: the
 * one distinct element remains finishing the event.
 */
import Link from "next/link";
import { X } from "lucide-react";
import type { Dict } from "@/lib/i18n-client";
import type { DraftRestoredState } from "./useNewEventDraft";

export default function ExitCreation({
  dict,
  signedIn,
  draftRestored = "none",
  onDiscardDraft,
}: {
  dict: Dict;
  signedIn: boolean;
  draftRestored?: DraftRestoredState;
  onDiscardDraft?: () => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
      <Link
        href={signedIn ? "/home" : "/"}
        className="quiet-link inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold"
      >
        <X aria-hidden size={16} />
        <span>{dict.newEventExit}</span>
      </Link>
      <p className="chrome-ink-2 text-sm">{dict.newEventExitWhat}</p>
      {draftRestored !== "none" && (
        <p
          role="status"
          className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold"
        >
          <span>
            {draftRestored === "photo-omitted"
              ? dict.newEventDraftRestoredPhotoOmitted
              : dict.newEventDraftRestored}
          </span>
          {onDiscardDraft && (
            <button
              type="button"
              onClick={onDiscardDraft}
              className="quiet-link inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {dict.newEventDraftDiscard}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
