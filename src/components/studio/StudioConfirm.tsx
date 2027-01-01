"use client";

/**
 * The ONE publish bar, sticky at the foot of the whole editor:
 * honest about readiness (missing names are jumps to their
 * fields, never a disabled button without a reason), account
 * truth only at save/publish, one publish/sign-in action.
 * The old confirm block above it repeated this surface and is
 * deleted; the share step keeps only the guest share card.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { studioConfirmFrame } from "./confirm-frame";
import { STUDIO_COPY } from "./studio-copy";
import type { StudioMissing } from "./studio-flow";

export function StudioPublishAction({
  draft, signedIn, busy, signInHref, onPublish, missing, onJumpMissing,
}: {
  draft: StudioDraft; signedIn: boolean; busy: boolean;
  signInHref: string | null; onPublish: () => void;
  missing: StudioMissing[];
  onJumpMissing: (missing: StudioMissing) => void;
}) {
  const { dict, lang } = useLang();
  const copy = STUDIO_COPY[lang];
  const frame = studioConfirmFrame({
    occasion: draft.occasion, linkMode: draft.linkMode,
    pickMode: draft.pickMode, signedIn,
  });
  return (
    <div
      data-studio-publish-bar
      className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-40 mt-4 flex min-h-16 flex-row flex-wrap items-center gap-3 rounded-[20px] border border-[var(--sys-line)] bg-[var(--sys-surface)] py-2 pe-[76px] ps-3 shadow-[var(--sys-shadow,0_12px_32px_rgb(0_0_0/0.14))]"
    >
      {/* Phone: the link/reply dial states ride above the
          publish action — the chips panel sits under the canvas,
          so without this the host publishes blind to the dials
          chosen. Desktop keeps them beside the canvas. */}
      <p data-studio-dial-states className="sys-small sys-muted w-full lg:hidden">
        {draft.linkMode === "general" ? dict.generalLink : dict.privatePerGuest}
        {" · "}
        {draft.pickMode === "instant" ? dict.studioChipReplyInstant : dict.studioChipReplyApproval}
      </p>
      {missing.length > 0 ? (
        <>
          <p className="sys-small hidden min-w-0 font-semibold sm:block sm:flex-1">
            {missing.length === 2 ? copy.missingBoth : copy.stillNeeded}
          </p>
          <div className="flex gap-2">
            {missing.map((m) => (
              <button
                key={m}
                type="button"
                data-studio-missing={m}
                onClick={() => onJumpMissing(m)}
                className="btn-secondary flex-1 sm:flex-none"
              >
                {m === "names" ? copy.missingNames : copy.missingDate}
              </button>
            ))}
          </div>
        </>
      ) : signInHref ? (
        <>
          <Link href={signInHref} className="btn-primary">
            {dict.accountSaveToAccount}
          </Link>
          <p className="sys-small sys-muted min-w-0 flex-1">
            {dict.accountSaveToAccountWhat}
          </p>
        </>
      ) : (
        <>
          <button type="button" disabled={busy} aria-busy={busy}
            onClick={onPublish} className="btn-primary">
            {busy ? dict.createEventSaving : dict[frame.publishKey]}
          </button>
          <p className="sys-small sys-muted min-w-0 flex-1">
            {copy.readyToPublish}
          </p>
        </>
      )}
    </div>
  );
}
