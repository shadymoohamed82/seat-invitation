"use client";

/**
 * Deadline disposition (full-team round, Phase 2, feature #3) —
 * what the numbers deadline does to seat requests still waiting
 * when it passes.
 *
 * A separate component from SettingsForm (which another worker
 * owns): the settings page renders it directly under the dial.
 * One choice, two options, each naming its consequence in plain
 * words before the host picks it:
 * - "decline" (default): every waiting request is declined, its
 *   seat released — the kitchen gets final numbers.
 * - "approve-clean": a waiting pick that breaks no rule is
 *   approved, so the guest keeps their seat; a flagged pick is
 *   still declined, with the reason.
 *
 * The sweep re-checks "clean" at deadline time against the rules
 * as they stand then — a rule added after the request still blocks
 * it — and a guest who declined, or whose seat was taken meanwhile,
 * is never approved. The setting only matters in approval mode:
 * instant picks never wait, so the rule never fires for them.
 *
 * GUEST: a clean pick still waiting at the deadline now arrives as
 * an approved entry card instead of a decline that tells them to
 * "ask the host" when there is no time left to ask.
 * HOST: one explicit choice, with the consequence written on the
 * option — no surprise at the deadline.
 * SHADY (operator): the default stays auto-decline; a host opts in
 * knowingly, and the audit trail records the change like any other
 * settings change.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { hostFetch } from "@/lib/host-client";
import { toDarkTheme, type VenueTheme } from "@/lib/types";

export default function DeadlineDispositionForm({
  eventId,
  initialValue,
  baseTheme,
}: {
  eventId: string;
  initialValue: "decline" | "approve-clean";
  baseTheme: VenueTheme;
}) {
  const { dict } = useLang();
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const theme = dark ? toDarkTheme(baseTheme) : baseTheme;
  const [value, setValue] = useState<"decline" | "approve-clean">(initialValue);
  const [savedValue, setSavedValue] = useState<"decline" | "approve-clean">(initialValue);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  // Host-only, like SettingsForm itself: a visitor who opens the
  // settings URL without a host secret sees the HostGate, never
  // this control. The check is the same GET SettingsForm runs
  // (data.host) — and it re-reads the server value, so a change
  // made in another tab is what this form shows, not a stale prop.
  const [isHost, setIsHost] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    hostFetch(`/api/events/${eventId}`, eventId, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setIsHost(data.host === true);
        const server = data.event?.deadlineDisposition;
        if (server === "decline" || server === "approve-clean") {
          setValue(server);
          setSavedValue(server);
        }
      })
      .catch(() => {
        if (!cancelled) setIsHost(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);
  if (isHost !== true) return null;

  const changed = value !== savedValue;

  async function save() {
    if (!changed || saving) return;
    setSaving(true);
    setSaved(false);
    setError(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deadlineDisposition: value }),
      });
      if (!res.ok) throw new Error(`save failed: ${res.status}`);
      setSavedValue(value);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
      aria-label={dict.deadlineDispositionTitle}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.deadlineDispositionTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.deadlineDispositionWhat}</p>
      <div className="mt-3 space-y-2" role="radiogroup" aria-label={dict.deadlineDispositionTitle}>
        {(
          [
            ["decline", dict.deadlineDispositionDecline, dict.deadlineDispositionDeclineWhat],
            ["approve-clean", dict.deadlineDispositionApproveClean, dict.deadlineDispositionApproveCleanWhat],
          ] as const
        ).map(([key, label, what]) => (
          <label key={key} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="deadline-disposition"
              checked={value === key}
              onChange={() => {
                setValue(key);
                setSaved(false);
                setError(false);
              }}
              className="mt-1"
            />
            <span>
              <span className="block font-semibold">{label}</span>
              <span className="block text-sm opacity-70">{what}</span>
            </span>
          </label>
        ))}
      </div>
      <button
        type="button"
        onClick={save}
        disabled={!changed || saving}
        aria-busy={saving}
        className="mt-4 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
        style={{ background: theme.gold, color: "#2A1D13" }}
      >
        {saving ? dict.deadlineDispositionSaving : dict.deadlineDispositionSave}
      </button>
      {saved && !changed && (
        <p className="mt-2 text-sm" role="status">
          {dict.deadlineDispositionSaved}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm" role="alert">
          {dict.deadlineDispositionError}
        </p>
      )}
    </section>
  );
}
