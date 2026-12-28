/**
 * Assistant panel — reminder composer (proposal §4.6, UX-NOTES §5).
 *
 * Opens after a reminder draft is approved. The host picks one
 * awaiting guest (default: the first), edits the text, and taps
 * "Open in WhatsApp" — the host sends it himself, per guest, by
 * hand, exactly as today. Opening WhatsApp stamps the remind tick
 * through the existing PATCH guests/[guestId] {action:"remind"}
 * path (the sheet's `onWhatsAppOpened` behaviour, preserved).
 *
 * The guest rows come from the existing event GET (host-only),
 * fetched on demand — only when a reminder is approved. The
 * `[Guest Name]` placeholder is replaced with the selected guest's
 * name in the WhatsApp text. The wa.me shape is the dashboard's
 * own (`wa.me/<digits>?text=…`, `wa.me/?text=…` with no phone).
 */
"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import type { AiReminderComposerProps } from "@/lib/ai-panel-types";
import type { GuestView } from "@/lib/types";

interface AwaitingGuest {
  id: string;
  name: string;
  phone: string | null;
}

function placeholderFor(lang: "en" | "ar"): string {
  return lang === "ar" ? "[اسم الضيف]" : "[Guest Name]";
}

export function AiReminderComposer({
  eventId,
  draftText,
  onClose,
}: AiReminderComposerProps) {
  const { dict, lang } = useLang();
  const [guests, setGuests] = useState<AwaitingGuest[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [text, setText] = useState(draftText);
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    hostFetch(`/api/events/${eventId}`, eventId)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) {
          if (!cancelled) setFailed(true);
          return;
        }
        if (!Array.isArray(data.guests)) { setFailed(true); return; }
        const awaiting = (data.guests as GuestView[])
          .filter((g) => g.status === "INVITED" && !g.isSample && (g as { approved?: number | boolean }).approved !== 0 && (g as { approved?: number | boolean }).approved !== false)
          .map((g) => ({ id: g.id, name: g.name, phone: g.phone ?? null }));
        setGuests(awaiting);
        if (awaiting.length > 0) setSelectedId(awaiting[0].id);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const selected = guests?.find((g) => g.id === selectedId) ?? null;
  const placeholder = placeholderFor(lang);
  const waText = selected ? text.split(placeholder).join(selected.name) : text;
  const digits = (selected?.phone ?? "").replace(/\D/g, "");
  const waHref = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  const openWhatsApp = async (): Promise<void> => {
    if (!selected) return;
    window.open(waHref, "_blank", "noreferrer");
    // The remind tick rides the same path the dashboard uses.
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests/${selected.id}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remind" }),
      });
      const d = await res.json().catch(() => null) as
        { reminded?: unknown } | null;
      if (res.ok && d?.reminded === true) {
        setReminded((prev) => new Set(prev).add(selected.id));
      }
    } catch {
      // The WhatsApp window already opened — a missed tick never
      // blocks the send; the dashboard's Remind button re-stamps.
    }
  };

  return (
    <div className="mt-2 rounded-xl border p-3" style={{ borderColor: "var(--gold-hairline-strong)" }}>
      {guests === null && !failed && (
        <p className="mt-1 text-sm" role="status">{dict.loading}</p>
      )}
      {failed && (
        <p className="mt-1 text-sm" role="alert">{dict.aiReminderLoadFailed}</p>
      )}
      {(failed || (guests !== null && guests.length === 0)) && (
        <p className="mt-1 text-sm">
          <a href={`/events/${eventId}/guests`} className="underline">
            {dict.aiPanelSeeList}
          </a>
        </p>
      )}
      {guests !== null && guests.length > 0 && (
        <>
          <label className="mt-2 block text-xs opacity-70">
            {dict.aiReminderGuestLabel}
            <select
              aria-label={dict.aiReminderGuestLabel}
              value={selectedId ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2 text-sm"
              style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
            >
              {guests.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {reminded.has(g.id) ? " ✓" : ""}
                </option>
              ))}
            </select>
          </label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={dict.aiReminderTextLabel}
            rows={5}
            className="mt-2 w-full rounded-lg border bg-white px-3 py-2 font-serif text-base"
            style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--ticket-ink)" }}
          />
          {/* Approval honesty: the placeholder above is replaced
              with this guest's name — show the exact text that
              will open in WhatsApp before the tap, never a
              silently substituted version. The host still sends
              it by hand; nothing is sent from here. */}
          <p className="mt-3 text-xs opacity-70">{dict.aiReminderExactText}</p>
          <p
            data-reminder-exact-text
            className="mt-1 whitespace-pre-wrap rounded-lg border px-3 py-2 text-sm leading-relaxed"
            style={{ borderColor: "var(--gold-hairline)" }}
          >
            <bdi>{waText}</bdi>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={openWhatsApp}
              disabled={!selected}
              className="min-h-11 rounded-full px-4 py-2 text-sm font-bold disabled:opacity-40"
              style={{ background: "var(--whatsapp-green)", color: "var(--ink-on-whatsapp)" }}
            >
              {dict.aiWriteOpenWhatsApp}
            </button>
            <button type="button" onClick={onClose} className="text-xs underline opacity-70">
              {dict.done}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
