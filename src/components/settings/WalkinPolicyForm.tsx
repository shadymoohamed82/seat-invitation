"use client";

/**
 * Walk-in policy (Wave 4 Slice 4) — the host chooses what the door
 * does with someone not on the list, before the night:
 * - "host-decides" (default, safe): door records, host admits from
 *   the exception inbox; counted nowhere until admitted.
 * - "door-admits": wedding rush — door admits + counts at once; a
 *   full seated hall still waits for the host.
 * - "closed": strict night — polite refusal, nothing recorded.
 * Self-contained like DeadlineDispositionForm: own read + PATCH.
 */
import { useEffect, useState } from "react";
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
  const [isHost, setIsHost] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    hostFetch(`/api/events/${eventId}`, eventId, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setIsHost(data.host === true);
        const server = data.event?.walkinPolicy;
        if (server === "host-decides" || server === "door-admits" || server === "closed") {
          setValue(server);
          setSavedValue(server);
        }
      })
      .catch(() => { if (!cancelled) setIsHost(false); });
    return () => { cancelled = true; };
  }, [eventId]);
  if (isHost !== true) return null;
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
      if (!res.ok) throw new Error(`save failed: ${res.status}`);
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
        {dict.deadlineDispositionSave}
      </button>
      {saved && <span className="ms-3 text-sm chrome-ink-2">{dict.rushSaved}</span>}
      {error && <span className="ms-3 text-sm">{dict.errorTitle}</span>}
    </section>
  );
}
