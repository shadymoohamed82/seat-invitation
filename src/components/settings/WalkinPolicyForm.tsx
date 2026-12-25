"use client";

/**
 * Walk-in policy (Wave 4 Slice 4) — the host chooses what the door
 * does with someone not on the list, before the night:
 * - "host-decides" (default, safe): door records, host admits from
 *   the exception inbox; counted nowhere until admitted.
 * - "door-admits": wedding rush — door admits + counts at once; a
 *   full seated hall still waits for the host.
 * - "closed": strict night — polite refusal, nothing recorded.
 * Rendered by SettingsForm in the Night room, from the value
 * SettingsForm already loaded — no self-fetch (SettingsForm is
 * the host gate and owns load-failure + retry, so this section
 * can never silently disappear); PATCH on save only.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import type { WalkinPolicy } from "@/lib/shared/door-rush";

export default function WalkinPolicyForm({
  eventId, initialValue,
}: {
  eventId: string;
  initialValue: WalkinPolicy;
}) {
  const { dict } = useLang();
  const [value, setValue] = useState<WalkinPolicy>(initialValue);
  const [savedValue, setSavedValue] = useState<WalkinPolicy>(initialValue);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  const changed = value !== savedValue;

  async function save() {
    if (!changed || saving) return;
    setSaving(true); setSaved(false); setError(false);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walkinPolicy: value }),
      });
      const data = await res.json().catch(() => null) as { event?: unknown } | null;
      const isRecord = (v: unknown): v is Record<string, unknown> =>
        !!v && typeof v === "object" && !Array.isArray(v);
      if (!res.ok || !isRecord(data?.event)) {
        throw new Error(`save failed: ${res.status}`);
      }
      setSavedValue(value); setSaved(true);
    } catch { setError(true); } finally { setSaving(false); }
  }

  const options = [
    ["host-decides", dict.rushPolicyHost, dict.rushPolicyHostWhy],
    ["door-admits", dict.rushPolicyDoor, dict.rushPolicyDoorWhy],
    ["closed", dict.rushPolicyClosed, dict.rushPolicyClosedWhy],
  ] as const;
  return (
    <section className="chrome-card mt-4 p-5"
      aria-label={dict.rushPolicy}>
      <span className="eyebrow chrome-ink-2">{dict.rushPolicy}</span>
      <div className="mt-3 space-y-2" role="radiogroup" aria-label={dict.rushPolicy}>
        {options.map(([key, label, what]) => (
          <label key={key} className="flex min-h-11 items-start gap-2 text-sm">
            <input type="radio" name="walkin-policy" checked={value === key}
              onChange={() => { setValue(key); setSaved(false); setError(false); }}
              className="mt-1" />
            <span>
              <span className="block font-semibold">{label}</span>
              <span className="block chrome-ink-2">{what}</span>
            </span>
          </label>
        ))}
      </div>
      <button type="button" onClick={save} disabled={!changed || saving} aria-busy={saving}
        className="chrome-accent-solid mt-4 min-h-11 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50">
        {dict.save}
      </button>
      {saved && <span className="ms-3 text-sm chrome-ink-2">{dict.rushSaved}</span>}
      {error && <span className="ms-3 text-sm">{dict.errorTitle}</span>}
    </section>
  );
}
