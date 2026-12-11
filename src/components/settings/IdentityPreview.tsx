"use client";

/**
 * "What the guest sees" preview for one event (Phase 4, O5) —
 * the Settings-side proof that the effective identity (profile +
 * overrides) reads right.
 *
 * It renders the invitation header AS THE GUEST SEES IT: the
 * event seal (the event name's initial, gold ring, as on the real
 * invitation) + the script event name + the host line with the
 * resolved mark SMALL beside it (OrganizerMark, h-5 w-5 — the
 * same component the guest surfaces use, so the preview can never
 * drift from them). Decision (b), locked 2026-12-08, supersedes
 * the O5 text-only reading: the mark renders on the guest
 * surfaces, so it renders here too, at the same scale, in the
 * same place — a preview that hid the mark would show the host
 * something the guest will not see.
 *
 * The language flip is preview-local (the O4 InviteHeaderPreview
 * pattern): it switches the preview's language only, reading the
 * other language's dictionary from the provider cache
 * (getCachedDict — the page toggle preloads it after first paint;
 * loadDict waits for the chunk if the preload has not finished
 * yet, so the preview never renders untranslated). The event name
 * is host-typed data, shown as typed in both languages; the
 * "Hosted by" label and the fallback note follow the PREVIEW
 * language, not the page language.
 *
 * The card is deliberately fixed black with ivory ink, not a theme
 * token, so the preview shows what the guest sees (the O4
 * preview precedent). The accent is the effective one — gold, or
 * the organizer's brand colour where one applies.
 */
import { useState } from "react";
import { getCachedDict, loadDict } from "@/lib/i18n-client";
import type { Dict, Lang } from "@/lib/i18n-client";
import {
  resolveDisplayName,
} from "@/lib/shared/organizer-identity";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";
import OrganizerMark from "@/components/invite/OrganizerMark";

export default function IdentityPreview({
  eventName,
  effective,
  dict,
  lang,
}: {
  eventName: string;
  effective: EffectiveOrganizerIdentity | null;
  dict: Dict;
  lang: Lang;
}) {
  const [previewLang, setPreviewLang] = useState<Lang>(lang);
  const name = effective ? resolveDisplayName(effective, previewLang) : { value: null, fallback: false };
  const accent = effective?.accent ?? "#C9A227";
  // The preview's own dictionary: the "Hosted by" label and the
  // fallback note are preview content, so they read in the preview
  // language. The section title and the explainer above stay in the
  // page dictionary (editor chrome). The page dict is the fallback
  // until the other dict has loaded — the flip below never switches
  // before it has.
  const previewDict = getCachedDict(previewLang) ?? dict;

  function flip(next: Lang): void {
    if (next === previewLang) return;
    if (getCachedDict(next)) {
      setPreviewLang(next);
      return;
    }
    void loadDict(next).then(() => setPreviewLang(next));
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-serif text-xl font-semibold">{dict.profilePreviewTitle}</h3>
        <div
          className="flex shrink-0 overflow-hidden rounded-full border text-sm font-bold"
          style={{ borderColor: "#C9A22788" }}
          role="group"
          aria-label={dict.profilePreviewTitle}
        >
          {(["en", "ar"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={previewLang === l}
              onClick={() => flip(l)}
              className="px-3 py-1.5"
              style={
                previewLang === l
                  ? { backgroundColor: "#C9A227", color: "#111111" }
                  : undefined
              }
            >
              {l === "en" ? "EN" : "عربي"}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm leading-relaxed opacity-70">{dict.identityPreviewWhat}</p>

      <div
        className="mt-4 rounded-2xl border p-6 text-center"
        style={{ backgroundColor: "#0B0B0B", borderColor: "#C9A22744" }}
        dir={previewLang === "ar" ? "rtl" : "ltr"}
        lang={previewLang}
      >
        {/* The event seal, as the guest sees it: the event name's
            initial in a gold ring. The organizer's mark is NOT the
            seal — it renders small beside the host line below (see
            the file header), at the same scale the guest sees. */}
        <span
          aria-hidden="true"
          className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border font-serif text-3xl font-semibold"
          style={{ borderColor: accent, color: accent }}
        >
          {eventName.charAt(0).toUpperCase() || "·"}
        </span>
        <p
          className="font-script mt-4 break-words text-4xl leading-tight"
          style={{ color: "#F5EFE0" }}
        >
          {eventName}
        </p>
        {effective ? (
          name.value ? (
            <>
              <p className="mt-3 flex items-center justify-center gap-2 text-sm tracking-wide" style={{ color: accent }}>
                <OrganizerMark organizer={effective} lang={previewLang} tone="accent" accent={accent} />
                <span>
                  {previewDict.profileHostedBy} <bdi className="font-bold">{name.value}</bdi>
                </span>
              </p>
              {name.fallback && (
                <p className="mt-1 text-xs opacity-60" style={{ color: "#F5EFE0" }}>
                  {previewLang === "ar"
                    ? previewDict.profileFallbackAr
                    : previewDict.profileFallbackEn}
                </p>
              )}
            </>
          ) : null
        ) : (
          <p className="mt-3 text-xs opacity-60" style={{ color: "#F5EFE0" }}>
            {previewDict.identityPreviewHidden}
          </p>
        )}
      </div>
    </div>
  );
}
