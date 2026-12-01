"use client";

/**
 * Host live dashboard — polls every 3s (the live-update mechanism for
 * this build; see README for the Supabase Realtime upgrade path).
 * Stat cards, live hall map, meal counts, non-responders with Remind,
 * link-mode toggle, VIP assign, seat swap, one-click suggestions.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { CopyButton, ErrorNotice } from "@/components/ui";
import type { Event, GuestView, SeatView, TableWithSeats, Venue } from "@/lib/types";

interface DashboardData {
  event: Event;
  venue: Venue;
  tables: TableWithSeats[];
  seats: SeatView[];
  stats: {
    invited: number;
    confirmed: number;
    declined: number;
    pending: number;
    arrived: number;
    meals: Record<string, number>;
    attendancePct: number;
  };
  guests: GuestView[];
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
}) {
  return (
    <div
      className="rounded-2xl border bg-white/70 p-4 text-center shadow-sm"
      style={{ borderColor: accent ? "#C9A227" : "#C9A22733" }}
    >
      <p className="font-serif text-4xl font-semibold leading-none">{value}</p>
      <p className="eyebrow mt-2 opacity-70">{label}</p>
    </div>
  );
}

export default function Dashboard({ eventId }: { eventId: string }) {
  const { dict } = useLang();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assignGuestId, setAssignGuestId] = useState("");
  const [swapA, setSwapA] = useState("");
  const [swapB, setSwapB] = useState("");
  const [busy, setBusy] = useState(false);
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  // Inline error notice (NN/g: what happened, why, what to do next) —
  // shown under the header, next to the action that failed. No alert().
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);

  function noticeFor(code: string | undefined, status: number): {
    title: string;
    reason?: string;
    action?: string;
  } {
    if (status === 429)
      return { title: dict.rateLimitedTitle, reason: dict.rateLimitedWhy, action: dict.rateLimitedNext };
    if (code === "SEAT_UNAVAILABLE")
      return { title: dict.seatTakenTitle, reason: dict.seatTakenWhy, action: dict.seatTakenNext };
    return { title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext };
  }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/events/${eventId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(dict.error);
      setData(await res.json());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.error);
    }
  }, [eventId, dict.error]);

  // Live updates, cheaply: poll the tiny version fingerprint every 3s
  // and re-fetch the full payload ONLY when something actually changed.
  // (Before: the whole hall — ~50 KB — was re-downloaded and re-rendered
  // every 3s, which is what made the dashboard feel laggy.) Polling
  // pauses while the tab is hidden.
  const versionRef = useRef<string | null>(null);
  useEffect(() => {
    load();
    const tick = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/events/${eventId}/version`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const { version } = await res.json();
        if (versionRef.current === null) {
          versionRef.current = version;
          return;
        }
        if (version !== versionRef.current) {
          versionRef.current = version;
          await load();
        }
      } catch {
        // Offline or unreachable — keep the last data, retry next tick.
      }
    };
    const id = window.setInterval(tick, 3000);
    return () => window.clearInterval(id);
  }, [eventId, load]);

  const theme = data?.venue.theme;
  const nonResponders = useMemo(
    () => (data?.guests ?? []).filter((g) => g.status === "INVITED"),
    [data],
  );
  const unseatedGuests = useMemo(
    () =>
      (data?.guests ?? []).filter(
        (g) => g.status !== "DECLINED" && g.seats.length === 0,
      ),
    [data],
  );
  const seatedGuests = useMemo(
    () => (data?.guests ?? []).filter((g) => g.seats.length > 0),
    [data],
  );
  const [suggestions, setSuggestions] = useState<
    { guestId: string; guestName: string; tableLabel: string; seatLabels: string[] }[]
  >([]);

  async function refreshSuggestions() {
    const res = await fetch(`/api/events/${eventId}/seating`);
    if (res.ok) setSuggestions((await res.json()).suggestions);
  }

  async function patchSettings(patch: Partial<Event>) {
    setBusy(true);
    try {
      await fetch(`/api/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function guestAction(guestId: string, action: string) {
    await fetch(`/api/events/${eventId}/guests/${guestId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (action === "remind") {
      setReminded((prev) => new Set(prev).add(guestId));
    }
    await load();
  }

  async function onSeatClick(seat: SeatView) {
    if (!assignGuestId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/events/${eventId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: assignGuestId, seatId: seat.id }),
      });
      if (!res.ok) {
        const d = await res.json();
        setNotice(noticeFor(d.code, res.status));
      } else {
        setAssignGuestId("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function applySuggestion(s: {
    guestId: string;
    tableLabel: string;
    seatLabels: string[];
  }) {
    if (!data) return;
    const table = data.tables.find((t) => t.label === s.tableLabel);
    if (!table) return;
    for (const label of s.seatLabels) {
      const seat = table.seats.find((x) => x.label === label);
      if (!seat) continue;
      await fetch(`/api/events/${eventId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: s.guestId, seatId: seat.id }),
      });
    }
    await load();
    await refreshSuggestions();
  }

  async function doSwap() {
    if (!swapA || !swapB || swapA === swapB) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/events/${eventId}/seating`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestAId: swapA, guestBId: swapB }),
      });
      if (!res.ok) {
        const d = await res.json();
        setNotice(noticeFor(d.code, res.status));
      } else {
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return (
      <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
        <p className="font-semibold">{error}</p>
      </main>
    );
  }
  if (!data || !theme) {
    return (
      <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
        <p>{dict.loading}</p>
      </main>
    );
  }

  const { event, venue, tables, stats, guests } = data;
  const generalLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/invite/general/${event.id}`
      : "";

  return (
    <main
      className="min-h-screen px-4 pb-16 pt-6"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-3xl">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow" style={{ color: theme.gold }}>
              {dict.dashboard} · {dict.live}
            </p>
            <h1 className="font-serif mt-1 text-4xl font-semibold leading-tight">
              {event.name}
            </h1>
            <p className="mt-1 text-sm opacity-70">
              {venue.name} ·{" "}
              {new Date(event.date).toLocaleDateString(undefined, {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
              })}{" "}
              ·{" "}
              {new Date(event.date).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
          <LanguageToggle />
        </header>

        {notice && (
          <ErrorNotice
            title={notice.title}
            reason={notice.reason}
            action={notice.action}
            onDismiss={() => setNotice(null)}
          />
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href={`/events/${event.id}/guests`}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${theme.gold}88` }}
          >
            {dict.viewGuests}
          </Link>
          <Link
            href="/checkin"
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${theme.gold}88` }}
          >
            {dict.doorCheckIn}
          </Link>
        </div>
        {/* One line that says what door check-in IS — a first-time host
            must not have to guess what the button does. (v1.1) */}
        <p className="mt-2 text-sm opacity-70">{dict.doorCheckInWhat}</p>

        {/* Stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label={dict.invited} value={stats.invited} />
          <StatCard label={dict.confirmed} value={stats.confirmed} accent />
          <StatCard label={dict.declined} value={stats.declined} />
          <StatCard label={dict.pending} value={stats.pending} />
        </div>
        <div className="mt-3 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">{dict.attendance}</span>
            <span className="font-serif text-2xl font-semibold" dir="ltr">
              {stats.attendancePct}%
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full" style={{ background: `${theme.ink}22` }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${stats.attendancePct}%`, background: theme.gold }}
            />
          </div>
          <p className="mt-2 text-sm opacity-70">
            {dict.hallFillingUp} · {stats.arrived} {dict.checkIn.toLowerCase()}
          </p>
        </div>

        {/* Live hall map */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">{dict.hallMap}</h2>
          {venue.photo && (
            <div className="mt-3 flex items-center gap-3">
              <Image
                src={venue.photo}
                alt={venue.name}
                width={128}
                height={80}
                loading="lazy"
                className="h-20 w-32 rounded-xl object-cover"
              />
              <span className="text-sm opacity-70">{dict.thePlace}</span>
            </div>
          )}
          <div className="mt-4">
            <SeatMap
              tables={tables}
              theme={theme}
              onSeatClick={assignGuestId ? onSeatClick : undefined}
            />
          </div>
          {assignGuestId && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold">
              {dict.vipTapSeat}
            </p>
          )}
        </section>

        {/* Meal counts */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">{dict.mealOptions}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {event.mealOptions.map((meal) => (
              <span
                key={meal}
                className="rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: `${theme.gold}66` }}
              >
                {meal}: <span dir="ltr">{stats.meals[meal] ?? 0}</span>
              </span>
            ))}
          </div>
        </section>

        {/* Link mode */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">{dict.invitationLinks}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => patchSettings({ linkMode: "private" })}
              disabled={busy}
              className="rounded-full px-4 py-2 text-sm font-semibold"
              style={{
                background: event.linkMode === "private" ? theme.gold : "transparent",
                color: event.linkMode === "private" ? "#2A1D13" : theme.ink,
                border: `1px solid ${theme.gold}88`,
              }}
            >
              {dict.privatePerGuest}
            </button>
            <button
              type="button"
              onClick={() => patchSettings({ linkMode: "general" })}
              disabled={busy}
              className="rounded-full px-4 py-2 text-sm font-semibold"
              style={{
                background: event.linkMode === "general" ? theme.gold : "transparent",
                color: event.linkMode === "general" ? "#2A1D13" : theme.ink,
                border: `1px solid ${theme.gold}88`,
              }}
            >
              {dict.generalLink}
            </button>
          </div>
          {event.linkMode === "general" && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all rounded-lg bg-black/5 p-2 text-xs" dir="ltr">
                  {generalLink}
                </code>
                <CopyButton text={generalLink} label={dict.copyLink} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={event.generalOpen}
                    onChange={(e) => patchSettings({ generalOpen: e.target.checked })}
                  />
                  {event.generalOpen ? dict.generalLinkOpen : dict.generalLinkClosed}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  {dict.seatCap}
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={event.seatCap ?? ""}
                    placeholder="—"
                    onChange={(e) =>
                      patchSettings({
                        seatCap: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                    className="w-20 rounded-lg border px-2 py-1"
                    style={{ borderColor: `${theme.gold}66` }}
                  />
                </label>
              </div>
            </div>
          )}
        </section>

        {/* VIP assign — the host books FOR the guest in advance. The old
            copy quoted the guest's own invitation text here, which read
            like nonsense to a host. Now it says what VIP means, in one
            line, and what to do next. (v1.1) */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">
            {dict.vip} — {dict.assignSeat}
          </h2>
          <p className="mt-1 text-sm opacity-70">{dict.vipWhat}</p>
          <label className="mt-3 block text-sm font-semibold">
            {dict.vipPickGuest}
          </label>
          <select
            value={assignGuestId}
            onChange={(e) => setAssignGuestId(e.target.value)}
            className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"
            style={{ borderColor: `${theme.gold}66` }}
          >
            <option value="">—</option>
            {unseatedGuests.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.partySize})
              </option>
            ))}
          </select>
          {assignGuestId && (
            <p className="mt-2 text-sm font-semibold">{dict.vipTapSeat}</p>
          )}
        </section>

        {/* Suggestions */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-2xl font-semibold">{dict.suggestions}</h2>
            <button
              type="button"
              onClick={refreshSuggestions}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: `${theme.gold}88` }}
            >
              {dict.getSuggestions}
            </button>
          </div>
          {suggestions.length === 0 ? (
            <p className="mt-2 text-sm opacity-70">{dict.noSuggestions}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {suggestions.map((s) => (
                <li key={s.guestId} className="flex items-center justify-between gap-3 rounded-xl bg-black/5 p-3 text-sm">
                  <span>
                    <strong>{s.guestName}</strong> → {s.tableLabel} ·{" "}
                    <span dir="ltr">{s.seatLabels.join(", ")}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => applySuggestion(s)}
                    className="rounded-full px-3 py-1.5 text-xs font-bold"
                    style={{ background: theme.gold, color: "#2A1D13" }}
                  >
                    {dict.apply}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Seat swap */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">{dict.swapSeats}</h2>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <select
              value={swapA}
              onChange={(e) => setSwapA(e.target.value)}
              className="flex-1 rounded-xl border bg-white px-3 py-2.5"
              style={{ borderColor: `${theme.gold}66` }}
            >
              <option value="">—</option>
              {seatedGuests.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.seats.map((s) => s.seatLabel).join(", ")})
                </option>
              ))}
            </select>
            <select
              value={swapB}
              onChange={(e) => setSwapB(e.target.value)}
              className="flex-1 rounded-xl border bg-white px-3 py-2.5"
              style={{ borderColor: `${theme.gold}66` }}
            >
              <option value="">—</option>
              {seatedGuests.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.seats.map((s) => s.seatLabel).join(", ")})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={doSwap}
              disabled={busy || !swapA || !swapB}
              className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
            >
              {dict.swapSeats}
            </button>
          </div>
        </section>

        {/* Non-responders */}
        <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">
            {dict.stillWaiting} ({nonResponders.length})
          </h2>
          {nonResponders.length === 0 ? (
            <p className="mt-2 text-sm opacity-70">—</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {nonResponders.slice(0, 20).map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 rounded-xl bg-black/5 p-3 text-sm">
                  <span>
                    <strong>{g.name}</strong>
                    {g.source === "general" && !g.approved && (
                      <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs">
                        {dict.fromGeneralLink}
                      </span>
                    )}
                  </span>
                  <span className="flex gap-2">
                    {g.source === "general" && !g.approved && (
                      <button
                        type="button"
                        onClick={() => guestAction(g.id, "approve")}
                        className="rounded-full px-3 py-1.5 text-xs font-bold"
                        style={{ background: theme.gold, color: "#2A1D13" }}
                      >
                        {dict.approve}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => guestAction(g.id, "remind")}
                      className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                      style={{ borderColor: `${theme.gold}88` }}
                    >
                      {reminded.has(g.id) ? dict.reminded : dict.remind}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="mt-6 text-center text-xs opacity-50">
          <Link href="/" className="underline">
            {dict.backToDashboard}
          </Link>
        </p>
      </div>
    </main>
  );
}
