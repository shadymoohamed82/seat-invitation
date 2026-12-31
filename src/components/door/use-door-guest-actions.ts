"use client";
/** Door guest search, detail, manual check-in and walk-in recording. Manual check-in claims the shared latest-wins card token (claimDoorCard) so scan/manual races resolve like scan/scan ones. */
import { queueManualCheckIn, queueWalkIn } from "@/lib/checkin-queue";
import { DOOR_POST_TIMEOUT_MS, vibrateDoorResult, vibrateDoorVerdict } from "./door-feedback";
import { newOperationId } from "@/lib/operation-id";
import { doorCredentialHeaders, doorPinHeaders, storedDoorCredential, type DoorGuest, type StillOutsideRow } from "@/lib/shared/door-types";
import { useRef } from "react";
import type { DoorCtx } from "./door-ctx";
import { searchNamesFolded } from "@/lib/shared/guest-filter";

export function useDoorGuestActions(ctx: DoorCtx) {
  const { eventId, dict, online, pin, setPin, setUnlocked, setPinError, progress, code,
    setResult, notice, setNotice, query, setSearching, searched, setSearched,
    searchResults, setSearchResults, setSelected, manualBusy, setManualBusy,
    setManualArm, outbox, setQueuedGuest, arrivedList, finished, refreshPending,
    refreshStillOutside, sync, outsideParty, expected, doorSection,
    claimDoorCard, setBusy, setQueuedCode } = ctx;
  // One manual POST at a time, ref-held (manualBusy state can be a
  // stale closure, same lesson as the scan busy flag).
  const manualInFlightRef = useRef<(() => boolean) | null>(null);
  // Latest-wins for search/detail, same lesson as the scan card:
  // name-list typing debounces, but a slow earlier response must
  // never overwrite the newer query's results (or open the wrong
  // Sara after the door already tapped Mona).
  const searchSeqRef = useRef(0);
  const openSeqRef = useRef(0);
function doorGuestFromRow(row: StillOutsideRow): DoorGuest {
  return {
    guestId: row.guestId,
    guestName: row.guestName,
    tableLabel: row.tableLabel,
    seatLabel: row.seatLabel,
    partySize: row.partySize,
    status: row.status,
    meal: row.meal,
    accessRequest: row.accessRequest,
    vip: row.vip,
    checkedInAt: null,
    groupName: row.groupName,
    isSample: row.isSample,
  };
}

/** Find a guest in state already on this device — no network. */
function findLocalGuest(guestId: string): DoorGuest | null {
  const row = (progress?.list ?? []).find((g) => g.guestId === guestId);
  if (row) return doorGuestFromRow(row);
  const searched = searchResults.find((g) => g.guestId === guestId);
  if (searched) return searched;
  return arrivedList.find((g) => g.guestId === guestId) ?? null;
}

/**
 * DF-78 — offline search filters the already-fetched
 * still-outside list by name, no network fetch. An entry code
 * cannot match offline by design: codes never travel to (or rest
 * on) the door device, so a code query finds nothing locally —
 * the typed-code box is the offline route for codes.
 */
function searchLocal(q: string): DoorGuest[] {
  // Same folded search as online (name-system): offline spelling
  // variants and a one-edit typo find the guest; the human picks.
  return searchNamesFolded(progress?.list ?? [], q, (g) => g.guestName, {
    oneEdit: true,
  }).map(doorGuestFromRow);
}

async function searchGuests() {
  const q = query.trim();
  if (!q) return;
  const seq = ++searchSeqRef.current;
  const isLatestSearch = () => seq === searchSeqRef.current;
  setSearching(true);
  setSearched(true);
  setSelected(null);
  // DF-78: offline, search the local list directly — no fetch to
  // fail, the results appear as fast as typing them.
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    setSearchResults(searchLocal(q));
    setSearching(false);
    return;
  }
  try {
    const qs = new URLSearchParams({ event: eventId, q });
    const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
      cache: "no-store",
      headers: { ...doorCredentialHeaders(eventId), ...doorPinHeaders(pin) },
    });
    if (!isLatestSearch()) return;
    if (res.status === 403) {
      setUnlocked(false);
      setPin("");
      setPinError(dict.doorPinGateWrong);
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json().catch(() => null);
    if (!isLatestSearch()) return;
    // Malformed 200 is a failed search (local list / offline
    // notice below), never "no guest by that name".
    if (!Array.isArray(data?.guests)) throw new Error("search shape");
    setSearchResults(data.guests);
  } catch {
    if (!isLatestSearch()) return;
    // The network failed (flaky venue Wi-Fi, not just navigator
    // offline): the local list may still answer the name. Only
    // when it cannot do we show the offline notice, as today.
    const local = searchLocal(q);
    if (local.length > 0) {
      setSearchResults(local);
    } else {
      setNotice({
        title: dict.offlineTitle,
        reason: dict.offlineWhy,
        action: dict.offlineNext,
      });
    }
  } finally {
    if (isLatestSearch()) setSearching(false);
  }
}

async function openGuest(guestId: string) {
  const seq = ++openSeqRef.current;
  const isLatestOpen = () => seq === openSeqRef.current;
  // A new guest disarms any two-tap confirm from the last one —
  // the armed button names its guest, and must never survive a
  // switch to a different "Sara".
  setManualArm(null);
  // DF-78: offline, the refetch below fails and "the detail stays
  // closed" — and the manual check-in behind it is unreachable.
  // The still-outside list already holds this guest, so open the
  // detail from local state instead of refetching. Online the
  // refetch still runs, exactly as today.
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const local = findLocalGuest(guestId);
    if (local) {
      setSelected(local);
      return;
    }
    // Not in any local list (e.g. an arrived guest): there is
    // nothing to open offline — fall through to the fetch, which
    // fails and leaves the detail closed, as today.
  }
  try {
    const qs = new URLSearchParams({ event: eventId, guestId });
    const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
      cache: "no-store",
      headers: { ...doorCredentialHeaders(eventId), ...doorPinHeaders(pin) },
    });
    if (!isLatestOpen()) return;
    if (res.status === 403) {
      // PIN/credential no longer accepted — re-lock like search
      // does, never a silent dead tap.
      setUnlocked(false);
      setPin("");
      setPinError(dict.doorPinGateWrong);
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!isLatestOpen()) return;
    const g = (Array.isArray(data?.guests)
      ? data.guests as DoorGuest[] : undefined)?.[0];
    if (g && typeof g.guestId === "string" &&
        typeof g.guestName === "string") { setSelected(g); return; }
    throw new Error("guest detail shape");
  } catch {
    if (!isLatestOpen()) return;
    // The refetch failed after the online check (flaky Wi-Fi or
    // a server error): fall back to the local row instead of
    // leaving the detail closed. Without a local row, say so —
    // a tapped guest must never answer with silence.
    const local = findLocalGuest(guestId);
    if (local) setSelected(local);
    else setNotice({
      title: dict.offlineTitle,
      reason: dict.offlineWhy,
      action: dict.offlineNext,
    });
  }
}

/**
 * Manual check-in from guest detail — same idempotent endpoint
 * semantics as a scan, so a double tap cannot double-count.
 *
 * Two-tap (design §3.4) is enforced by the button, not here: the
 * caller arms first ("Check in Sara?") and only the armed tap
 * reaches this function. hostConfirmed (design §4 step 5) records
 * the entry as 'manual-host-confirmed': the door called the host,
 * who confirmed the guest by phone.
 *
 * Offline (design §4, offline note — the build-order gate): a
 * manual check-in attempted with no connection queues a guest-id
 * entry in the outbox (never the code) and shows "Queued", exactly
 * like a scan. A timeout is NOT offline — the request may have
 * landed, so it gets the retry notice and is never queued.
 */
async function manualCheckIn(
  guest: DoorGuest,
  opts?: { hostConfirmed?: boolean },
) {
  if (manualBusy || manualInFlightRef.current || finished) return;
  const hostConfirmed = opts?.hostConfirmed ?? false;
  // Claim the card like a scan: a manual check-in supersedes an
  // in-flight scan's card, and a later scan supersedes this one.
  // The entry itself is never lost either way (POST / queue below).
  const isLatest = claimDoorCard();
  manualInFlightRef.current = isLatest;
  setManualBusy(true);
  setManualArm(null);
  setNotice(null);
  setBusy(false); // a superseded scan's finally will not clear it
  setResult(null);
  setQueuedCode(null);
  setQueuedGuest(null);
  // D3 for manual too (Cohesion22): ONE operation id for the POST
  // and any offline queue entry, and the scan path's hung-POST
  // ceiling — a manual check-in on dead Wi-Fi queues in ~8s
  // instead of spinning while the queue behind the cousin grows.
  const operationId = newOperationId();
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), DOOR_POST_TIMEOUT_MS);
  try {
    const res = await fetch("/api/checkin/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredentialHeaders(eventId) },
      signal: abort.signal,
      body: JSON.stringify({
        operationId,
        eventId,
        guestId: guest.guestId,
        scannedAt: new Date().toISOString(),
        deviceLabel: "door",
        ...(hostConfirmed ? { hostConfirmed: true } : {}),
        ...(doorSection ? { sectionId: doorSection } : {}),
        ...(pin ? { pin } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && typeof data.enteredAt !== "string") {
      // Malformed 200: queue under the same operation id (the
      // catch below) instead of marking ARRIVED on no evidence.
      throw new Error("manual shape");
    }
    if (!res.ok) {
      if (!isLatest()) return; // superseded: the newer action owns the card
      if (res.status !== 403) vibrateDoorVerdict("not-admitted");
      if (res.status === 403) {
        setUnlocked(false);
        setPin("");
        setPinError(dict.doorPinGateWrong);
        return;
      }
      if (res.status === 409 && data.code === "EVENT_FINISHED") {
        setNotice({
          title: dict.doorFinishedTitle,
          reason: dict.doorFinishedWhy,
        });
        return;
      }
      if (res.status === 409 && data.code === "CONFLICT") {
        setNotice({
          title: dict.conflictTitle,
          reason: dict.conflictWhy,
          action: dict.conflictNext,
        });
        return;
      }
      if (res.status === 409 && data.code === "NOT_APPROVED") {
        // C#10: the manual name-list path refuses an unapproved
        // guest with the same "waiting for host approval" the
        // scan path shows — the host called them by name, so the
        // refusal must name the reason, not the booking.
        setNotice({
          title: dict.waitingApprovalTitle,
          reason: dict.waitingApprovalWhy,
          action: dict.waitingApprovalNext,
        });
        return;
      }
      if (res.status === 409 && data.code === "WRONG_HALL") {
        setNotice({
          title: dict.wrongHallTitle,
          reason: dict.wrongHallWhy,
          action: dict.wrongHallNext,
        });
        return;
      }
      if (res.status === 409) {
        setNotice({
          title: dict.notConfirmedTitle,
          reason: dict.notConfirmedWhy,
          action: dict.notConfirmedNext,
        });
        return;
      }
      if (res.status === 404) {
        setNotice({
          title: dict.unknownCodeTitle,
          reason: dict.unknownCodeWhy,
          action: dict.doorUnknownCodeNext,
          next: "search",
        });
        return;
      }
      throw new Error(data.message ?? dict.unknownCode);
    }
    const updated: DoorGuest = {
      ...guest,
      status: "ARRIVED",
      checkedInAt: data.enteredAt,
    };
    setSearchResults((prev) =>
      prev.map((g) => (g.guestId === guest.guestId ? updated : g)),
    );
    void refreshStillOutside();
    if (!isLatest()) return; // entry landed; a newer action owns the card
    setSelected(updated);
    setQueuedGuest(null);
    setResult({
      guestName: guest.guestName,
      tableLabel: guest.tableLabel,
      seatLabel: guest.seatLabel,
      partySize: guest.partySize,
      meal: guest.meal,
      accessRequest: guest.accessRequest,
      vip: guest.vip,
      enteredAt: data.enteredAt,
      alreadyEntered: data.alreadyEntered,
      isSample: guest.isSample,
    });
    vibrateDoorResult(Boolean(data.alreadyEntered));
  } catch {
    // Offline or unreachable: queue the guest id (never the code)
    // and show "Queued" for this guest — the outbox drains when
    // connectivity returns, with the same operation-id idempotency
    // as a scan, so a later retry cannot double-count.
    queueManualCheckIn(guest.guestId, {
      operationId,
      deviceLabel: "door",
      eventId,
      pin: pin || undefined,
      doorCredential: storedDoorCredential(eventId) || undefined,
      hostConfirmed,
      sectionId: doorSection ?? undefined,
    });
    refreshPending();
    void sync();
    if (!isLatest()) return; // queued + syncing; card belongs to the newer action
    vibrateDoorVerdict("queued");
    setQueuedGuest({
      guestName: guest.guestName,
      tableLabel: guest.tableLabel,
      seatLabel: guest.seatLabel,
      isSample: guest.isSample,
    });
    setResult(null);
    // P1-F: close the detail — the queued verdict is the state now;
    // a live gold check-in under it invites a duplicate queue entry.
    setSelected(null);
  } finally {
    window.clearTimeout(timer);
    if (manualInFlightRef.current === isLatest) {
      manualInFlightRef.current = null;
      setManualBusy(false);
    }
  }
}

async function recordWalkInAtDoor(name: string, partySize: number, sectionId?: "men" | "women"): Promise<string> {
  // Same D3 rule as scan/manual: one id POST -> queue, hung POST
  // aborts into the queue — never a duplicate walk-in party.
  const operationId = newOperationId();
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), DOOR_POST_TIMEOUT_MS);
  try {
    const res = await fetch("/api/checkin/walkin", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredentialHeaders(eventId) },
      signal: abort.signal,
      body: JSON.stringify({
        operationId, eventId, name, partySize,
        scannedAt: new Date().toISOString(), ...(pin ? { pin } : {}),
        // E11: explicit choice, else this gate's lane.
        ...((sectionId ?? doorSection) ? { sectionId: sectionId ?? doorSection } : {}),
      }),
    });
    if (res.status === 409) return dict.conflictWhy;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const w = await res.json().catch(() => null);
    if (!w || !["admitted", "pending", "closed"].includes(w.outcome)) {
      // Malformed 200: queue the walk-in (catch below) instead
      // of telling the door "pending" for a party never recorded.
      throw new Error("walkin shape");
    }
    void refreshStillOutside();
    if (w.outcome === "admitted") return dict.rushWalkInAdmitted;
    if (w.outcome === "closed") return dict.rushWalkInClosed;
    return w.reason === "capacity" ? dict.rushWalkInCapacity : dict.rushWalkInPending;
  } catch {
    queueWalkIn(name, partySize, eventId, pin || undefined, storedDoorCredential(eventId) || undefined, sectionId ?? doorSection ?? undefined, operationId);
    refreshPending();
    vibrateDoorVerdict("queued");
    return dict.rushWalkInQueued;
  } finally {
    window.clearTimeout(timer);
  }
}

  return { searchGuests, openGuest, manualCheckIn, recordWalkInAtDoor };
}
