"use client";

/**
 * Per-event organizer-identity overrides (Phase 4, O5) — the
 * Settings section.
 *
 * A sibling section to SettingsForm (the DeadlineDispositionForm
 * precedent: the settings page renders it directly, SettingsForm
 * itself is untouched). Host-only like SettingsForm: a visitor
 * who opens the settings URL without a host credential sees the
 * HostGate, never this control — the check is the same GET the
 * identity route runs (authorizeEvent "settings"), and a non-host
 * renders nothing at all.
 *
 * Three override controls, one per identity element, each reading
 * "Use organizer default / Custom for this event" with the
 * EFFECTIVE value displayed next to it in BOTH languages (the
 * proposal §2b rule: never show only the default and make the
 * host guess). The effective values and the "what the guest sees"
 * preview below reflect the DRAFT being edited — what guests will
 * see after save — and the server's saved effective values after
 * it. The scope note says plainly that an override affects ONE
 * event only and a later profile change will not retro-change it
 * (decision D7).
 *
 * States:
 * - demo: an inert note — the demo never shows an organizer
 *   identity, and there is nothing to override.
 * - unclaimed: no controls (identity is host-only; register +
 *   claim is the precondition, D4) — but never a dead end: the
 *   note points at the dashboard, where the host claims the event
 *   from their host link.
 * - claimed, no profile yet: the controls still work — a custom
 *   name for this event needs no profile, and "organizer default"
 *   honestly reads as "no host line".
 *
 * The mark override is a SELECTION (coordinator decision): Use
 * organizer default (logo or monogram) / Monogram only / None
 * (hidden). There is no per-event image upload. Its effective
 * value is shown as text in both languages ("Your logo" /
 * "Monogram M" / "Hidden"); the preview card itself shows the
 * guest header (seal + event name + host line, text only), never
 * a logo the guest will not see (see IdentityPreview).
 */
import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { getCachedDict, loadDict, type Dict } from "@/lib/i18n-client";
import {
  containsArabicScript,
  containsLatinLetters,
  organizerMonogram,
  resolveDisplayName,
} from "@/lib/shared/organizer-identity";
import {
  resolveEffectiveIdentity,
  type EffectiveOrganizerIdentity,
  type EventIdentityOverride,
} from "@/lib/shared/organizer-identity-resolution";
import type { PublicOrganizerProfile } from "@/lib/shared/organizer-profile";
import IdentityPreview from "./IdentityPreview";

interface IdentityState {
  isDemo: boolean;
  claimed: boolean;
  profile: PublicOrganizerProfile | null;
  overrides: EventIdentityOverride | null;
  effective: EffectiveOrganizerIdentity | null;
}

type MarkChoice = "default" | "monogram" | "none";

export default function IdentityOverridesSection({
  eventId,
  eventName,
  hasLookOverride = false,
}: {
  eventId: string;
  eventName: string;
  /** R2-3 H4: a chosen invitation look wins over the accent. */
  hasLookOverride?: boolean;
}) {
  const { dict, lang } = useLang();

  const [isHost, setIsHost] = useState<boolean | null>(null);
  const [state, setState] = useState<IdentityState | null>(null);
  const [loadError, setLoadError] = useState(false);

  // The other language's dictionary, for the effective values in
  // BOTH languages (the O4 preview flip pattern: the page toggle
  // preloads it after first paint; loadDict waits for the chunk
  // otherwise). Until it arrives, the effective lines render in
  // the page language only.
  const otherLang = lang === "en" ? "ar" : "en";
  const [otherDict, setOtherDict] = useState<Dict | null>(
    () => getCachedDict(otherLang) ?? null,
  );
  useEffect(() => {
    const cached = getCachedDict(otherLang);
    if (cached) {
      setOtherDict(cached);
      return;
    }
    let cancelled = false;
    void loadDict(otherLang).then(() => {
      if (!cancelled) setOtherDict(getCachedDict(otherLang) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [otherLang]);

  // Draft (editable) override state. Saved state is what the
  // server last returned; the save is one PUT of the full draft.
  const [showMode, setShowMode] = useState<"default" | "custom">("default");
  const [showValue, setShowValue] = useState(true);
  const [nameMode, setNameMode] = useState<"default" | "custom">("default");
  const [nameEn, setNameEn] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [markMode, setMarkMode] = useState<MarkChoice>("default");
  const [savedKey, setSavedKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The draft as an override row (null fields = organizer default).
  // normalizeOverride below is the same shape the server row maps
  // to, so the "changed?" comparison is apples-to-apples — in
  // particular a PUT that clears the row (server: null) compares
  // equal to the all-default draft instead of staying "changed".
  function normalizeOverride(
    overrides: EventIdentityOverride | null,
  ): EventIdentityOverride {
    return {
      showOnInvitations: overrides?.showOnInvitations ?? null,
      displayName: overrides?.displayName ?? null,
      displayNameAr: overrides?.displayNameAr ?? null,
      markMode: overrides?.markMode ?? null,
    };
  }

  const applyToDraft = useCallback((overrides: EventIdentityOverride | null) => {
    const norm = normalizeOverride(overrides);
    setShowMode(norm.showOnInvitations !== null ? "custom" : "default");
    setShowValue(norm.showOnInvitations ?? true);
    const hasName = norm.displayName !== null || norm.displayNameAr !== null;
    setNameMode(hasName ? "custom" : "default");
    setNameEn(norm.displayName ?? "");
    setNameAr(norm.displayNameAr ?? "");
    setMarkMode(norm.markMode ?? "default");
    setSavedKey(JSON.stringify(norm));
    setSaved(false);
    setError(null);
  }, []);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}/identity`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) {
        // 403 = not a host for this event: render nothing (the
        // DeadlineDispositionForm precedent). Any other failure is
        // a load error with a retry.
        if (res.status === 403) {
          setIsHost(false);
          return;
        }
        throw new Error(`load failed: ${res.status}`);
      }
      const data = (await res.json().catch(() => null)) as IdentityState | null;
      if (!data || typeof data.isDemo !== "boolean" ||
          typeof data.claimed !== "boolean" || !("overrides" in data) ||
          !("effective" in data) || !("profile" in data)) {
        throw new Error("load shape");
      }
      setIsHost(true);
      setState(data);
      applyToDraft(data.overrides);
    } catch {
      setLoadError(true);
    }
  }, [eventId, applyToDraft]);

  useEffect(() => {
    void load();
  }, [load]);

  // Not a host for this event: render nothing (the
  // DeadlineDispositionForm precedent). Still loading, or the load
  // failed (loadError renders its retry inside the section below):
  // render nothing only while the host state is genuinely unknown.
  if (isHost === false) return null;
  if (isHost === null && !loadError) return null;

  // The draft as an override row (null fields = organizer default).
  const draftOverride: EventIdentityOverride = {
    showOnInvitations: showMode === "custom" ? showValue : null,
    displayName: nameMode === "custom" && nameEn.trim() !== "" ? nameEn.trim() : null,
    displayNameAr: nameMode === "custom" && nameAr.trim() !== "" ? nameAr.trim() : null,
    markMode: markMode === "default" ? null : markMode,
  };
  // The effective identity of the DRAFT — what guests will see
  // after save. Computed client-side with the same pure resolver
  // the server uses, so the preview can never drift from it.
  const draftEffective =
    state && !state.isDemo && state.claimed
      ? resolveEffectiveIdentity(state.profile, draftOverride)
      : null;
  const changed = JSON.stringify(draftOverride) !== savedKey;

  // Client-side name validation (the profile editor's rule, same
  // dict strings): the server re-checks on save, this only keeps
  // the host from waiting on a round trip to learn the script is
  // wrong.
  function draftNameError(): string | null {
    if (nameMode !== "custom") return null;
    if (nameEn.length > 120 || nameAr.length > 120) return dict.profileNameTooLong;
    if (containsArabicScript(nameEn)) return dict.profileNameWrongScriptEn;
    if (containsLatinLetters(nameAr)) return dict.profileNameWrongScriptAr;
    return null;
  }

  async function save() {
    const nameError = draftNameError();
    if (nameError) {
      setError(nameError);
      return;
    }
    if (!changed || saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/identity`, eventId, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draftOverride),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`save failed: ${res.status}`);
      const data = (await res.json().catch(() => null)) as {
        overrides: EventIdentityOverride | null;
        effective: EffectiveOrganizerIdentity | null;
      } | null;
      if (!data || !("overrides" in data) || !("effective" in data) ||
          (data.overrides !== null && typeof data.overrides !== "object")) {
        // Draft stays exactly as typed; no "saved" claim.
        throw new Error("save shape");
      }
      applyToDraft(data.overrides);
      setState((prev) =>
        prev ? { ...prev, overrides: data.overrides, effective: data.effective } : prev,
      );
      setSaved(true);
    } catch {
      setError(dict.identitySaveError);
    } finally {
      setSaving(false);
    }
  }

  // The effective host line as it reads in each language — the
  // "effective value in both languages" the proposal requires.
  // Composed from the dictionary's "Hosted by" (already translated
  // in both languages) + the resolved name per language; the name
  // itself is host-typed data, shown as typed.
  function effectiveLines(
    effective: EffectiveOrganizerIdentity | null,
  ): { en: string | null; ar: string | null } {
    if (!effective) return { en: null, ar: null };
    const enName = resolveDisplayName(effective, "en").value;
    const arName = resolveDisplayName(effective, "ar").value;
    const enDict = lang === "en" ? dict : otherDict;
    const arDict = lang === "ar" ? dict : otherDict;
    return {
      en: enName && enDict ? `${enDict.profileHostedBy} ${enName}` : null,
      ar: arName && arDict ? `${arDict.profileHostedBy} ${arName}` : null,
    };
  }
  const lines = effectiveLines(draftEffective);
  const markLetterEn = draftEffective ? organizerMonogram(draftEffective, "en") : null;
  const markLetterAr = draftEffective ? organizerMonogram(draftEffective, "ar") : null;

  function markEffectiveText(d: Dict | null, langOf: "en" | "ar"): string {
    // The other language's dictionary may not have loaded yet —
    // render nothing for that line until it has, rather than
    // showing the page language under the wrong lang tag.
    if (!d) return "";
    if (!draftEffective) return d.identityMarkEffectiveNone;
    if (draftEffective.mark === "logo") return d.identityMarkEffectiveLogo;
    if (draftEffective.mark === "monogram") {
      const letter = langOf === "en" ? markLetterEn : markLetterAr;
      return d.identityMarkEffectiveMonogram.replace("{letter}", letter ?? "");
    }
    return d.identityMarkEffectiveNone;
  }

  return (
    <section
      className="chrome-border mt-10 border-t pt-6"
      aria-label={dict.identityTitle}
    >
      <h2 className="chrome-title text-xl">{dict.identityTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.identityWhat}</p>

      {loadError ? (
        <div className="mt-3">
          <p className="text-sm" role="alert">
            {dict.identityLoadError}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict.tryAgain}
          </button>
        </div>
      ) : state === null ? (
        <p className="mt-3 text-sm chrome-ink-2">{dict.identityLoading}</p>
      ) : state.isDemo ? (
        <>
          <p className="mt-3 text-sm font-semibold">{dict.identityDemoTitle}</p>
          <p className="mt-1 text-sm chrome-ink-2">{dict.identityDemoWhat}</p>
        </>
      ) : !state.claimed ? (
        <>
          <p className="mt-3 text-sm font-semibold">{dict.identityUnclaimedTitle}</p>
          <p className="mt-1 text-sm chrome-ink-2">{dict.identityUnclaimedWhat}</p>
          <a
            href={`/events/${eventId}`}
            className="pill-action mt-3 inline-block rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict.identityUnclaimedOpen}
          </a>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm font-semibold chrome-ink-2">{dict.identityScope}</p>
          {state.profile === null && (
            <p className="mt-2 text-sm chrome-ink-2">{dict.identityNoProfile}</p>
          )}

          {/* 1 — Host line on/off. */}
          <fieldset className="mt-4">
            <legend className="font-semibold">{dict.identityShowTitle}</legend>
            <div className="mt-2 space-y-2" role="radiogroup" aria-label={dict.identityShowTitle}>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="identity-show-mode"
                  checked={showMode === "default"}
                  onChange={() => {
                    setShowMode("default");
                    setSaved(false);
                    setError(null);
                  }}
                  className="mt-1"
                />
                <span>{dict.identityUseDefault}</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="identity-show-mode"
                  checked={showMode === "custom"}
                  onChange={() => {
                    setShowMode("custom");
                    setSaved(false);
                    setError(null);
                  }}
                  className="mt-1"
                />
                <span>{dict.identityCustom}</span>
              </label>
            </div>
            {showMode === "custom" && (
              <div className="mt-2 space-y-2" role="radiogroup" aria-label={dict.identityShowTitle}>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="identity-show-value"
                    checked={showValue === true}
                    onChange={() => {
                      setShowValue(true);
                      setSaved(false);
                      setError(null);
                    }}
                    className="mt-1"
                  />
                  <span>{dict.identityShowOn}</span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="identity-show-value"
                    checked={showValue === false}
                    onChange={() => {
                      setShowValue(false);
                      setSaved(false);
                      setError(null);
                    }}
                    className="mt-1"
                  />
                  <span>{dict.identityShowOff}</span>
                </label>
              </div>
            )}
            <p className="mt-2 text-sm">
              <span className="font-semibold">{dict.identityEffective}: </span>
              {draftEffective ? (
                <>
                  <span className="block" lang="en" dir="ltr">
                    {lines.en ?? ""}
                  </span>
                  <span className="block" lang="ar" dir="rtl">
                    {lines.ar ?? ""}
                  </span>
                </>
              ) : (
                <span>{dict.identityEffectiveHidden}</span>
              )}
            </p>
          </fieldset>

          {/* 2 — Host name for this event. */}
          <fieldset className="mt-5">
            <legend className="font-semibold">{dict.identityNameTitle}</legend>
            <div className="mt-2 space-y-2" role="radiogroup" aria-label={dict.identityNameTitle}>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="identity-name-mode"
                  checked={nameMode === "default"}
                  onChange={() => {
                    setNameMode("default");
                    setSaved(false);
                    setError(null);
                  }}
                  className="mt-1"
                />
                <span>{dict.identityUseDefault}</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="identity-name-mode"
                  checked={nameMode === "custom"}
                  onChange={() => {
                    setNameMode("custom");
                    setSaved(false);
                    setError(null);
                  }}
                  className="mt-1"
                />
                <span>{dict.identityCustom}</span>
              </label>
            </div>
            {nameMode === "custom" && (
              <div className="mt-2 space-y-2">
                <label className="block text-sm">
                  <span className="font-semibold">{dict.identityNameEn}</span>
                  <input
                    type="text"
                    value={nameEn}
                    maxLength={120}
                    onChange={(e) => {
                      setNameEn(e.target.value);
                      setSaved(false);
                      setError(null);
                    }}
                    className="mt-1 w-full rounded-xl border px-3 py-2"
                    style={{ borderColor: "var(--chrome-line-strong)", background: "var(--chrome-surface)", color: "var(--chrome-ink)" }}
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold">{dict.identityNameAr}</span>
                  <input
                    type="text"
                    value={nameAr}
                    maxLength={120}
                    onChange={(e) => {
                      setNameAr(e.target.value);
                      setSaved(false);
                      setError(null);
                    }}
                    className="mt-1 w-full rounded-xl border px-3 py-2"
                    style={{ borderColor: "var(--chrome-line-strong)", background: "var(--chrome-surface)", color: "var(--chrome-ink)" }}
                    dir="rtl"
                    lang="ar"
                  />
                </label>
                <p className="text-sm chrome-ink-2">{dict.identityNameHint}</p>
              </div>
            )}
            <p className="mt-2 text-sm">
              <span className="font-semibold">{dict.identityEffective}: </span>
              {draftEffective ? (
                <>
                  <span className="block" lang="en" dir="ltr">
                    {lines.en ?? ""}
                  </span>
                  <span className="block" lang="ar" dir="rtl">
                    {lines.ar ?? ""}
                  </span>
                </>
              ) : (
                <span>{dict.identityEffectiveHidden}</span>
              )}
            </p>
          </fieldset>

          {/* 3 — Mark for this event (a selection, never an upload). */}
          <fieldset className="mt-5">
            <legend className="font-semibold">{dict.identityMarkTitle}</legend>
            <div className="mt-2 space-y-2" role="radiogroup" aria-label={dict.identityMarkTitle}>
              {(
                [
                  ["default", dict.identityUseDefault],
                  ["monogram", dict.identityMarkMonogram],
                  ["none", dict.identityMarkNone],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="identity-mark-mode"
                    checked={markMode === value}
                    onChange={() => {
                      setMarkMode(value);
                      setSaved(false);
                      setError(null);
                    }}
                    className="mt-1"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm">
              <span className="font-semibold">{dict.identityEffective}: </span>
              <span className="block" lang="en" dir="ltr">
                {markEffectiveText(lang === "en" ? dict : otherDict, "en")}
              </span>
              <span className="block" lang="ar" dir="rtl">
                {markEffectiveText(lang === "ar" ? dict : otherDict, "ar")}
              </span>
            </p>
          </fieldset>

          {/* R2-3 H4: say why colours differ when an organizer
              accent applies (or why it does not, under a look). */}
          {draftEffective?.accent && (
            <p className="chrome-card mt-6 flex items-start gap-2 p-3 text-sm" role="note">
              <span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{background:draftEffective.accent}} />
              <span>{hasLookOverride ? dict.accentOverriddenByLookNote : dict.accentAppliesNote}</span>
            </p>
          )}
          {/* "What the guest sees" — the effective values, live. */}
          <div className="mt-6">
            <IdentityPreview
              eventName={eventName}
              effective={draftEffective}
              dict={dict}
              lang={lang}
            />
          </div>

          <button
            type="button"
            onClick={() => void save()}
            disabled={!changed || saving}
            aria-busy={saving}
            className="chrome-accent-solid mt-4 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
          >
            {saving ? dict.identitySaving : dict.identitySave}
          </button>
          {saved && !changed && (
            <p className="mt-2 text-sm" role="status">
              ✓ {dict.identitySaved}
            </p>
          )}
          {error && (
            <p className="mt-2 text-sm" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
