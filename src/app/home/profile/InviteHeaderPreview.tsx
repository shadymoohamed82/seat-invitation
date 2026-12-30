"use client";

/**
 * Invitation-header preview (Phase 4, O4) — the quality gate.
 *
 * Shows the organizer's mark (logo, or the monogram fallback) with
 * a sample event name and the host line, BEFORE the host saves —
 * a logo that looks wrong here is the host's decision, not a
 * surprise on the night (the Kee/Zaffa live-preview lesson,
 * proposal §2b). It renders the DRAFT values being edited, never
 * the saved profile, and it never touches the live guest surfaces
 * (those are O5).
 *
 * The language flip is preview-local: it switches the preview's
 * language only, so the host checks both scripts without leaving
 * the form. The flip reads the other language's dictionary from
 * the provider cache (getCachedDict — the page toggle preloads it
 * after first paint; loadDict waits for the chunk if the preload
 * has not finished yet, so the preview never renders untranslated).
 * The whole preview — the sample event name, the "Hosted by"
 * label and the fallback note — follows the PREVIEW language, not
 * the page language: a preview that showed an Arabic name under an
 * English "Hosted by" would not be what the guest sees.
 */
import { useState } from "react";
import { getCachedDict, loadDict } from "@/lib/i18n-client";
import type { Dict, Lang } from "@/lib/i18n-client";
import {
  organizerMonogram,
  resolveDisplayName,
  type OrganizerNameFields,
} from "@/lib/shared/organizer-identity";

export interface PreviewDraft extends OrganizerNameFields {
  /** Data URL, or null (monogram fallback). */
  logo: string | null;
  /** "#RRGGBB", or null (gold). */
  accent: string | null;
  showOnInvitations: boolean;
}

export default function InviteHeaderPreview({
  draft,
  dict,
  lang,
}: {
  draft: PreviewDraft;
  dict: Dict;
  lang: Lang;
}) {
  const [previewLang, setPreviewLang] = useState<Lang>(lang);
  const name = resolveDisplayName(draft, previewLang);
  const monogram = organizerMonogram(draft, previewLang);
  const accent = draft.accent ?? "var(--brand-gold)";
  // The preview's own dictionary: the sample event name, the
  // "Hosted by" label and the fallback note are preview content,
  // so they read in the preview language. The section title and
  // the explainer above stay in the page dictionary (editor
  // chrome). The page dict is the fallback until the other dict
  // has loaded — the flip below never switches before it has.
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
          style={{ borderColor: "var(--gold-hairline-solid)" }}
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
                  ? { backgroundColor: "var(--brand-gold)", color: "var(--preview-ink)" }
                  : undefined
              }
            >
              {l === "en" ? "EN" : "عربي"}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.profilePreviewWhat}</p>

      {/* The invitation header is black in both themes — the card
          below is deliberately fixed black with ivory ink, not a
          theme token, so the preview shows what the guest sees. */}
      <div
        className="mt-4 rounded-2xl border p-6 text-center"
        style={{ backgroundColor: "var(--preview-night)", borderColor: "var(--gold-hairline)" }}
        dir={previewLang === "ar" ? "rtl" : "ltr"}
        lang={previewLang}
      >
        {draft.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={draft.logo}
            alt=""
            className="mx-auto h-20 w-20 rounded-full border object-contain"
            style={{ borderColor: accent }}
          />
        ) : (
          <span
            aria-hidden="true"
            className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border font-serif text-4xl font-semibold"
            style={{ borderColor: accent, color: accent }}
          >
            {monogram ?? "·"}
          </span>
        )}
        <p
          className="font-script mt-4 break-words text-4xl leading-tight"
          style={{ color: "var(--preview-ivory)" }}
        >
          {previewDict.profilePreviewEvent}
        </p>
        {draft.showOnInvitations ? (
          name.value ? (
            <>
              <p className="mt-3 text-sm tracking-wide" style={{ color: accent }}>
                {previewDict.profileHostedBy} <bdi className="font-bold">{name.value}</bdi>
              </p>
              {name.fallback && (
                <p className="mt-1 text-xs opacity-60" style={{ color: "var(--preview-ivory)" }}>
                  {previewLang === "ar"
                    ? previewDict.profileFallbackAr
                    : previewDict.profileFallbackEn}
                </p>
              )}
            </>
          ) : null
        ) : (
          <p className="mt-3 text-xs opacity-60" style={{ color: "var(--preview-ivory)" }}>
            {previewDict.profilePreviewHidden}
          </p>
        )}
      </div>
    </div>
  );
}
