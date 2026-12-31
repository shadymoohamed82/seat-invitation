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
      className="mt-6 rounded-2xl border-s-4 px-4 py-3"
      style={{ backgroundColor: frame.soft, color: frame.ink,
        borderInlineStartColor: frame.accent }}>
      <p className="text-xs font-bold uppercase tracking-widest"
        style={{ color: frame.accent }}>
        {occasionName}
      </p>
      <p className="mt-1 chrome-title text-lg">
        {dict.studioConfirmTitle}
      </p>
      <p className="mt-1 text-sm leading-relaxed">{dict[frame.nextKey]}</p>
      <p className="mt-1 text-sm leading-relaxed">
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
  const primary = {
    backgroundColor: frame.accent, color: frame.onAccent,
  } as const;
  return (
    <div
      data-studio-publish-bar
      className="chrome-card sticky bottom-24 z-30 flex flex-col gap-3 px-4 py-3 pe-[5.5rem] shadow-xl sm:flex-row sm:flex-wrap sm:items-center lg:bottom-6 lg:pe-4"
    >
      {missing.length > 0 ? (
        <>
          <p className="min-w-0 text-sm font-semibold sm:flex-1">
            {missing.length === 2 ? copy.missingBoth : copy.stillNeeded}
          </p>
          <div className="flex gap-2">
            {missing.map((m) => (
              <button
                key={m}
                type="button"
                data-studio-missing={m}
                onClick={() => onJumpMissing(m)}
                className="chrome-accent-solid min-h-11 flex-1 rounded-full px-5 py-2.5 text-sm font-bold sm:flex-none"
              >
                {m === "names" ? copy.missingNames : copy.missingDate}
              </button>
            ))}
          </div>
        </>
      ) : signInHref ? (
        <>
          <Link href={signInHref} style={primary}
            className="inline-flex min-h-11 items-center rounded-full px-6 py-3 font-semibold">
            {dict.accountSaveToAccount}
          </Link>
          <p className="chrome-ink-2 min-w-0 flex-1 text-sm">
            {dict.accountSaveToAccountWhat}
          </p>
        </>
      ) : (
        <>
          <button type="button" disabled={busy} aria-busy={busy} style={primary}
            onClick={onPublish}
            className="min-h-11 rounded-full px-6 py-3 font-semibold disabled:opacity-60">
            {busy ? dict.createEventSaving : dict[frame.publishKey]}
          </button>
          <p className="chrome-ink-2 min-w-0 flex-1 text-sm">
            {copy.readyToPublish}
          </p>
        </>
      )}
    </div>
  );
}
