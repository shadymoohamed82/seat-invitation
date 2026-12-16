"use client";

/**
 * Organizer profile editor (Phase 4, O4).
 *
 * The full CRUD form for the signed-in host's own profile, at
 * /home/profile. It edits the DRAFT in local state and saves with
 * one PUT /api/organizer/profile (CSRF via csrfHeaders, the
 * AccountPanel precedent) — the API replaces the whole profile, so
 * the save sends every field, including the ones the host did not
 * touch.
 *
 * Sections, in order — identity, logo, contact, brand colour,
 * event defaults (visibly separate: these are starting values for
 * new events, NOT branding), show-on-invitations, then the
 * preview-before-save. The preview renders the draft, never the
 * saved profile.
 *
 * Client validation covers the gates the host needs to see while
 * typing (name script + length, brand-colour contrast, meal rows);
 * the server re-validates everything and the save error is shown
 * with noticeForCode + translateKnownMessage (the F34 rule: an
 * unknown server message reads as the generic in-language error
 * in Arabic, never as leaked English).
 *
 * The O1 `contact` value is passed through unchanged on save: a
 * profile saved before the O4 contact split keeps its value, and
 * the editor invites the host to move it into WhatsApp or email
 * instead of guessing which one it was.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, SAVE_TIMEOUT_MS, startWaitTimeout } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";
import { translateKnownMessage } from "@/lib/i18n-client";
import type { Dict } from "@/lib/i18n-client";
import type { OrganizerProfile } from "@/lib/shared/organizer-profile";
import {
  draftFromProfile,
  mealsEditAssertsDefault,
  profileDraftIsDirty,
  profileMealsSave,
  type ProfileDraft,
} from "@/lib/shared/organizer-profile-draft";

import {
  ACCENT_MIN_CONTRAST_ON_BLACK,
  accentContrastOnBlack,
  accentPassesContrast,
  containsArabicScript,
  containsLatinLetters,
  organizerMonogram,
} from "@/lib/shared/organizer-identity";
import {
  processLogoFile,
  type LogoErrorCode,
} from "@/lib/shared/organizer-logo";
import InviteHeaderPreview, { type PreviewDraft } from "./InviteHeaderPreview";

export interface ProfileVenueOption {
  id: string;
  nameEn: string;
  nameAr: string;
}

/** The editor draft — the shared shape from profile-draft.ts. */
type Draft = ProfileDraft;

const MAX_MEALS = 8;

const LOGO_ERROR_KEY: Record<LogoErrorCode, keyof Dict> = {
  "wrong-type": "profileLogoWrongType",
  "too-big": "profileLogoTooBig",
  "too-small": "profileLogoTooSmall",
  "too-wide": "profileLogoTooWide",
  "too-large": "profileLogoTooLarge",
  unreadable: "profileLogoUnreadable",
};

const inputClass = "mt-1 block w-full rounded-xl border px-3 py-3 text-base font-normal";

/**
 * Step 7 (F P7): fields on the dark identity card keep a white
 * ground with the page's dark ink (the EventDetails F-A rule) —
 * a transparent field on #171310 would vanish. The defaults
 * card keeps the plain border style (its ground is cream).
 */
const darkFieldStyle = {
  borderColor: "#C9A22744",
  background: "#FFFFFF",
  color: "#3B2A1E",
} as const;

export default function ProfileEditor({
  initial,
  venues,
  onDirtyChange,
}: {
  initial: OrganizerProfile | null;
  venues: ProfileVenueOption[];
  /**
   * Step 4: reports the dirty state to the parent (the back-link
   * guard in SignedInProfile) whenever it changes. Optional — the
   * editor works standalone without it.
   */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { dict, lang } = useLang();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftFromProfile(initial));
  // Step 4: the last SAVED draft — the dirty comparison baseline.
  // It starts as the loaded profile and moves to the draft on every
  // successful save, so a save clears the guard without a reload.
  const [savedDraft, setSavedDraft] = useState<Draft>(() => draftFromProfile(initial));
  const isDirty = profileDraftIsDirty(draft, savedDraft);

  // Step 4: the unsaved-changes guard. There is no existing guard
  // pattern in the codebase (no beforeunload, no dirty check
  // anywhere) — so this is the first one, in two halves: the
  // browser's own leave prompt for a refresh / tab close / hard
  // navigation, and the parent's back-link confirm (via
  // onDirtyChange) for the in-app way out. Neither half can
  // silently discard edits: leaving always asks first.
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Chrome still needs returnValue set for the prompt to show.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<LogoErrorCode | null>(null);
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]): void =>
    setDraft((d) => ({
      ...d,
      [key]: value,
      // D2 gap fix, fix round (verifier defect 1): mealsDefault is
      // RECOMPUTED from the rows on EVERY meals edit — the flag is
      // derivable from current editor state, never sticky. The
      // first build only ever set it true: a type-then-erase
      // keystroke flipped it true and nothing un-asserted it, so
      // Save wrote '[]' over a NULL no-default profile. Now blank
      // rows => no default asserted (mealsEditAssertsDefault is
      // false for blank rows, true for a real meal or zero rows),
      // so type-then-erase returns the draft to no-default and a
      // no-op save writes NULL back. The "No default" control
      // (clearMealsDefault below) is still the explicit way back.
      ...(key === "meals"
        ? { mealsDefault: mealsEditAssertsDefault(value as Draft["meals"]) }
        : {}),
    }));

  // D2 gap fix (market readiness): the set → unset affordance —
  // the host can go back to "no default" after setting one. The
  // rows reset to the single blank row a no-default profile loads
  // with, so a save after this writes NULL, never [].
  const clearMealsDefault = (): void =>
    setDraft((d) => ({ ...d, meals: [{ en: "", ar: "" }], mealsDefault: false }));

  const monogram = organizerMonogram(
    {
      displayName: draft.displayName || null,
      displayNameAr: draft.displayNameAr || null,
      organizationName: draft.organizationName || null,
      organizationNameAr: draft.organizationNameAr || null,
    },
    lang,
  );

  /** The fallback note for a script pair, in the current language. */
  function fallbackNote(en: string, ar: string): string | null {
    if (en && !ar) return dict.profileFallbackAr;
    if (ar && !en) return dict.profileFallbackEn;
    return null;
  }

  async function onLogoFile(file: File | undefined): Promise<void> {
    if (!file || logoBusy) return;
    setLogoError(null);
    setLogoBusy(true);
    try {
      const res = await processLogoFile(file);
      if (!res.ok) {
        setLogoError(res.error);
        return;
      }
      set("logo", res.dataUrl);
    } finally {
      setLogoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  /** Client-side validation. Returns the notice reason, or null when the draft is fine. */
  function validateDraft(): string | null {
    const names: [string, "en" | "ar"][] = [
      [draft.displayName, "en"],
      [draft.displayNameAr, "ar"],
      [draft.organizationName, "en"],
      [draft.organizationNameAr, "ar"],
    ];
    for (const [value, script] of names) {
      if (value.length > 120) return dict.profileNameTooLong;
      if (script === "en" && containsArabicScript(value))
        return dict.profileNameWrongScriptEn;
      if (script === "ar" && containsLatinLetters(value))
        return dict.profileNameWrongScriptAr;
    }
    if (draft.accent && !accentPassesContrast(draft.accent))
      return dict.profileColourLow;
    for (const meal of draft.meals) {
      if (!meal.en && !meal.ar) continue;
      if (!meal.en) return "A meal option needs a name";
      if (meal.en.length > 40 || meal.ar.length > 40)
        return "A meal option is too long — at most 40 characters";
      if (containsArabicScript(meal.en))
        return "The English meal name must use English letters — Arabic text would show up in the English invitation.";
      if (containsLatinLetters(meal.ar))
        return "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.";
    }
    if (draft.contactWhatsapp.length > 120 || draft.contactEmail.length > 120)
      return dict.profileNameTooLong;
    return null;
  }

  async function save(): Promise<void> {
    if (busy) return;
    const problem = validateDraft();
    if (problem) {
      setNotice({
        title: dict.errValidationTitle,
        reason: translateKnownMessage(problem, dict),
        action: dict.errValidationNext,
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      // Step 2 (D2): the meals save mapping lives in
      // profileMealsSave — no default saves as NULL, an explicit
      // empty list as [].
      const mealSave = profileMealsSave(draft.meals, draft.mealsDefault);
      const body = {
        displayName: draft.displayName || null,
        displayNameAr: draft.displayNameAr || null,
        organizationName: draft.organizationName || null,
        organizationNameAr: draft.organizationNameAr || null,
        logo: draft.logo,
        colours: draft.accent ? { accent: draft.accent } : null,
        contact: draft.legacyContact,
        contactWhatsapp: draft.contactWhatsapp || null,
        contactEmail: draft.contactEmail || null,
        showOnInvitations: draft.showOnInvitations,
        defaultVenueId: draft.defaultVenueId || null,
        defaultMealOptions: mealSave.defaultMealOptions,
        defaultMealOptionsAr: mealSave.defaultMealOptionsAr,
        defaultDoorMode: draft.defaultDoorMode || null,
        defaultLanguage: draft.defaultLanguage || null,
      };
      const res = await fetch("/api/organizer/profile", {
        method: "PUT",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        signal: wait.signal,
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
      };
      if (!res.ok) {
        const base = noticeForCode(dict, data.code, res.status);
        setNotice({
          title: base.title,
          reason:
            typeof data.error === "string"
              ? translateKnownMessage(data.error, dict)
              : base.reason,
          action: base.action,
        });
        return;
      }
      setNotice({ title: dict.profileSaved });
      // Step 4: the save moves the dirty baseline — the guard
      // clears without waiting for the router refresh.
      setSavedDraft(draft);
      router.refresh();
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setBusy(false);
    }
  }

  const previewDraft: PreviewDraft = {
    displayName: draft.displayName || null,
    displayNameAr: draft.displayNameAr || null,
    organizationName: draft.organizationName || null,
    organizationNameAr: draft.organizationNameAr || null,
    logo: draft.logo,
    accent: draft.accent,
    showOnInvitations: draft.showOnInvitations,
  };

  const accentRatio = draft.accent ? accentContrastOnBlack(draft.accent) : null;
  const nameFallback = fallbackNote(draft.displayName, draft.displayNameAr);
  const orgFallback = fallbackNote(draft.organizationName, draft.organizationNameAr);

  return (
    <div>
      {notice && (
        <div className="mb-6">
          <ErrorNotice
            title={notice.title}
            reason={notice.reason}
            action={notice.action}
            onDismiss={() => setNotice(null)}
          />
        </div>
      )}

      {/* Step 4: unsaved changes — visible, with a way to save and a
          way to discard, so the host never loses edits silently and
          never has to guess whether the form is dirty. */}
      {isDirty && (
        <div
          className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3"
          role="status"
          style={{ borderColor: "#C9A22788" }}
        >
          {/* The text needs a readable minimum width: with plain
              flex-1 + min-w-0 it shrank to one word per line at
              390px (the buttons took the row and the text kept
              ~70px). 12rem forces the buttons onto a second line
              on narrow screens while the desktop row stays one
              line. */}
          <p className="min-w-0 flex-1 text-sm font-semibold" style={{ minWidth: "12rem" }}>
            {dict.profileUnsavedChanges}
          </p>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy || logoBusy}
            className="btn-gold rounded-full px-4 py-2 text-sm font-bold tracking-wide disabled:opacity-50"
          >
            {busy ? dict.profileSaving : dict.profileSave}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(savedDraft);
              setLogoError(null);
              setNotice(null);
            }}
            className="inline-block rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.profileDiscardChanges}
          </button>
        </div>
      )}

      {/* Step 7 (integration round, F P7): the preview is FIRST —
          sticky on desktop — so the host sees the effect of a logo
          or brand colour while typing, not after scrolling past
          the whole form. The preview renders the draft, never the
          saved profile, exactly as before — only its place moved. */}
      <section
        className="mb-8 lg:sticky lg:top-4 lg:z-10"
        aria-label={dict.profilePreviewTitle}
      >
        <InviteHeaderPreview draft={previewDraft} dict={dict} lang={lang} />
      </section>

      {/* Step 7 (F P7): "Your identity" — name, logo, contact,
          brand colour, show-on-invitations — on a dark card
          echoing the preview above. Same fields, same order, same
          validation; only the grouping moved. The white fields
          keep the page's ink on a white ground (the EventDetails
          F-A rule): a transparent field on the dark card would
          vanish. */}
      <div
        className="rounded-3xl border p-5"
        style={{ borderColor: "#C9A22766", background: "#171310", color: "#FAF6EF" }}
      >
      {/* Identity — who hosts. */}
      <section aria-label={dict.profileIdentityTitle}>
        <h2 className="font-serif text-2xl font-semibold">{dict.profileIdentityTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">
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
              autoComplete="off"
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
              <p className="mt-1 text-sm opacity-70">{nameFallback}</p>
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
              autoComplete="off"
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
              <p className="mt-1 text-sm opacity-70">{orgFallback}</p>
            )}
          </div>
        </div>
      </section>

      {/* Logo. */}
      <section className="mt-10" aria-label={dict.profileLogoTitle}>
        <h2 className="font-serif text-2xl font-semibold">{dict.profileLogoTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">{dict.profileLogoWhat}</p>
        <div className="mt-4 flex items-center gap-4">
          {draft.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={draft.logo}
              alt=""
              className="h-20 w-20 shrink-0 rounded-full border object-contain"
              style={{ borderColor: "#C9A22788" }}
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border font-serif text-3xl font-semibold"
              style={{ borderColor: "#C9A22788", color: "var(--chrome-accent-strong)" }}
            >
              {monogram ?? "·"}
            </span>
          )}
          <div className="flex flex-wrap gap-2">
            <label
              htmlFor="profile-logo-file"
              className="btn-gold inline-block cursor-pointer rounded-full px-4 py-2 text-sm font-bold tracking-wide"
            >
              {logoBusy ? dict.profileSaving : dict.profileLogoChoose}
            </label>
            <input
              ref={fileRef}
              id="profile-logo-file"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="sr-only"
              onChange={(e) => void onLogoFile(e.target.files?.[0])}
            />
            {draft.logo && (
              <button
                type="button"
                onClick={() => set("logo", null)}
                className="inline-block rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: "#C9A22788" }}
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
        <h2 className="font-serif text-2xl font-semibold">{dict.profileContactTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">
          {dict.profileContactWhat}
        </p>
        {draft.legacyContact &&
          !draft.contactWhatsapp &&
          !draft.contactEmail && (
            <p className="mt-2 text-sm opacity-70">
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
              type="text"
              value={draft.contactWhatsapp}
              onChange={(e) => set("contactWhatsapp", e.target.value)}
              maxLength={120}
              autoComplete="off"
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
              type="text"
              value={draft.contactEmail}
              onChange={(e) => set("contactEmail", e.target.value)}
              maxLength={120}
              autoComplete="off"
              dir="ltr"
              className={inputClass}
              style={darkFieldStyle}
            />
          </div>
        </div>
      </section>

      {/* Brand colour — one accent only (D5, revised). */}
      <section className="mt-10" aria-label={dict.profileColourTitle}>
        <h2 className="font-serif text-2xl font-semibold">{dict.profileColourTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">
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
            value={draft.accent ?? "#C9A227"}
            onChange={(e) => set("accent", e.target.value.toUpperCase())}
            className="h-12 w-16 shrink-0 cursor-pointer rounded-xl border bg-transparent p-1"
            style={{ borderColor: "#C9A22744" }}
          />
          <input
            type="text"
            aria-label={dict.profileColourLabel}
            value={draft.accent ?? ""}
            placeholder="#C9A227"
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
              className="inline-block rounded-full border px-4 py-2 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.profileColourNone}
            </button>
          )}
        </div>
        {accentRatio !== null && (
          <p className="mt-2 text-sm opacity-70">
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
        <h2 className="font-serif text-2xl font-semibold">{dict.profileShowTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">{dict.profileShowWhat}</p>
        <label className="mt-3 flex items-start gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={draft.showOnInvitations}
            onChange={(e) => set("showOnInvitations", e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#C9A227]"
          />
          {dict.profileShowLabel}
        </label>
      </section>
      </div>

      {/* Step 7 (F P7): "Your defaults" — hall, meals, door,
          language — on the current cream card. Same fields, same
          order, same validation; only the grouping moved. */}
      <div
        className="mt-8 rounded-3xl border bg-white/60 p-5"
        style={{ borderColor: "#C9A22744" }}
      >
      {/* Event defaults — visibly separate from branding. */}
      <section aria-label={dict.profileDefaultsTitle}>
        <h2 className="font-serif text-2xl font-semibold">{dict.profileDefaultsTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed opacity-70">
          {dict.profileDefaultsWhat}
        </p>
        <div className="mt-4 space-y-6">
          <div>
            <label htmlFor="profile-default-venue" className="text-sm font-bold">
              {dict.profileDefaultVenue}
            </label>
            <select
              id="profile-default-venue"
              value={draft.defaultVenueId}
              onChange={(e) => set("defaultVenueId", e.target.value)}
              className={inputClass}
              style={{ borderColor: "#C9A22744" }}
            >
              <option value="">{dict.profileDefaultVenueNone}</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {lang === "ar" ? v.nameAr : v.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="text-sm font-bold">{dict.profileDefaultMeals}</span>
            <div className="mt-2 space-y-3">
              {draft.meals.map((meal, i) => (
                <div key={i} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`profile-meal-en-${i}`} className="sr-only">
                      {dict.profileDefaultMealEn}
                    </label>
                    <input
                      id={`profile-meal-en-${i}`}
                      type="text"
                      value={meal.en}
                      placeholder={dict.profileDefaultMealEn}
                      onChange={(e) =>
                        set(
                          "meals",
                          draft.meals.map((m, j) =>
                            j === i ? { ...m, en: e.target.value } : m,
                          ),
                        )
                      }
                      maxLength={40}
                      autoComplete="off"
                      className="block w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ borderColor: "#C9A22744" }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`profile-meal-ar-${i}`} className="sr-only">
                      {dict.profileDefaultMealAr}
                    </label>
                    <input
                      id={`profile-meal-ar-${i}`}
                      type="text"
                      value={meal.ar}
                      placeholder={dict.profileDefaultMealAr}
                      onChange={(e) =>
                        set(
                          "meals",
                          draft.meals.map((m, j) =>
                            j === i ? { ...m, ar: e.target.value } : m,
                          ),
                        )
                      }
                      maxLength={40}
                      autoComplete="off"
                      dir="rtl"
                      lang="ar"
                      className="block w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ borderColor: "#C9A22744" }}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`${dict.remove} ${i + 1}`}
                    // Step 2 (D2): the last row CAN be removed —
                    // zero rows is how the host says "no meals, on
                    // purpose" (an explicit empty default). The old
                    // `length <= 1` guard made that state
                    // unreachable from the editor.
                    onClick={() =>
                      set(
                        "meals",
                        draft.meals.filter((_, j) => j !== i),
                      )
                    }
                    className="shrink-0 rounded-full border px-3 py-2 text-sm font-semibold disabled:opacity-40"
                    style={{ borderColor: "#C9A22788" }}
                  >
                    {dict.remove}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              disabled={draft.meals.length >= MAX_MEALS}
              onClick={() => set("meals", [...draft.meals, { en: "", ar: "" }])}
              className="mt-3 inline-block rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-40"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.profileDefaultMealsAdd}
            </button>
            {draft.meals.length >= MAX_MEALS && (
              <p className="mt-1 text-sm opacity-70">{dict.profileDefaultMealsMax}</p>
            )}
            {/* D2 gap fix (market readiness): the "no default"
                control — the set → unset affordance the venue
                (None option) and door/language (None radios)
                already have. When a default exists, the button
                clears it back to no-default; when none exists, the
                line says so, so the host can tell the two empty
                states apart. */}
            {draft.mealsDefault ? (
              <button
                type="button"
                onClick={clearMealsDefault}
                className="mt-3 ms-2 inline-block rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: "#C9A22788" }}
              >
                {dict.profileDefaultMealsClear}
              </button>
            ) : (
              <p className="mt-2 text-sm opacity-70">{dict.profileDefaultMealsNoneHint}</p>
            )}
          </div>

          <fieldset>
            <legend className="text-sm font-bold">{dict.profileDefaultDoor}</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {(
                [
                  ["", dict.profileDefaultDoorNone],
                  ["qr", dict.profileDoorQr],
                  ["name-list", dict.profileDoorNameList],
                ] as const
              ).map(([value, label]) => (
                <label key={value || "none"} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="profile-default-door"
                    value={value}
                    checked={draft.defaultDoorMode === value}
                    onChange={() => set("defaultDoorMode", value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-bold">{dict.profileDefaultLanguage}</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {(
                [
                  ["", dict.profileDefaultLanguageNone],
                  ["en", dict.profileLangEn],
                  ["ar", dict.profileLangAr],
                ] as const
              ).map(([value, label]) => (
                <label key={value || "none"} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="profile-default-language"
                    value={value}
                    checked={draft.defaultLanguage === value}
                    onChange={() => set("defaultLanguage", value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>
      </div>

      <div className="mt-8">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || logoBusy}
          className="btn-gold rounded-full px-6 py-3 text-sm font-bold tracking-wide disabled:opacity-50"
        >
          {busy ? dict.profileSaving : dict.profileSave}
        </button>
      </div>
    </div>
  );
}
