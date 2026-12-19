"use client";

/**
 * One-tap client night sheet (Wave 3 Slice 3, design Idea 2):
 * date + setup + name — only what is new. A same-day conflict is a
 * loud named warning with Create anyway / Choose another date;
 * the calendar warns, the owner decides, nothing is ever blocked
 * and nothing is ever sent automatically.
 */
import { useState } from "react";
import Link from "next/link";
import type { Dict } from "@/lib/i18n-client";
import { csrfHeaders } from "@/lib/host-client";
import { hallDisplayName, type HallSummary } from "@/lib/shared/hall-asset";

interface Conflict { eventId: string; name: string; date: string }

export default function HallOneTap({
  hall, dict, lang,
}: {
  hall: HallSummary; dict: Dict; lang: "en" | "ar";
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [setupId, setSetupId] = useState(hall.setups[0]?.id ?? "");
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; hostLink?: string } | null>(null);
  const [key] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID() : `tap-${Date.now()}-${Math.random()}`);

  async function checkConflicts(value: string) {
    setDate(value);
    setConflicts([]);
    if (!value) return;
    try {
      const res = await fetch(
        `/api/halls/${hall.id}/conflicts?date=${encodeURIComponent(value)}`,
        { headers: csrfHeaders() },
      );
      if (res.ok) {
        const data = (await res.json()) as { conflicts?: Conflict[] };
        setConflicts(data.conflicts ?? []);
      }
    } catch { /* the create response still carries the warnings */ }
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/halls/${hall.id}/events`, {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          name, date, setupId: setupId || undefined, idempotencyKey: key,
        }),
      });
      const data = (await res.json()) as {
        event?: { id: string }; hostLink?: string; error?: string;
        warnings?: Conflict[];
      };
      if (!res.ok || !data.event) throw new Error(data.error ?? dict.error);
      if (data.warnings?.length) setConflicts(data.warnings);
      setCreated({ id: data.event.id, hostLink: data.hostLink });
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.error);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-gold rounded-full px-4 py-2 text-sm font-bold"
      >
        {dict.homeHallNewEvent}
      </button>
    );
  }
  const hallName = hallDisplayName(hall, lang);
  return (
    <div className="mt-3 rounded-xl border p-4" style={{ borderColor: "var(--gold-hairline-strong)" }}>
      <h3 className="font-serif text-lg font-semibold">
        {dict.hallOneTapTitle.replace("{hall}", hallName)}
      </h3>
      {created ? (
        <div className="mt-3 space-y-2 text-sm">
          <p className="font-semibold">{name}</p>
          {created.hostLink ? (
            <p className="break-all opacity-80">{created.hostLink}</p>
          ) : null}
          <Link
            href={`/events/${created.id}`}
            className="btn-gold inline-block rounded-full px-4 py-2 font-bold"
          >
            {dict.homeOpen}
          </Link>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="block text-sm">
            <span className="font-semibold">{dict.hallEventNameLabel}</span>
            <input
              value={name} onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="mt-1 w-full rounded-xl border bg-transparent px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="font-semibold">{dict.hallEventDateLabel}</span>
            <input
              type="datetime-local" value={date}
              onChange={(e) => void checkConflicts(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-transparent px-3 py-2"
            />
          </label>
          {hall.setups.length > 1 ? (
            <label className="block text-sm">
              <span className="font-semibold">{dict.hallSetupLabel}</span>
              <select
                value={setupId} onChange={(e) => setSetupId(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-transparent px-3 py-2"
              >
                {hall.setups.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {dict.homeHallSeats.replace("{count}", String(s.latestVersion.capacity))}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {conflicts.map((c) => (
            <p
              key={c.eventId} role="alert"
              className="rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--brand-gold)" }}
            >
              {dict.hallConflictWarning.replace("{name}", c.name)}
            </p>
          ))}
          {error ? <p role="alert" className="text-sm font-semibold">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button" disabled={busy || !name.trim() || !date}
              onClick={() => void create()}
              className="btn-gold rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {conflicts.length > 0 ? dict.hallCreateAnywayAction : dict.hallCreateEventAction}
            </button>
            {conflicts.length > 0 ? (
              <button
                type="button" onClick={() => void checkConflicts("")}
                className="rounded-full border px-4 py-2 text-sm font-semibold"
              >
                {dict.hallChooseAnotherDate}
              </button>
            ) : null}
          </div>
          <p className="text-xs opacity-70">{dict.hallEditKeepsNights}</p>
        </div>
      )}
    </div>
  );
}
