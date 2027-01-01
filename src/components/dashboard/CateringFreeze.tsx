"use client";
/**
 * Catering freeze + live diff (Wave 4 Slice 3). The host freezes
 * the numbers they gave the kitchen; later changes show as an
 * honest diff with a draft they copy and send THEMSELVES.
 * Nothing here sends anything, ever.
 *
 * Design40 S2: a disclosure row directly under the one meals line
 * (MealCounts) — summary carries covers + meal numbers once, the
 * freeze/diff/draft detail opens on demand. Load/act failures
 * render OUTSIDE the disclosure so an error can never hide folded.
 * Freeze/unfreeze/copy outcomes are unchanged.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { mealDisplayName } from "@/lib/i18n-client";
import {
  cateringDiff, cateringDraft, cateringSnapshot,
} from "@/lib/shared/host-calm";
import { copyTextHonestly, ErrorNotice, LoadFailedNotice } from "@/components/ui";
import type { Event, GuestView, VenueTheme } from "@/lib/types";
import type { HostCalmClientState, HostCalmError } from "./useHostCalm";

export default function CateringFreeze({
  event, guests, theme, hasSeating, freeze, busy, onFreeze, onUnfreeze,
  calmError = null, onCalmRetry,
}: {
  event: Event;
  guests: GuestView[];
  theme: VenueTheme;
  hasSeating: boolean;
  freeze: HostCalmClientState["freeze"];
  busy: boolean;
  onFreeze: () => void;
  onUnfreeze: () => void;
  /** Load failure holds freeze/unfreeze (state unknown); act
      failure leaves the same button as the retry. */
  calmError?: HostCalmError;
  onCalmRetry?: () => void;
}) {
  const { dict, lang } = useLang();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  if (event.mealOptions.length === 0) return null;
  const now = cateringSnapshot(guests, hasSeating);
  const diff = freeze ? cateringDiff(freeze.snapshot, now) : [];
  const draft = freeze
    ? cateringDraft(event.name, freeze.snapshot, now, {
        frozen: dict.calmFrozenAt, now: dict.calmFreezeTitle, covers: dict.calmCovers,
      })
    : "";
  const mealName = (m: string) => mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang);
  const coversLine = (
    <>
      {dict.calmCovers}: <bdi dir="ltr">{now.covers}</bdi>
      {event.mealOptions.map((m) => (
        <span key={m}> · {mealName(m)} <bdi dir="ltr">{now.meals[m] ?? 0}</bdi></span>
      ))}
    </>
  );
  return (
    <section id="catering-freeze" className="mt-2">
      {calmError === "load" && onCalmRetry && (
        <LoadFailedNotice onRetry={onCalmRetry} />
      )}
      {calmError === "act" && (
        <ErrorNotice title={dict.errorTitle} reason={dict.errorWhy} action={dict.errorNext} />
      )}
      <details data-catering-freeze>
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 text-sm [&::-webkit-details-marker]:hidden">
          <strong>{dict.calmFreezeTitle}</strong>
          {/* Covers only here: per-meal numbers live once, on the
              MealCounts line directly above; detail repeats them
              inside the disclosure, on demand. */}
          <span className="chrome-ink-2">
            {dict.calmCovers}: <bdi dir="ltr">{now.covers}</bdi>
          </span>
          {freeze && (
            <span className="chrome-ink-2">
              · {dict.calmFrozenAt}{" "}
              <bdi>{new Date(freeze.frozenAt).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</bdi>
            </span>
          )}
          <span aria-hidden="true" className="ms-auto">⌄</span>
        </summary>
        <p className="mt-1 text-sm chrome-ink-2">{dict.calmFreezeWhat}</p>
        <p className="mt-2 text-sm">{coversLine}</p>
      {!freeze ? (
        <button type="button" disabled={busy || calmError === "load"} onClick={onFreeze}
          className="btn-secondary mt-3 min-h-11 rounded-full border px-4 py-2 text-sm font-semibold">
          {dict.calmFreezeNow}
        </button>
      ) : (
        <div className="mt-3 text-sm">
          <p className="chrome-ink-2">
            {dict.calmFrozenAt}:{" "}
            <bdi>{new Date(freeze.frozenAt).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</bdi>
            {" · "}{dict.calmCovers} <bdi dir="ltr">{freeze.snapshot.covers}</bdi>
          </p>
          {diff.length === 0 && freeze.snapshot.covers === now.covers ? (
            <p className="mt-2">{dict.calmNoChange}</p>
          ) : (
            <>
              <ul className="mt-2 space-y-1">
                {diff.map((r) => (
                  <li key={r.meal}>
                    {mealName(r.meal)}: <bdi dir="ltr">{r.frozen} → {r.now} ({r.delta > 0 ? "+" : ""}{r.delta})</bdi>
                  </li>
                ))}
              </ul>
              <p className="mt-3 chrome-ink-2">{dict.calmDraft}</p>
              <pre className="mt-1 whitespace-pre-wrap rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3" dir="auto">{draft}</pre>
              <button type="button" className="btn-secondary mt-2 rounded-full border px-4 py-2 font-semibold" aria-live="polite"
                onClick={() => { void copyTextHonestly(draft).then((ok) => setCopyState(ok ? "copied" : "failed")); }}>
                {copyState === "copied" ? dict.calmCopied
                  : copyState === "failed" ? dict.copyFailed : dict.calmCopyDraft}
              </button>
            </>
          )}
          <button type="button" disabled={busy || calmError === "load"} onClick={onUnfreeze}
            className="btn-secondary ms-2 mt-2 rounded-full border px-4 py-2 font-semibold">
            {dict.calmUnfreeze}
          </button>
          <button type="button" disabled={busy || calmError === "load"} onClick={onFreeze}
            className="btn-secondary ms-2 mt-2 rounded-full border px-4 py-2 font-semibold">
            {dict.calmFreezeNow}
          </button>
        </div>
      )}
      </details>
    </section>
  );
}
