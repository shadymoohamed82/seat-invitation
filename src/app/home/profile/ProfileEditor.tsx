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
 *
 * Check8 slice A: the identity/defaults sections and the shared
 * validation/save-body helpers live in sibling modules
 * (ProfileIdentitySections, ProfileDefaultsSection,
 * profile-editor-shared) — extracted verbatim, behaviour
 * identical; this file keeps draft state, the dirty guard, the
 * logo upload and the save.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, SAVE_TIMEOUT_MS, startWaitTimeout } from "@/components/ui";
import { noticeForCode } from "@/lib/error-ui";
import { csrfHeaders } from "@/lib/host-client";
import { translateKnownMessage } from "@/lib/i18n-client";
import type { OrganizerProfile } from "@/lib/shared/organizer-profile";
import {
  draftFromProfile,
  mealsEditAssertsDefault,
  profileDraftIsDirty,
  type ProfileDraft,
} from "@/lib/shared/organizer-profile-draft";

import {
  accentContrastOnBlack,
  organizerMonogram,
} from "@/lib/shared/organizer-identity";
import {
  processLogoFile,
  type LogoErrorCode,
} from "@/lib/shared/organizer-logo";
import InviteHeaderPreview, { type PreviewDraft } from "./InviteHeaderPreview";
import ProfileIdentitySections from "./ProfileIdentitySections";
import ProfileDefaultsSection from "./ProfileDefaultsSection";
import {
  buildProfileSaveBody,
  validateProfileDraft,
  type ProfileVenueOption,
} from "./profile-editor-shared";

export type { ProfileVenueOption } from "./profile-editor-shared";

/** The editor draft — the shared shape from profile-draft.ts. */
type Draft = ProfileDraft;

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
  // R1 save honesty: `busy` state alone cannot stop a same-tick
  // double dispatch (both clicks read the stale closure), and a
  // discard during flight must win over the in-flight answer.
  // The ref blocks the duplicate PUT; the seq makes only the
  // latest intent apply its result.
  const saveInFlightRef = useRef(false);
  const saveSeqRef = useRef(0);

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

  async function save(): Promise<void> {
    if (saveInFlightRef.current) return;
    const problem = validateProfileDraft(draft, dict);
    if (problem) {
      setNotice({
        title: dict.errValidationTitle,
        reason: translateKnownMessage(problem, dict),
        action: dict.errValidationNext,
      });
      return;
    }
    const seq = ++saveSeqRef.current;
    saveInFlightRef.current = true;
    setBusy(true);
    setNotice(null);
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const body = buildProfileSaveBody(draft);
      const res = await fetch("/api/organizer/profile", {
        method: "PUT",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        signal: wait.signal,
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
        profile?: unknown;
      };
      if (seq !== saveSeqRef.current) return;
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
      // R1 save honesty: res.ok alone proves nothing — the PUT's
      // real success shape is {profile:{accountId,…}}. A malformed
      // 200 ({}, {profile:null}, unparseable) must not show
      // "Profile saved." or move the dirty baseline: the draft
      // stays dirty and in place, the failure is named, and the
      // same Save button retries.
      const profile = data.profile as { accountId?: unknown } | null;
      if (
        !profile ||
        typeof profile !== "object" ||
        typeof profile.accountId !== "string" ||
        profile.accountId.length === 0
      ) {
        setNotice({
          title: dict.errorTitle,
          reason: dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      setNotice({ title: dict.profileSaved });
      // Step 4: the save moves the dirty baseline — the guard
      // clears without waiting for the router refresh. Edits made
      // while the PUT was in flight stay dirty against this
      // snapshot, never silently marked saved.
      setSavedDraft(draft);
      router.refresh();
    } catch {
      if (seq !== saveSeqRef.current) return;
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      if (seq === saveSeqRef.current) {
        saveInFlightRef.current = false;
        setBusy(false);
      }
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
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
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
            className="btn-gold rounded-full px-4 py-2 text-sm font-bold tracking-wide"
          >
            {busy ? dict.profileSaving : dict.profileSave}
          </button>
          <button
            type="button"
            onClick={() => {
              // Discard is the latest intent: an in-flight save's
              // answer must not resurrect the discarded draft as
              // the saved baseline when it lands.
              saveSeqRef.current += 1;
              saveInFlightRef.current = false;
              setBusy(false);
              setDraft(savedDraft);
              setLogoError(null);
              setNotice(null);
            }}
            className="pill-action rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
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

      <ProfileIdentitySections
        dict={dict}
        draft={draft}
        set={set}
        monogram={monogram}
        nameFallback={nameFallback}
        orgFallback={orgFallback}
        accentRatio={accentRatio}
        logoBusy={logoBusy}
        logoError={logoError}
        fileRef={fileRef}
        onLogoFile={onLogoFile}
      />

      <ProfileDefaultsSection
        dict={dict}
        lang={lang}
        draft={draft}
        set={set}
        venues={venues}
        clearMealsDefault={clearMealsDefault}
      />

      <div className="mt-8">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || logoBusy}
          className="btn-gold rounded-full px-6 py-3 text-sm font-bold tracking-wide"
        >
          {busy ? dict.profileSaving : dict.profileSave}
        </button>
      </div>
    </div>
  );
}
