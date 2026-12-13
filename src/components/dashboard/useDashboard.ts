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
import { effectiveTheme, hasSeating } from "@/lib/types";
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
import type { Dict } from "@/lib/i18n-client";
import { noticeForCode, type ErrorNoticePayload } from "@/lib/error-ui";
import {
  deriveGuestLists,
  hostHref,
  type DashboardGuestLists,
} from "./dashboardDerived";

export interface DashboardData {
  event: Event;
  /**
   * Phase 3 (M2–M4 guard, §7.4): null/undefined for a no-hall event
   * — the GET route returns no venue row then. The theme fallback
   * (effectiveTheme, M1) already tolerates it; the hall map is gated
   * on it in Dashboard.tsx, and the header hides the venue line.
   */
  venue: Venue | null | undefined;
  tables: TableWithSeats[];
  seats: SeatView[];
  stats: DashboardStats | null;
  guests: GuestView[];
  /** True when this request carried a valid host secret. */
  host: boolean;
  /** Direction 3, stage 1 (D-AI7): "host" | "deputy" | null — the
   * dashboard hides the AI button unless this is "host". */
  callerRole?: "host" | "deputy" | null;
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
  /** Phase 3 (M5): seating exists exactly when the event has a
   * venue AND tables — the composer gates every seating section
   * on this one value. False until the payload loads. */
  seating: boolean;
  /** Phase 3 (M5): the event has at least one meal option. */
  hasMeals: boolean;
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
  /** S-17: increments whenever the 3 s version tick sees the
   * fingerprint move — the approval queue refreshes off this signal
   * instead of its own 3 s interval, so the dashboard polls once per
   * tick, not twice (see ApprovalQueue refreshSignal). */
  approvalRefresh: number;
  /** Inline error notice (NN/g: what happened, why, what to do
   * next) — shown under the header, next to the action that failed.
   * No alert(). */
  notice: { title: string; reason?: string; action?: string } | null;
  /**
   * L-03: when the last successful dashboard load landed, and
   * whether the 3 s poll has failed since — the stats section
   * shows "Updated just now" after a good poll and a quiet
   * "Showing data from …" line when the poll is stale, instead of
   * an error banner. Null until the first load lands.
   */
  lastUpdatedAt: number | null;
  pollStale: boolean;
  settingsHref: string;
  duplicateHref: string;
  load: () => Promise<void>;
  dismissNotice: () => void;
  refreshSuggestions: () => Promise<void>;
  patchSettings: (patch: Partial<Event>) => Promise<void>;
  guestAction: (guestId: string, action: string) => Promise<void>;
  walkinAction: (guestId: string, action: "admit" | "decline") => Promise<void>;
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

/**
 * One seat of an applied suggestion — what the assign call for that
 * seat actually did. The dashboard has no atomic bulk-assign API (the
 * assign endpoint seats one guest on one seat), so a suggestion is
 * applied seat by seat and the honest result is the per-seat list.
 */
export interface ApplySeatAttempt {
  /** Seat label as shown on the suggestion row, e.g. "T-01 · 3". */
  label: string;
  ok: boolean;
  /** Registry code from the failure body, when the server sent one. */
  code?: string;
  /** HTTP status of the attempt; 0 means the request never reached
   * the server (offline / unreachable). */
  status?: number;
}

/**
 * The notice for an applied suggestion — pure, so the UI error
 * behaviour is testable without a browser (see
 * tests/ui-error-behavior.test.ts).
 *
 * - Every seat applied → null: silent success, as before. Nothing
 *   is shown, because nothing failed.
 * - Nothing applied → the shared noticeForCode copy for the first
 *   failure, unchanged: the host gets WHAT / WHY / WHAT NEXT for the
 *   failure kind (taken seat, rate limit, host gate, …).
 * - Some applied, some failed → a PARTIAL notice, never a success:
 *   the title is still the shared copy for the failure kind, but the
 *   reason names the seats that WERE seated and the seats that were
 *   NOT, so the host never has to guess which half happened. The
 *   generic reason ("Nothing was saved") is deliberately NOT reused
 *   here — it would be false when seats were seated.
 *
 * Seat labels are venue data (numbers/labels), so they read the same
 * in both languages; every word comes from the dictionary, so the
 * language-purity rule holds. A dedicated partial-success dictionary
 * key would read better than reusing `bulkApplied` — that is a
 * follow-up for the i18n owner, not this fix.
 */
export function applySuggestionNotice(
  dict: Dict,
  attempts: ApplySeatAttempt[],
): ErrorNoticePayload | null {
  const failures = attempts.filter((a) => !a.ok);
  if (failures.length === 0) return null;
  const first = failures[0];
  const base = noticeForCode(dict, first.code, first.status ?? 0);
  const applied = attempts.filter((a) => a.ok).map((a) => a.label);
  if (applied.length === 0) return base;
  return {
    title: base.title,
    reason: `${dict.bulkApplied} ${applied.join(", ")} — ${failures.map((a) => a.label).join(", ")}`,
    action: base.action,
  };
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
  // S-17: the approval queue's refresh signal (see the version tick
  // below) — one 3 s poller per dashboard tab, not two.
  const [approvalRefresh, setApprovalRefresh] = useState(0);
  // L-03: the stale line's clock (see the interface comment).
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [pollStale, setPollStale] = useState(false);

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
      // L-03: a good load is fresh data — the stale line clears.
      setLastUpdatedAt(Date.now());
      setPollStale(false);
    } catch (err) {
      // v2.23 (F8): a load failure is not "something was saved" and
      // never a raw browser message ("Failed to fetch" in the middle
      // of the Arabic UI) — the load-failed title, with its WHY/NEXT
      // rendered by LoadErrorView.
      setError(dict.loadFailedTitle);
    }
  }, [eventId, dict.error]);

  // Live updates, cheaply: poll the tiny version fingerprint every 3s
  // and re-fetch the full payload ONLY when something actually changed.
  // (Before: the whole hall — ~50 KB — was re-downloaded and re-rendered
  // every 3s, which is what made the dashboard feel laggy.) Polling
  // pauses while the tab is hidden.
  // S-17: this is the dashboard's ONLY poller. The approval queue
  // refreshes off the same tick (approvalRefresh below): the
  // fingerprint now carries the hold-request count, so a new request,
  // an approval, or a denial moves it within one 3 s cycle.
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
          setApprovalRefresh((n) => n + 1);
          await load();
        }
      } catch {
        // Offline or unreachable — keep the last data, retry next tick.
        // L-03: the dashboard stays usable and the stats section
        // says the data is stale (with its time) instead of flashing
        // an error banner; the next good poll clears it via load().
        setPollStale(true);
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
    try {
      const res = await hostFetch(`/api/events/${eventId}/seating`, eventId);
      if (res.ok) setSuggestions((await res.json()).suggestions);
    } catch {
      // Offline / unreachable: the old suggestions stay on screen —
      // a failed background refresh is not a false success, and the
      // host can tap "Get suggestions" again. Never an unhandled
      // rejection from a tap.
    }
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
    } catch {
      // Offline / unreachable: nothing was saved — say so instead of
      // an unhandled rejection from the tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
    }
  }

  async function guestAction(guestId: string, action: string) {
    // The old code fired the PATCH and ignored the response — a 403
    // (lost host link), a 429, or an offline tap all looked like
    // success, and "remind" even ticked the reminded checkmark when
    // nothing was sent. Now a failed call shows the shared notice
    // and moves NO UI state: no reminded tick, no reload pretending
    // otherwise. Only a confirmed success updates anything.
    try {
      const res = await hostFetch(`/api/events/${eventId}/guests/${guestId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setNotice(noticeForCode(dict, d.code, res.status));
        return;
      }
      if (action === "remind") {
        setReminded((prev) => new Set(prev).add(guestId));
      }
      await load();
    } catch {
      // Offline / unreachable: nothing happened on the server, so
      // nothing moves on the screen either — say so, generically.
      setNotice(noticeForCode(dict, undefined, 0));
    }
  }

  async function walkinAction(guestId: string, action: "admit" | "decline") {
    try {
      const res = await hostFetch(`/api/events/${eventId}/walkins`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, guestId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setNotice(noticeForCode(dict, d.code, res.status));
        return;
      }
      await load();
    } catch {
      setNotice(noticeForCode(dict, undefined, 0));
    }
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
        const d = await res.json().catch(() => ({}));
        setNotice(noticeForCode(dict, d.code, res.status));
      } else {
        setAssignGuestId("");
        setSelectedSeatId(null);
        await load();
      }
    } catch {
      // Offline / unreachable: the seat was not reserved — say so
      // instead of an unhandled rejection, and keep the selection so
      // the host can retry the same tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
    }
  }

  // v2.6 (P1-2): one guest, one seat — the bulk seater's unit.
  // Returns false (and shows the reason) when the server refuses
  // — keep-apart, the accessible hold-back, a taken seat.
  async function assignOne(guestId: string, seatId: string): Promise<boolean> {
    try {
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
    } catch {
      // Offline / unreachable: nothing was assigned — false, plus
      // the shared generic notice, so BulkSeating's "refused" line
      // and the dashboard notice agree instead of crashing the tap.
      setNotice(noticeForCode(dict, undefined, 0));
      return false;
    }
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
    // The assign endpoint seats ONE guest on ONE seat — there is no
    // atomic bulk call — so a suggestion is applied seat by seat and
    // EVERY response is checked. The old code fired the calls and
    // ignored res.ok, so a seat taken a second earlier left a partial
    // result with no feedback at all. Now the per-seat outcomes are
    // collected and the host is told honestly which seats were seated
    // and which were not (applySuggestionNotice) — never a silent
    // partial, never a success when the API failed.
    const attempts: ApplySeatAttempt[] = [];
    for (let i = 0; i < s.seatLabels.length; i++) {
      const label = s.seatLabels[i];
      const seat = table.seats.find((x) => x.label === label);
      if (!seat) continue;
      try {
        const res = await hostFetch(`/api/events/${eventId}/assign`, eventId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guestId: s.guestId, seatId: seat.id }),
        });
        if (res.ok) {
          attempts.push({ label, ok: true });
          continue;
        }
        const d = await res.json().catch(() => ({}));
        const code =
          typeof d?.code === "string" ? (d.code as string) : undefined;
        attempts.push({ label, ok: false, code, status: res.status });
        // A rate limit means every further call fails the same way —
        // stop firing and report the rest as not seated, instead of
        // hammering the bucket and hiding the pile-up.
        if (res.status === 429) {
          for (let j = i + 1; j < s.seatLabels.length; j++) {
            const rest = table.seats.find((x) => x.label === s.seatLabels[j]);
            if (rest)
              attempts.push({
                label: s.seatLabels[j],
                ok: false,
                code: "RATE_LIMITED",
                status: 429,
              });
          }
          break;
        }
      } catch {
        // Offline / unreachable mid-loop: the seats already applied
        // stay applied, the rest never happened — record this seat as
        // failed (status 0) and stop, so the notice says so instead
        // of pretending the suggestion applied.
        attempts.push({ label, ok: false, status: 0 });
        break;
      }
    }
    const notice = applySuggestionNotice(dict, attempts);
    if (notice) setNotice(notice);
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
        const d = await res.json().catch(() => ({}));
        setNotice(noticeForCode(dict, d.code, res.status));
      } else {
        await load();
      }
    } catch {
      // Offline / unreachable: no swap happened — say so instead of
      // an unhandled rejection from the tap.
      setNotice(noticeForCode(dict, undefined, 0));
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
  // Phase 3 (M5): seating exists exactly when the event has a venue
  // AND tables — the composer gates every seating section on this one
  // value, so a hall with seating off hides them exactly like a
  // no-hall event does. Seated events are untouched (true for them).
  const seating = data ? hasSeating(data.event, data.tables) : false;
  const hasMeals = data ? data.event.mealOptions.length > 0 : false;

  return {
    ...lists,
    data,
    error,
    deleted,
    theme,
    seating,
    hasMeals,
    assignGuestId,
    selectedSeatId,
    selectedSeat,
    swapA,
    swapB,
    busy,
    reminded,
    suggestions,
    seatRequests,
    approvalRefresh,
    notice,
    lastUpdatedAt,
    pollStale,
    settingsHref,
    duplicateHref,
    load,
    dismissNotice: () => setNotice(null),
    refreshSuggestions,
    patchSettings,
    guestAction,
    walkinAction,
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
