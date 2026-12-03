"use client";

/**
 * Host live dashboard — the shell (v1.2 split).
 *
 * This file owns ONLY: loading the event payload, the 3-second version
 * poll, the host gate, and the action handlers. Everything the host
 * SEES lives in one focused component per section under
 * ./dashboard/ — stats, hall map, meals, invitation links, VIP assign,
 * suggestions, swap, non-responders, host access. A section never
 * fetches: it receives data + callbacks as props.
 *
 * HOST ACCESS (v1.2 — P0-3): the dashboard opens only through the
 * secret host link. Without a valid secret the API returns the public
 * map but no guest names and no stats, and this shell renders the
 * HostGate instead of the dashboard. Every host action below sends
 * the secret as ?host= (see lib/host-client.ts).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { SeatMap } from "@/components/SeatMap";
import { ThemeToggle, ErrorNotice, Skeleton, SansDigits } from "@/components/ui";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import { effectiveTheme } from "@/lib/types";
import { demoEventName, formatEventDateTime, venueLine, venueName } from "@/lib/i18n";
import type { Event, GuestView, SeatView, TableWithSeats, Venue } from "@/lib/types";
import HostGate from "./dashboard/HostGate";
import StatsSection, { type DashboardStats } from "./dashboard/StatsSection";
import MealCounts from "./dashboard/MealCounts";
import LinksPanel from "./dashboard/LinksPanel";
import VipAssign from "./dashboard/VipAssign";
import SuggestionsSection, { type Suggestion } from "./dashboard/SuggestionsSection";
import SwapSection from "./dashboard/SwapSection";
import NonResponders from "./dashboard/NonResponders";
import HostAccessPanel from "./dashboard/HostAccessPanel";
import AccountPanel from "./AccountPanel";
import NeedsYou from "./dashboard/NeedsYou";
import AccessRequests from "./dashboard/AccessRequests";
import BulkSeating from "./dashboard/BulkSeating";
import PrintSection from "./dashboard/PrintSection";
import SeatingRulesPanel from "./dashboard/SeatingRulesPanel";
import ApprovalQueue from "./dashboard/ApprovalQueue";
import DoorSetupChecklist from "./dashboard/DoorSetupChecklist";
import { noticeForCode } from "@/lib/error-ui";

interface DashboardData {
  event: Event;
  venue: Venue;
  tables: TableWithSeats[];
  seats: SeatView[];
  stats: DashboardStats | null;
  guests: GuestView[];
  /** True when this request carried a valid host secret. */
  host: boolean;
  /** True when the event has a host link at all (legacy events may not). */
  hasHostSecret: boolean;
  /** True when the first guest has booked — a custom hall's map is
   * locked then (v2.3, §3.3) and the edit entry point hides. */
  layoutLocked: boolean;
  /** v2.6 host-only extras — keep-apart rules, link-resend requests
   * and the deputy. Never in the public (non-host) response. */
  keepApart?: { id: string; guestAId: string; guestAName: string; guestBId: string; guestBName: string }[];
  resends?: { guestId: string; guestName: string; method: string; requestedAt: string }[];
  deputy?: { name: string } | null;
}

export default function Dashboard({
  eventId,
  isDemo = false,
}: {
  eventId: string;
  /** True only for the hosted demo event — shows the "Reset demo" button. */
  isDemo?: boolean;
}) {
  const { dict, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // v2.4 (item 5): the host deleted this event — the event GET
  // answers 410 with the event name, and the page says so plainly.
  const [deleted, setDeleted] = useState<{ eventName: string } | null>(null);
  const [assignGuestId, setAssignGuestId] = useState("");
  // Two-tap VIP (v1.4): tapping a seat only SELECTS it (gold ring).
  // The assign happens when the host presses Reserve in VipAssign —
  // a stray tap on the map must never book a seat by itself.
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [swapA, setSwapA] = useState("");
  const [swapB, setSwapB] = useState("");
  const [busy, setBusy] = useState(false);
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  // Inline error notice (NN/g: what happened, why, what to do next) —
  // shown under the header, next to the action that failed. No alert().
  // v2.8 Wave 2: the shared helper (src/lib/error-ui.ts) replaces the
  // local noticeFor — one mapping from API code to copy, everywhere.
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  // v2.8 Wave 2: seat-pick requests waiting in the approval queue —
  // the queue reports its live count up so the "Needs you" strip can
  // link to it (see ApprovalQueue onCountChange).
  const [seatRequests, setSeatRequests] = useState(0);
  const handleSeatRequests = useCallback((n: number) => setSeatRequests(n), []);

  const load = useCallback(async () => {
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) {
        // v2.4 (item 5): 410 means this event was already deleted —
        // the body carries the event name for the deleted screen.
        if (res.status === 410) {
          const body = await res.json().catch(() => null);
          setDeleted({
            eventName:
              typeof body?.eventName === "string" ? body.eventName : "",
          });
          return;
        }
        throw new Error(dict.error);
      }
      setData(await res.json());
      setError(null);
      setDeleted(null);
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
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  async function refreshSuggestions() {
    const res = await hostFetch(`/api/events/${eventId}/seating`, eventId);
    if (res.ok) setSuggestions((await res.json()).suggestions);
  }

  async function patchSettings(patch: Partial<Event>) {
    setBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setNotice(noticeForCode(dict, d.code, res.status));
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function guestAction(guestId: string, action: string) {
    await hostFetch(`/api/events/${eventId}/guests/${guestId}`, eventId, {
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
    // Tap 1 — select. Tapping the same seat again deselects it;
    // tapping another seat moves the selection. Nothing is assigned.
    setSelectedSeatId((prev) => (prev === seat.id ? null : seat.id));
  }

  async function confirmVipAssign() {
    if (!assignGuestId || !selectedSeatId) return;
    setBusy(true);
    try {
      const res = await hostFetch(`/api/events/${eventId}/assign`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: assignGuestId, seatId: selectedSeatId }),
      });
      if (!res.ok) {
        const d = await res.json();
        setNotice(noticeForCode(dict, d.code, res.status));
      } else {
        setAssignGuestId("");
        setSelectedSeatId(null);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  // v2.6 (P1-2): one guest, one seat — the bulk seater's unit.
  // Returns false (and shows the reason) when the server refuses
  // — keep-apart, the accessible hold-back, a taken seat.
  async function assignOne(guestId: string, seatId: string): Promise<boolean> {
    const res = await hostFetch(`/api/events/${eventId}/assign`, eventId, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guestId, seatId }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setNotice(noticeForCode(dict, d.code, res.status));
      return false;
    }
    await load();
    return true;
  }

  function pickAssignGuest(guestId: string) {
    // A different guest means a different seat — drop the selection.
    setAssignGuestId(guestId);
    setSelectedSeatId(null);
  }

  async function applySuggestion(s: Suggestion) {
    if (!data) return;
    const table = data.tables.find((t) => t.label === s.tableLabel);
    if (!table) return;
    for (const label of s.seatLabels) {
      const seat = table.seats.find((x) => x.label === label);
      if (!seat) continue;
      await hostFetch(`/api/events/${eventId}/assign`, eventId, {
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
      const res = await hostFetch(`/api/events/${eventId}/seating`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestAId: swapA, guestBId: swapB }),
      });
      if (!res.ok) {
        const d = await res.json();
        setNotice(noticeForCode(dict, d.code, res.status));
      } else {
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (deleted) {
    // v2.4 (item 5): this event was already deleted — plain language,
    // with the event name when known, instead of a bare error.
    return (
      <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
        <p className="font-serif text-3xl font-semibold">
          {dict.eventDeletedTitle}
        </p>
        {deleted.eventName && (
          <p className="mt-4 text-sm opacity-80">
            {dict.eventDeletedWhy.replace("{name}", deleted.eventName)}
          </p>
        )}
      </main>
    );
  }
  if (error && !data) {
    return (
      <main className="mx-auto max-w-3xl px-4 pt-16 text-center">
        <p className="font-semibold">{error}</p>
      </main>
    );
  }
  if (!data) {
    // Skeleton, shaped like the dashboard (stat cards + map + sections)
    // — the page never shows a blank "Loading…" while the host waits.
    return (
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <Skeleton className="h-3 w-32 rounded-full" />
            <Skeleton className="mt-2 h-10 w-3/4 rounded-2xl" />
            <Skeleton className="mt-2 h-4 w-1/2 rounded-2xl" />
          </div>
          <Skeleton className="h-7 w-20 shrink-0 rounded-full" />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="mt-3 h-72 rounded-2xl" />
        <Skeleton className="mt-6 h-40 rounded-2xl" />
        <Skeleton className="mt-6 h-40 rounded-2xl" />
      </main>
    );
  }

  // No valid host secret → the gate, not the dashboard. The event name
  // and hasHostSecret come from the (public) payload above, so the gate
  // can say what to do next instead of a bare denial. When the host
  // arrived WITH a link that was rejected, the gate says so plainly
  // (v2.5, B) instead of silently asking for the link again.
  if (!data.host) {
    return (
      <HostGate
        eventId={eventId}
        hasHostSecret={data.hasHostSecret}
        invalidLink={getHostSecret(eventId) !== null}
        eventName={data.event.name}
        onUnlock={() => load()}
      />
    );
  }

  const { event, venue, tables, stats, guests } = data;
  // The theme the host picked in Settings wins; otherwise the venue's
  // own theme. Never venue.theme directly (see venues.ts).
  const theme = effectiveTheme(event, venue, resolvedTheme === "dark");
  const hostSecret = getHostSecret(eventId);
  const settingsHref = hostSecret
    ? `/events/${event.id}/settings?host=${encodeURIComponent(hostSecret)}`
    : `/events/${event.id}/settings`;
  // v2.5 (A12): Duplicate lives on EVERY event now, not only finished
  // ones (v1.4 gated it to finished — the host couldn't copy an
  // upcoming event to make next year's). The copy still starts from
  // this event's setup and the host must set a new name + date.
  const duplicateHref = hostSecret
    ? `/events/${event.id}/duplicate?host=${encodeURIComponent(hostSecret)}`
    : `/events/${event.id}/duplicate`;

  return (
    <main
      className="min-h-screen px-4 pb-16 pt-6"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-3xl">
        <header className="flex items-start justify-between gap-4">
          {/* v2.5 (A11): min-w-0 — without it this flex item refuses
              to shrink below its longest word, so a 120-char spaceless
              name stretches the whole page and break-words never gets
              a constrained line box to break in. */}
          <div className="min-w-0">
            <p className="eyebrow" style={{ color: theme.gold }}>
              {dict.dashboard} · {dict.live}
            </p>
            <h1 className="font-serif mt-1 break-words text-4xl font-semibold leading-tight [overflow-wrap:anywhere]">
              <SansDigits text={demoEventName(event.id, event.name, lang)} />
            </h1>
            <p className="mt-1 break-words text-sm opacity-70">
              {venueLine(venue, lang)} ·{" "}
              <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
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
            href={`/door?event=${event.id}`}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${theme.gold}88` }}
          >
            {dict.doorCheckIn}
          </Link>
          <Link
            id="settings-link"
            href={settingsHref}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${theme.gold}88` }}
          >
            {dict.eventSettings}
          </Link>
          <Link
            href={duplicateHref}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${theme.gold}88` }}
          >
            {dict.duplicateEvent}
          </Link>
        </div>
        {/* One line that says what door check-in IS — a first-time host
            must not have to guess what the button does. (v1.1) */}
        <p className="mt-2 text-sm opacity-70">{dict.doorCheckInWhat}</p>

        {/* v2.6 (P1-6): what needs the host, first — approvals,
            non-responders, the numbers deadline, unseated VIPs,
            access requests. Each item links to its section. */}
        {stats && (
          <NeedsYou
            pendingApproval={stats.pendingApproval}
            nonResponders={nonResponders.length}
            numbersDeadline={event.numbersDeadline}
            vipUnseated={guests.filter((g) => g.mode === "assigned" && g.seats.length === 0).length}
            accessRequests={guests.filter((g) => g.accessRequest).length}
            seatRequests={seatRequests}
            theme={theme}
          />
        )}

        {stats && <StatsSection stats={stats} theme={theme} />}

        {/* Live hall map. v1.5 (P0-2): the card uses the venue's
            surface, not fixed white — on the Summit Hall's dark
            background, ivory text on a white card read at ~1.4:1. */}
        <section className="mt-6 rounded-2xl border p-4" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          <h2 className="font-serif text-2xl font-semibold">{dict.hallMap}</h2>
          {/* Custom hall (v2.3, §3.3): the map is editable from
              Settings. v2.5 (A12): a booked map is no longer frozen —
              the host may still edit it WITH a warning (booked guests
              keep their seats when the new map has them), so the entry
              point stays and the screen says what editing does. */}
          {venue.isCustom && (
            <p className="mt-1">
              <Link
                href={withHost(`/events/${eventId}/settings`, eventId)}
                className="text-sm font-semibold underline"
              >
                {dict.editMap}
              </Link>
              {data.layoutLocked && (
                <span className="mt-1 block text-sm opacity-70">{dict.mapLockedEdit}</span>
              )}
            </p>
          )}
          {venue.photo && (
            <div className="mt-3 flex items-center gap-3">
              <Image
                src={venue.photo}
                alt={venueName(venue, lang)}
                width={128}
                height={80}
                loading="lazy"
                unoptimized={venue.photo.startsWith("data:")}
                className="h-20 w-32 rounded-xl object-cover"
              />
              <span className="text-sm opacity-70">{dict.thePlace}</span>
            </div>
          )}
          <div className="mt-4">
            <SeatMap
              tables={tables}
              theme={theme}
              selectedSeatIds={selectedSeatId ? new Set([selectedSeatId]) : new Set()}
              onSeatClick={assignGuestId ? onSeatClick : undefined}
              viewOnly3D
            />
          </div>
          {/* v1.5 (P0-2): the two hints below were bg-amber-50 — a light
              amber box with ivory text on the dark Summit theme. They
              are gold-tinted now, so the text is always the theme's
              ink on the theme. */}
          {tables.some((t) => t.accessible) && (
            <p className="mt-3 text-sm opacity-70">
              {dict.accessStepFreeTables}:{" "}
              <span dir="ltr">
                {tables.filter((t) => t.accessible).map((t) => t.displayName ?? t.label).join(", ")}
              </span>
            </p>
          )}
          {assignGuestId && !selectedSeatId && (
            <p className="mt-3 rounded-xl border p-3 text-sm font-semibold" style={{ background: `${theme.gold}22`, borderColor: `${theme.gold}44` }}>
              {dict.vipTapSeat}
            </p>
          )}
          {assignGuestId && selectedSeatId && (
            <p className="mt-3 rounded-xl border p-3 text-sm font-semibold" style={{ background: `${theme.gold}22`, borderColor: `${theme.gold}44` }}>
              {dict.vipSelectedSeat}:{" "}
              {(() => {
                const seat = data.seats.find((s) => s.id === selectedSeatId);
                return seat ? `${seat.tableLabel} · ${seat.label}` : "";
              })()}
            </p>
          )}
        </section>

        {stats && <MealCounts event={event} stats={stats} theme={theme} />}

        <LinksPanel
          event={event}
          guests={guests}
          waitingCount={guests.filter((g) => g.status === "PENDING_APPROVAL").length}
          resends={data.resends ?? []}
          theme={theme}
          busy={busy}
          onPatchSettings={patchSettings}
        />

        <VipAssign
          unseatedGuests={unseatedGuests}
          guestCount={guests.length}
          assignGuestId={assignGuestId}
          onPickGuest={pickAssignGuest}
          selectedSeat={data.seats.find((s) => s.id === selectedSeatId) ?? null}
          onConfirm={confirmVipAssign}
          onCancel={() => setSelectedSeatId(null)}
          busy={busy}
          theme={theme}
        />

        <SuggestionsSection
          suggestions={suggestions}
          onRefresh={refreshSuggestions}
          onApply={applySuggestion}
          theme={theme}
        />

        <SeatingRulesPanel eventId={eventId} guests={guests} theme={theme} />

        <ApprovalQueue eventId={eventId} theme={theme} onCountChange={handleSeatRequests} />

        <BulkSeating
          guests={guests}
          tables={tables}
          suggestions={suggestions}
          onRefreshSuggestions={refreshSuggestions}
          onApplySuggestion={applySuggestion}
          onAssign={assignOne}
          theme={theme}
        />

        <SwapSection
          seatedGuests={seatedGuests}
          swapA={swapA}
          swapB={swapB}
          onPickA={setSwapA}
          onPickB={setSwapB}
          onSwap={doSwap}
          busy={busy}
          theme={theme}
        />

        <NonResponders
          event={event}
          venue={venue}
          nonResponders={nonResponders}
          guestCount={guests.length}
          reminded={reminded}
          onApprove={(id) => guestAction(id, "approve")}
          onRemind={(id) => guestAction(id, "remind")}
          theme={theme}
        />

        <AccessRequests guests={guests} theme={theme} />

        <PrintSection event={event} guests={guests} tables={tables} theme={theme} />

        <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={data.deputy?.name ?? null} />

        <AccountPanel event={event} theme={theme} isDemo={isDemo} />

        <DoorSetupChecklist event={event} theme={theme} />
      </div>
    </main>
  );
}
