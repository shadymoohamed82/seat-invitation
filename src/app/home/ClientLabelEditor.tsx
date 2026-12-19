"use client";

/**
 * Private client label on a portfolio card (Wave 3 Slice 4):
 * chip + inline edit. The label is the organizer's own tag —
 * the copy says plainly that only they see it. Saving goes
 * through PUT /api/events/[id]/client-label (account session +
 * CSRF via host-client); nothing is sent anywhere else.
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

  async function save(next: string | null) {
    setBusy(true);
    try {
      const res = await fetch(`/api/events/${eventId}/client-label`, {
        method: "PUT",
        headers: { "content-type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({ label: next }),
      });
      if (res.ok) {
        const data = (await res.json()) as { label: string | null };
        setLabel(data.label);
        setDraft(data.label ?? "");
        setEditing(false);
        router.refresh();
      }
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
            style={{ borderColor: "var(--gold-hairline-solid)", color: "var(--gold-text)" }}
          >
            <bdi>{label}</bdi>
          </span>
        )}
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-xs font-bold underline underline-offset-4 opacity-75"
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
      <p className="mt-1 text-xs leading-relaxed opacity-70">
        {dict.homeClientLabelWhat}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id={`client-label-${eventId}`}
          value={draft}
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={dict.homeClientLabelPlaceholder}
          className="min-h-11 flex-1 rounded-full border px-4 py-2 text-sm"
          style={{ borderColor: "var(--gold-hairline-strong)" }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => save(draft)}
          className="btn-gold min-h-11 rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
        >
          {dict.homeClientLabelSave}
        </button>
        {label && (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            className="min-h-11 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={{ borderColor: "var(--gold-hairline-strong)" }}
          >
            {dict.homeClientLabelClear}
          </button>
        )}
      </div>
    </div>
  );
}
