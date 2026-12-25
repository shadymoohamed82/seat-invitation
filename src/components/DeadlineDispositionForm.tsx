"use client";

/**
 * Deadline disposition (full-team round, Phase 2, feature #3) —
 * what the numbers deadline does to seat requests still waiting
 * when it passes.
 *
 * Rendered by SettingsForm in the Guests room, from the value
 * SettingsForm already loaded — no self-fetch: SettingsForm is
 * the host gate and owns the load-failure notice + retry, so a
 * failed load can never make this section silently disappear.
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
import { useState } from "react";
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
      const data = await res.json().catch(() => null) as { event?: unknown } | null;
      const isRecord = (v: unknown): v is Record<string, unknown> =>
        !!v && typeof v === "object" && !Array.isArray(v);
      if (!res.ok || !isRecord(data?.event)) {
        throw new Error(`save failed: ${res.status}`);
      }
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
      className="chrome-border mt-10 border-t pt-6"
      aria-label={dict.deadlineDispositionTitle}
    >
      <h2 className="chrome-title text-xl">{dict.deadlineDispositionTitle}</h2>
      <p className="chrome-ink-2 mt-1 text-sm">{dict.deadlineDispositionWhat}</p>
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
