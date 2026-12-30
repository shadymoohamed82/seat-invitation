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
      <p className="mt-1 font-serif text-lg font-semibold">
        {dict.studioConfirmTitle}
      </p>
      <p className="mt-1 text-sm leading-relaxed">{dict[frame.nextKey]}</p>
      <p className="mt-1 text-sm leading-relaxed">
        {dict[frame.secondKey]}
      </p>
    </div>
  );
}

export function StudioPublishAction({
  draft, signedIn, busy, signInHref, onPublish,
}: {
  draft: StudioDraft; signedIn: boolean; busy: boolean;
  signInHref: string | null; onPublish: () => void;
}) {
  const { dict } = useLang();
  const frame = studioConfirmFrame({
    occasion: draft.occasion, linkMode: draft.linkMode,
    pickMode: draft.pickMode, signedIn,
  });
  const primary = {
    backgroundColor: frame.accent, color: frame.onAccent,
  } as const;
  return signInHref ? (
    <div className="space-y-2">
      <Link href={signInHref} style={primary}
        className="inline-flex min-h-11 items-center rounded-full px-6 py-3 font-semibold">
        {dict.accountSaveToAccount}
      </Link>
      <p className="chrome-ink-2 text-sm">{dict.accountSaveToAccountWhat}</p>
    </div>
  ) : (
    <button type="button" disabled={busy} aria-busy={busy} style={primary}
      onClick={onPublish}
      className="min-h-11 rounded-full px-6 py-3 font-semibold disabled:opacity-60">
      {busy ? dict.createEventSaving : dict[frame.publishKey]}
    </button>
  );
}
