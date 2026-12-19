"use client";

/**
 * The one contextual hint on an organizer screen (S10).
 * Renders nothing until dismissal state is known (no flash of
 * a hint already dismissed), one hint only, dismiss persists
 * per hint id on this device and never repeats. Waheed: quiet
 * chrome card, teddy small, gold only on the one next step.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { SeatMascot } from "@/components/mascot";
import {
  CONTEXTUAL_HINTS,
  HINT_DISMISS_COPY,
  hintStorageKey,
  pickHint,
  type HintSurface,
} from "@/lib/contextual-hints";

export default function ContextualHint({ surface }: { surface: HintSurface }) {
  const { lang } = useLang();
  const [dismissed, setDismissed] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    const seen = new Set<string>();
    try {
      for (const h of CONTEXTUAL_HINTS) {
        if (window.localStorage.getItem(hintStorageKey(h.id)) === "1")
          seen.add(h.id);
      }
    } catch {
      /* private mode: treat all as dismissed, never nag */
      for (const h of CONTEXTUAL_HINTS) seen.add(h.id);
    }
    setDismissed(seen);
  }, []);

  if (!dismissed) return null;
  const hint = pickHint(surface, dismissed);
  if (!hint) return null;
  const copy = hint[lang];

  const dismiss = () => {
    try {
      window.localStorage.setItem(hintStorageKey(hint.id), "1");
    } catch {
      /* still hide for this visit */
    }
    setDismissed(new Set([...dismissed, hint.id]));
  };

  return (
    <aside
      data-contextual-hint={hint.id}
      className="chrome-card mt-4 flex items-start gap-3 p-4"
    >
      <SeatMascot state="welcome" size={44} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed">{copy.text}</p>
        {hint.href && copy.action && (
          <Link
            href={hint.href}
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
          >
            {copy.action}
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={HINT_DISMISS_COPY[lang]}
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-lg opacity-70 hover:opacity-100"
      >
        <span aria-hidden="true">×</span>
      </button>
    </aside>
  );
}
