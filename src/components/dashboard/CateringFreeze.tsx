"use client";
/**
 * Catering freeze + live diff (Wave 4 Slice 3). The host freezes
 * the numbers they gave the kitchen; later changes show as an
 * honest diff with a draft they copy and send THEMSELVES.
 * Nothing here sends anything, ever.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { mealDisplayName } from "@/lib/i18n-client";
import {
  cateringDiff, cateringDraft, cateringSnapshot,
} from "@/lib/shared/host-calm";
import { ErrorNotice, LoadFailedNotice } from "@/components/ui";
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
  const [copied, setCopied] = useState(false);
  if (event.mealOptions.length === 0) return null;
  const now = cateringSnapshot(guests, hasSeating);
  const diff = freeze ? cateringDiff(freeze.snapshot, now) : [];
  const draft = freeze
    ? cateringDraft(event.name, freeze.snapshot, now, {
        frozen: dict.calmFrozenAt, now: dict.calmFreezeTitle, covers: dict.calmCovers,
      })
    : "";
  const mealName = (m: string) => mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang);
  return (
    <section id="catering-freeze" className="card-admin mt-6 p-4">
      <h2 className="font-serif text-2xl font-semibold">{dict.calmFreezeTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.calmFreezeWhat}</p>
      <p className="mt-2 text-sm">
        {dict.calmCovers}: <bdi dir="ltr">{now.covers}</bdi>
        {event.mealOptions.map((m) => (
          <span key={m}> · {mealName(m)} <bdi dir="ltr">{now.meals[m] ?? 0}</bdi></span>
        ))}
      </p>
      {calmError === "load" && onCalmRetry && (
        <LoadFailedNotice onRetry={onCalmRetry} />
      )}
      {calmError === "act" && (
        <ErrorNotice title={dict.errorTitle} reason={dict.errorWhy} action={dict.errorNext} />
      )}
      {!freeze ? (
        <button type="button" disabled={busy || calmError === "load"} onClick={onFreeze}
          className="pill-action mt-3 min-h-11 rounded-full border px-4 py-2 text-sm font-semibold">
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
              <button type="button" className="pill-action mt-2 rounded-full border px-4 py-2 font-semibold"
                onClick={() => { void navigator.clipboard?.writeText(draft).then(() => setCopied(true), () => setCopied(false)); }}>
                {copied ? dict.calmCopied : dict.calmCopyDraft}
              </button>
            </>
          )}
          <button type="button" disabled={busy || calmError === "load"} onClick={onUnfreeze}
            className="pill-action ms-2 mt-2 rounded-full border px-4 py-2 font-semibold">
            {dict.calmUnfreeze}
          </button>
          <button type="button" disabled={busy || calmError === "load"} onClick={onFreeze}
            className="pill-action ms-2 mt-2 rounded-full border px-4 py-2 font-semibold">
            {dict.calmFreezeNow}
          </button>
        </div>
      )}
    </section>
  );
}
