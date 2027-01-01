"use client";

/**
 * Profile identity sections — extracted verbatim from
 * ProfileEditor.tsx (check8 slice A, god-component split):
 * identity, logo, contact, brand colour, show-on-invitations on
 * the dark card. Same fields, same order, same validation (in
 * profile-editor-shared.ts); the editor owns the draft state and
 * passes it down. No copy/i18n changes.
 */
import type { RefObject } from "react";
import type { Dict } from "@/lib/i18n-client";
import type { ProfileDraft } from "@/lib/shared/organizer-profile-draft";
import { ACCENT_MIN_CONTRAST_ON_BLACK } from "@/lib/shared/organizer-identity";
import { LOGO_ACCEPT, type LogoErrorCode } from "@/lib/shared/organizer-logo";
import {
  LOGO_ERROR_KEY,
  darkFieldStyle,
  inputClass,
  type SetProfileDraftField,
} from "./profile-editor-shared";

export default function ProfileIdentitySections({
  dict,
  draft,
  set,
  monogram,
  nameFallback,
  orgFallback,
  accentRatio,
  logoBusy,
  logoError,
  fileRef,
  onLogoFile,
}: {
  dict: Dict;
  draft: ProfileDraft;
  set: SetProfileDraftField;
  monogram: string | null;
  nameFallback: string | null;
  orgFallback: string | null;
  accentRatio: number | null;
  logoBusy: boolean;
  logoError: LogoErrorCode | null;
  fileRef: RefObject<HTMLInputElement | null>;
  onLogoFile: (file: File | undefined) => Promise<void>;
}) {
  return (
    <>
      {/* Step 7 (F P7): "Your identity" — name, logo, contact,
          brand colour, show-on-invitations — on a dark card
          echoing the preview above. Same fields, same order, same
          validation; only the grouping moved. The white fields
          keep the page's ink on a white ground (the EventDetails
          F-A rule): a transparent field on the dark card would
          vanish. */}
      <div
        data-work-deep-card
        className="rounded-3xl border p-5"
        style={{ borderColor: "color-mix(in srgb, var(--vivid) 35%, transparent)", background: "var(--scene-deep)", color: "var(--scene-deep-ink)" }}
      >
      {/* Identity — who hosts. */}
      <section aria-label={dict.profileIdentityTitle}>
        <h2 className="chrome-title text-2xl">{dict.profileIdentityTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {dict.profileIdentityWhat}
        </p>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="profile-display-en" className="text-sm font-bold">
              {dict.profileDisplayName}
            </label>
            <input
              id="profile-display-en"
              type="text"
              value={draft.displayName}
              onChange={(e) => set("displayName", e.target.value)}
              maxLength={120}
              autoComplete="name"
              className={inputClass}
              style={darkFieldStyle}
            />
          </div>
          <div>
            <label htmlFor="profile-display-ar" className="text-sm font-bold">
              {dict.profileDisplayNameAr}
            </label>
            <input
              id="profile-display-ar"
              type="text"
              value={draft.displayNameAr}
              onChange={(e) => set("displayNameAr", e.target.value)}
              maxLength={120}
              autoComplete="off"
              dir="rtl"
              lang="ar"
              className={inputClass}
              style={darkFieldStyle}
            />
            {nameFallback && (
              <p className="mt-1 text-sm chrome-ink-2">{nameFallback}</p>
            )}
          </div>
          <div>
            <label htmlFor="profile-org-en" className="text-sm font-bold">
              {dict.profileOrgName}
            </label>
            <input
              id="profile-org-en"
              type="text"
              value={draft.organizationName}
              onChange={(e) => set("organizationName", e.target.value)}
              maxLength={120}
              autoComplete="organization"
              className={inputClass}
              style={darkFieldStyle}
            />
          </div>
          <div>
            <label htmlFor="profile-org-ar" className="text-sm font-bold">
              {dict.profileOrgNameAr}
            </label>
            <input
              id="profile-org-ar"
              type="text"
              value={draft.organizationNameAr}
              onChange={(e) => set("organizationNameAr", e.target.value)}
              maxLength={120}
              autoComplete="off"
              dir="rtl"
              lang="ar"
              className={inputClass}
              style={darkFieldStyle}
            />
            {orgFallback && (
              <p className="mt-1 text-sm chrome-ink-2">{orgFallback}</p>
            )}
          </div>
        </div>
      </section>

      {/* Logo. */}
      <section className="mt-10" aria-label={dict.profileLogoTitle}>
        <h2 className="chrome-title text-2xl">{dict.profileLogoTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.profileLogoWhat}</p>
        <div className="mt-4 flex items-center gap-4">
          {draft.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={draft.logo}
              alt=""
              className="h-20 w-20 shrink-0 rounded-full border object-contain"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border font-serif text-3xl font-semibold"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))", color: "var(--chrome-accent-strong)" }}
            >
              {monogram ?? "·"}
            </span>
          )}
          <div className="flex flex-wrap gap-2">
            <label
              htmlFor="profile-logo-file"
              className="btn-primary inline-block cursor-pointer rounded-full px-4 py-2 text-sm font-bold"
            >
              {logoBusy ? dict.profileSaving : dict.profileLogoChoose}
            </label>
            <input
              ref={fileRef}
              id="profile-logo-file"
              type="file"
              accept={LOGO_ACCEPT}
              className="sr-only"
              onChange={(e) => void onLogoFile(e.target.files?.[0])}
            />
            {draft.logo && (
              <button
                type="button"
                onClick={() => set("logo", null)}
                className="btn-secondary rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              >
                {dict.profileLogoRemove}
              </button>
            )}
          </div>
        </div>
        {logoError && (
          <p className="mt-2 text-sm font-semibold" role="alert">
            {dict[LOGO_ERROR_KEY[logoError]]}
          </p>
        )}
      </section>

      {/* Contact. */}
      <section className="mt-10" aria-label={dict.profileContactTitle}>
        <h2 className="chrome-title text-2xl">{dict.profileContactTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {dict.profileContactWhat}
        </p>
        {draft.legacyContact &&
          !draft.contactWhatsapp &&
          !draft.contactEmail && (
            <p className="mt-2 text-sm chrome-ink-2">
              {dict.profileContactLegacy.replace("{contact}", draft.legacyContact)}
            </p>
          )}
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="profile-contact-wa" className="text-sm font-bold">
              {dict.profileContactWhatsapp}
            </label>
            <input
              id="profile-contact-wa"
              type="tel" inputMode="tel" value={draft.contactWhatsapp}
              onChange={(e) => set("contactWhatsapp", e.target.value)}
              maxLength={120}
              autoComplete="tel"
              dir="ltr"
              className={inputClass}
              style={darkFieldStyle}
            />
          </div>
          <div>
            <label htmlFor="profile-contact-email" className="text-sm font-bold">
              {dict.profileContactEmail}
            </label>
            <input
              id="profile-contact-email"
              type="email" inputMode="email" value={draft.contactEmail}
              onChange={(e) => set("contactEmail", e.target.value)}
              maxLength={120}
              autoComplete="email"
              dir="ltr"
              className={inputClass}
              style={darkFieldStyle}
            />
          </div>
        </div>
      </section>

      {/* Brand colour — one accent only (D5, revised). */}
      <section className="mt-10" aria-label={dict.profileColourTitle}>
        <h2 className="chrome-title text-2xl">{dict.profileColourTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {dict.profileColourWhat}
        </p>
        {/* Step 7: the identity card is narrower than the old full-width
            form (p-5), so the row wraps instead of squeezing the
            clear-colour button into a tall sliver on a phone. */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            id="profile-accent"
            type="color"
            aria-label={dict.profileColourLabel}
            value={draft.accent ?? "var(--brand-gold)"}
            onChange={(e) => set("accent", e.target.value.toUpperCase())}
            className="h-12 w-16 shrink-0 cursor-pointer rounded-xl border bg-transparent p-1"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          />
          <input
            type="text"
            aria-label={dict.profileColourLabel}
            value={draft.accent ?? ""}
            placeholder="var(--brand-gold)"
            onChange={(e) => {
              const v = e.target.value.trim();
              if (v === "") {
                set("accent", null);
                return;
              }
              if (/^#[0-9A-Fa-f]{6}$/.test(v)) set("accent", v.toUpperCase());
            }}
            maxLength={7}
            dir="ltr"
            className="w-32 rounded-xl border px-3 py-3 text-base font-normal"
            style={darkFieldStyle}
          />
          {draft.accent && (
            <button
              type="button"
              onClick={() => set("accent", null)}
              className="btn-secondary rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              {dict.profileColourNone}
            </button>
          )}
        </div>
        {accentRatio !== null && (
          <p className="mt-2 text-sm chrome-ink-2">
            {dict.profileColourContrast.replace("{ratio}", String(accentRatio))}
            {accentRatio < ACCENT_MIN_CONTRAST_ON_BLACK && (
              <>
                {" — "}
                <span className="font-semibold">{dict.profileColourLow}</span>
              </>
            )}
          </p>
        )}
      </section>

      {/* Show on invitations — the last identity field, so the
          dark card closes here. It moves above Defaults (it was
          below it): the identity zone is one card, the defaults
          zone the other — the fields inside each zone keep their
          order. */}
      <section className="mt-10" aria-label={dict.profileShowTitle}>
        <h2 className="chrome-title text-2xl">{dict.profileShowTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.profileShowWhat}</p>
        <label className="mt-3 flex items-start gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={draft.showOnInvitations}
            onChange={(e) => set("showOnInvitations", e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand-gold)]"
          />
          {dict.profileShowLabel}
        </label>
      </section>
      </div>
    </>
  );
}
