"use client";

/**
 * Design43 confirm framing, extracted from StudioClient (file-size
 * ratchet, no cap raised): the occasion's own world, honest
 * what-happens-next for the dials chosen, account truth asked
 * only at save/publish, and the ONE publish/sign-in action in
 * the world's colour — gold only where the world is gold.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { studioConfirmFrame } from "./confirm-frame";
import { STUDIO_COPY } from "./studio-copy";
import type { StudioMissing } from "./studio-flow";

export function StudioConfirmBlock({
  draft, signedIn, occasionName,
}: { draft: StudioDraft; signedIn: boolean; occasionName: string }) {
  const { dict } = useLang();
  const frame = studioConfirmFrame({
    occasion: draft.occasion, linkMode: draft.linkMode,
    pickMode: draft.pickMode, signedIn,
  });
  return (
    <div data-studio-confirm={draft.occasion}
      className="sys-card mt-6"
      style={{ backgroundColor: frame.soft, color: frame.ink,
        borderInlineStartColor: frame.accent }}>
      <p className="sys-caption"
        style={{ color: frame.accent }}>
        {occasionName}
      </p>
      <p className="sys-heading mt-1">
        {dict.studioConfirmTitle}
      </p>
      <p className="sys-small mt-1">{dict[frame.nextKey]}</p>
      <p className="sys-small mt-1">
        {dict[frame.secondKey]}
      </p>
    </div>
  );
}

/**
 * Rebuild38 publish bar: sticky at the foot of the steps
 * column, always one thumb away — before, Publish sat below
 * every step AND the professional curtain, so finishing the
 * names meant scrolling the whole page to act. The bar is
 * honest about readiness: while names/date are missing it
 * names them and each name is a jump to its field; it never
 * shows a disabled button that cannot explain itself. When
 * ready, the one publish/sign-in action wears the world's
 * colour. ConfirmBlock above it only claims "ready" then.
 */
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
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
    >
      {missing.length > 0 ? (
        <>
          <p className="sys-small min-w-0 font-semibold sm:flex-1">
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
