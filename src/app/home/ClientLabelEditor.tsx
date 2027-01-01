"use client";

/**
 * Private client label on a portfolio card (Wave 3 Slice 4):
 * chip + inline edit. The label is the organizer's own tag —
 * the copy says plainly that only they see it. Saving goes
 * through PUT /api/events/[id]/client-label (account session +
 * CSRF via host-client); nothing is sent anywhere else. No
 * client load (initialLabel is a server prop); a failed save
 * is named in place, draft + known label retained, Save/Clear
 * stay live as the retry — never silent.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dict } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";

export default function ClientLabelEditor({
  eventId,
  initialLabel,
  dict,
}: {
  eventId: string;
  initialLabel: string | null;
  dict: Dict;
}) {
  const router = useRouter();
  const [label, setLabel] = useState(initialLabel);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialLabel ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(next: string | null) {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/events/${eventId}/client-label`, {
        method: "PUT",
        headers: { "content-type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({ label: next }),
      });
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const data = (await res.json().catch(() => null)) as
        { label?: unknown } | null;
      if (!data || !("label" in data) ||
          (data.label !== null && typeof data.label !== "string")) {
        // Malformed 200: known label + draft stay, Save retries.
        setFailed(true);
        return;
      }
      setLabel(data.label as string | null);
      setDraft((data.label as string | null) ?? "");
      setEditing(false);
      // The server confirmed the label and it is already shown;
      // a refresh failure must not un-save or misreport it.
      try { router.refresh(); } catch { /* known label retained */ }
    } catch {
      // Offline / thrown fetch or body: named below, draft and
      // known label untouched, Save/Clear remain the retry.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {label && (
          <span
            className="rounded-full border px-3 py-1 text-xs font-bold"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))", color: "var(--vivid-deep)" }}
          >
            <bdi>{label}</bdi>
          </span>
        )}
        <button
          type="button"
          onClick={() => { setFailed(false); setEditing(true); }}
          className="inline-flex min-h-11 items-center text-xs font-bold underline underline-offset-4 chrome-ink-2"
        >
          {label ? dict.homeClientLabelEdit : dict.homeClientLabel}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      <label className="text-xs font-bold" htmlFor={`client-label-${eventId}`}>
        {dict.homeClientLabel}
      </label>
      <p className="mt-1 text-xs leading-relaxed chrome-ink-2">
        {dict.homeClientLabelWhat}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id={`client-label-${eventId}`}
          aria-invalid={failed || undefined}
          aria-describedby={failed ? `client-label-error-${eventId}` : undefined}
          value={draft}
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={dict.homeClientLabelPlaceholder}
          className="min-h-11 flex-1 rounded-full border px-4 py-2 text-sm"
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => save(draft)}
          className="btn-primary min-h-11 rounded-full px-4 py-2 text-sm font-bold"
        >
          {dict.homeClientLabelSave}
        </button>
        {label && (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            className="min-h-11 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          >
            {dict.homeClientLabelClear}
          </button>
        )}
      </div>
      {failed && (
        <p id={`client-label-error-${eventId}`} role="alert"
          className="chrome-danger-text mt-2 text-sm font-semibold">
          {dict.errorTitle}. {dict.errorNext}
        </p>
      )}
    </div>
  );
}
