"use client";

/**
 * Dashboard state + actions (Wave 3 split of Dashboard.tsx).
 *
 * This hook owns EVERYTHING the old 634-line Dashboard.tsx owned
 * except the JSX: loading the event payload, the 3-second version
 * poll, the host gate state, the VIP selection, the swap picks, the
 * suggestions, and every action handler (settings patch, guest
 * actions, VIP assign, bulk assign, suggestion apply, swap). The
 * composer (Dashboard.tsx) only renders; a section never fetches.
 *
 * Moved verbatim — same endpoints, same bodies, same error mapping
 * (noticeForCode), same poll timing. No behaviour change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { getHostSecret, hostFetch } from "@/lib/host-client";
import { effectiveTheme } from "@/lib/types";
import type {
  Event,
  GuestView,
  SeatView,
  TableWithSeats,
  Venue,
  VenueTheme,
} from "@/lib/types";
import type { DashboardStats } from "./StatsSection";
import type { Suggestion } from "./SuggestionsSection";
import { noticeForCode } from "@/lib/error-ui";
import {
  deriveGuestLists,
  hostHref,
  type DashboardGuestLists,
} from "./dashboardDerived";

export interface DashboardData {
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

export interface DashboardState extends DashboardGuestLists {
  data: DashboardData | null;
  error: string | null;
  /** v2.4 (item 5): the host deleted this event — the event GET
   * answers 410 with the event name, and the page says so plainly. */
  deleted: { eventName: string } | null;
  /** The theme the host picked in Settings wins; otherwise the
   * venue's own theme. Null until the payload loads. */
  theme: VenueTheme | null;
  assignGuestId: string;
  selectedSeatId: string | null;
  /** The seat the host tapped on the map — selected, not assigned. */
  selectedSeat: SeatView | null;
  swapA: string;
  swapB: string;
  busy: boolean;
  reminded: Set<string>;
  suggestions: Suggestion[];
  /** v2.8 Wave 2: seat-pick requests waiting in the approval queue. */
  seatRequests: number;
  /** Inline error notice (NN/g: what happened, why, what to do
   * next) — shown under the header, next to the action that failed.
   * No alert(). */
  notice: { title: string; reason?: string; action?: string } | null;
  settingsHref: string;
  duplicateHref: string;
  load: () => Promise<void>;
  dismissNotice: () => void;
  refreshSuggestions: () => Promise<void>;
  patchSettings: (patch: Partial<Event>) => Promise<void>;
  guestAction: (guestId: string, action: string) => Promise<void>;
  onSeatClick: (seat: SeatView) => void;
  confirmVipAssign: () => Promise<void>;
  assignOne: (guestId: string, seatId: string) => Promise<boolean>;
  pickAssignGuest: (guestId: string) => void;
  applySuggestion: (s: Suggestion) => Promise<void>;
  doSwap: () => Promise<void>;
  setSwapA: (id: string) => void;
  setSwapB: (id: string) => void;
  cancelSeatSelection: () => void;
  handleSeatRequests: (n: number) => void;
}

export function useDashboard(eventId: string): DashboardState {
  const { dict } = useLang();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const lists = useMemo(
    () => deriveGuestLists(data?.guests ?? []),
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

  function onSeatClick(seat: SeatView) {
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

  // The theme the host picked in Settings wins; otherwise the venue's
  // own theme. Never venue.theme directly (see venues.ts).
  const theme = data
    ? effectiveTheme(data.event, data.venue, resolvedTheme === "dark")
    : null;
  const hostSecret = getHostSecret(eventId);
  // v2.5 (A12): Duplicate lives on EVERY event now, not only finished
  // ones (v1.4 gated it to finished — the host couldn't copy an
  // upcoming event to make next year's). The copy still starts from
  // this event's setup and the host must set a new name + date.
  const settingsHref = data
    ? hostHref(`/events/${data.event.id}/settings`, hostSecret)
    : "";
  const duplicateHref = data
    ? hostHref(`/events/${data.event.id}/duplicate`, hostSecret)
    : "";
  const selectedSeat = data
    ? (data.seats.find((s) => s.id === selectedSeatId) ?? null)
    : null;

  return {
    ...lists,
    data,
    error,
    deleted,
    theme,
    assignGuestId,
    selectedSeatId,
    selectedSeat,
    swapA,
    swapB,
    busy,
    reminded,
    suggestions,
    seatRequests,
    notice,
    settingsHref,
    duplicateHref,
    load,
    dismissNotice: () => setNotice(null),
    refreshSuggestions,
    patchSettings,
    guestAction,
    onSeatClick,
    confirmVipAssign,
    assignOne,
    pickAssignGuest,
    applySuggestion,
    doSwap,
    setSwapA,
    setSwapB,
    cancelSeatSelection: () => setSelectedSeatId(null),
    handleSeatRequests,
  };
}
