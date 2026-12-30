"use client";

/**
 * Dashboard state + actions (Wave 3 split of Dashboard.tsx): this
 * hook owns everything except the JSX — payload load, the version
 * poll, host gate, VIP/swap picks, suggestions, every action
 * handler. The composer only renders; a section never fetches.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { getHostSecret, hostFetch } from "@/lib/host-client";
import { effectiveTheme, hasSeating } from "@/lib/types";
import type { Event, SeatView } from "@/lib/types";
import type { Suggestion } from "./SuggestionsSection";
import type { DashboardData, DashboardState } from "./dashboard-types";
export type { DashboardData, DashboardState } from "./dashboard-types";
import { noticeForCode } from "@/lib/error-ui";
import { phasePollBaseMs, startPoller } from "@/lib/shared/poll-schedule";
import { deriveGuestLists, hostHref } from "./dashboardDerived";

import {
  applySuggestionNotice,
  type ApplySeatAttempt,
} from "./apply-suggestion-notice";
export { applySuggestionNotice, type ApplySeatAttempt } from "./apply-suggestion-notice";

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
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // A reload is owed from the first failed load until one lands —
  // the tick retries it rather than trusting an advanced fingerprint.
  const reloadOwedRef = useRef(false);
  const load = useCallback(async (): Promise<boolean> => {
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) {
        // v2.4 (item 5): 410 means this event was already deleted —
        // the body carries the event name for the deleted screen.
        if (res.status === 410) {
          const body = await res.json().catch(() => null);
          reloadOwedRef.current = false;
          setDeleted({
            eventName:
              typeof body?.eventName === "string" ? body.eventName : "",
          });
          return true;
        }
        throw new Error(dict.loadFailedTitle);
      }
      const payload = await res.json().catch(() => null) as
        { event?: unknown; guests?: unknown; tables?: unknown; seats?: unknown } | null;
      if (!payload?.event || typeof payload.event !== "object" ||
          !Array.isArray(payload.guests) || !Array.isArray(payload.tables) ||
          !Array.isArray(payload.seats)) {
        // Malformed 200: known data stays, named stale/owed below
        // — never an empty dashboard reading as a fresh load.
        throw new Error(dict.loadFailedTitle);
      }
      setData(payload as never);
      setError(null);
      setDeleted(null);
      reloadOwedRef.current = false;
      // L-03: a good load is fresh data — the stale line clears.
      setLastUpdatedAt(Date.now());
      setPollStale(false);
      return true;
    } catch (err) {
      // v2.23 (F8): a load failure is not "something was saved" and
      // never a raw browser message ("Failed to fetch" in the middle
      // of the Arabic UI) — the load-failed title, with its WHY/NEXT
      // rendered by LoadErrorView. With data on screen the composer
      // hides that error, so also name it stale + owed: old counts
      // must never read as live.
      reloadOwedRef.current = true;
      setPollStale(true);
      setError(dict.loadFailedTitle);
      return false;
    }
  }, [eventId, dict.loadFailedTitle]);

  // Live updates, cheaply: this is the dashboard's ONLY poller
  // (S-17 — the approval queue refreshes off the same tick, whose
  // fingerprint carries the hold-request count). Poll the tiny
  // version fingerprint every 3 s, re-fetch the full payload ONLY
  // when it moves, pause while hidden. Phase-aware stop
  // (Inventory40, door Inventory39): urgent=true keeps 3 s far
  // ahead/day-of/through the night (no 30 s guest cadence while
  // managing), stops 12 h after start so a tab left on a finished
  // event stops paying 1200 requests/hour; initial load still
  // renders history, manual load/actions and pollStale/
  // lastUpdatedAt untouched, unknown date fails fast at 3 s.
  // eventDate dep restarts the poller on reschedule (fingerprint
  // refs persist); separate load effect = no double load when the
  // date arrives. Deleted (410) is terminal: no poller.
  const versionRef = useRef<string | null>(null);
  // Approval queue hears each fingerprint once, retries or not.
  const approvalSeenRef = useRef<string | null>(null);
  const eventDate = data?.event.date ?? null;
  useEffect(() => { void load(); }, [eventId, load]);
  useEffect(() => {
    if (deleted) return;
    const tick = async (): Promise<boolean> => {
      if (document.hidden) return true;
      try {
        const res = await fetch(`/api/events/${eventId}/version`, {
          cache: "no-store",
        });
        if (!res.ok) {
          // A refused version check proves nothing about freshness:
          // name the data stale and back off, exactly like offline
          // (before, this failed silently under "Updated just now").
          setPollStale(true);
          return false;
        }
        const body = await res.json().catch(() => null) as
          { version?: unknown } | null;
        const version = body?.version;
        if (typeof version !== "string") {
          setPollStale(true);
          return false;
        }
        if (version !== approvalSeenRef.current) {
          if (approvalSeenRef.current !== null) setApprovalRefresh((n) => n + 1);
          approvalSeenRef.current = version;
        }
        if (versionRef.current === null && !reloadOwedRef.current) {
          versionRef.current = version;
          return true;
        }
        if (version !== versionRef.current || reloadOwedRef.current) {
          // Commit the fingerprint only AFTER the reload lands —
          // committing first left failed reloads matching it forever,
          // stale data neither retried nor named.
          const landed = await load();
          if (landed) versionRef.current = version;
          return landed;
        }
        // Healthy tick, unchanged fingerprint, nothing owed: the
        // data is proven current, so an earlier stale flag clears.
        setPollStale(false);
        return true;
      } catch {
        // Offline: keep last data, mark stale (L-03).
        setPollStale(true);
        return false;
      }
    };
    const poller = startPoller(tick, { baseMs: () => phasePollBaseMs(eventDate, Date.now(), true) });
    return () => poller.stop(); // no overlap/jitter/backoff
  }, [eventId, load, eventDate, deleted]);

  const lists = useMemo(
    () => deriveGuestLists(data?.guests ?? []),
    [data],
  );
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  async function refreshSuggestions() {
    try {
      const res = await hostFetch(`/api/events/${eventId}/seating`, eventId);
      if (res.ok) {
        const data = await res.json().catch(() => null) as
          { suggestions?: unknown } | null;
        // Malformed 200 keeps the known suggestions; it never
        // clears them into "no suggestions" or crashes render.
        if (Array.isArray(data?.suggestions)) {
          setSuggestions(data.suggestions as Suggestion[]);
        }
      }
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
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.event || typeof d.event !== "object") {
        setSavedAt(null);
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
      } else {
        setNotice(null);
        setSavedAt(Date.now());
      }
      await load();
    } catch {
      // Offline / unreachable: nothing was saved — say so instead of
      // an unhandled rejection from the tap.
      setSavedAt(null);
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
      const d = await res.json().catch(() => ({}));
      const confirmed = action === "remind" ? d.reminded === true
        : !!(d.guest || d.removed === true || d.restored === true ||
             d.inviteSent === true || d.revoked === true);
      if (!res.ok || !confirmed) {
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
        return;
      }
      setNotice(null);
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
      const d = await res.json().catch(() => ({}));
      // The route returns the flat WalkInResult ({ outcome,
      // guestId, ... }) — validating a nested object it never sends
      // made every successful admit/decline read as a failure and
      // skip the reload (Recovery4-B1).
      if (!res.ok || (d.outcome !== "admitted" && d.outcome !== "closed") || d.guestId !== guestId) {
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
        return;
      }
      setNotice(null);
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
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.assigned !== true) {
        // Selection kept for the retry on a malformed 200 too.
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
      } else {
        setNotice(null);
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
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.assigned !== true) {
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
        return false;
      }
      setNotice(null);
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
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.assigned === true) {
          attempts.push({ label, ok: true });
          continue;
        }
        const code =
          typeof d?.code === "string" ? (d.code as string) : undefined;
        attempts.push({ label, ok: false, code, status: res.ok ? 0 : res.status });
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
    setNotice(notice);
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
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.swapped !== true) {
        setNotice(noticeForCode(dict, d.code, res.ok ? 0 : res.status));
      } else {
        setNotice(null);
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
    ? hostHref(`/events/${data.event.id}#settings-name`, hostSecret)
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
    savedAt,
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
