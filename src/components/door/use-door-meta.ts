"use client";
/** Door meta + PIN gate + sync/poll callbacks. Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import { useCallback } from "react";
import { drainOutbox, outboxState } from "@/lib/checkin-queue";
import type { WalkinPolicy } from "@/lib/shared/door-rush";
import { captureDoorCredential, doorCredentialHeaders, doorPinHeaders, forgetDoorPin, rememberDoorPin, storedDoorCredential, storedDoorPin } from "@/lib/shared/door-types";
import type { DoorCtx } from "./door-ctx";

const isStillOutside = (data: unknown): data is {
  arrived: number; expected: number; stillOutside: unknown[];
  pendingApproval: unknown[]; arrivedRecent: number;
} => !!data && typeof data === "object" &&
  typeof (data as { arrived?: unknown }).arrived === "number" &&
  typeof (data as { expected?: unknown }).expected === "number" &&
  Array.isArray((data as { stillOutside?: unknown }).stillOutside) &&
  Array.isArray((data as { pendingApproval?: unknown }).pendingApproval) &&
  typeof (data as { arrivedRecent?: unknown }).arrivedRecent === "number";

export function useDoorMeta(ctx: DoorCtx) {
  const { eventId, dict, setEventName, setEventDate, setEventVenueId, setPinSet,
    mealOptions, setMealOptions, mealOptionsAr, setMealOptionsAr, doorMode,
    setDoorMode, walkinPolicy, setWalkinPolicy, setHallSections, setSyncReport, setScanOpen,
    setMetaError, setMetaLoading, pin, setPin, unlocked, setUnlocked, setPinError,
    setPinBusy, setProgress, setShowStillOutside, setNotice, setOutbox, expected, setDoorLocked } = ctx;
const refreshPending = useCallback(() => {
  setOutbox(outboxState());
}, []);

const refreshStillOutside = useCallback(async (): Promise<boolean> => {
  if (!eventId) return true;
  try {
    const qs = new URLSearchParams({ event: eventId });
    const res = await fetch(`/api/checkin/still-outside?${qs.toString()}`, {
      cache: "no-store",
      headers: { ...doorCredentialHeaders(eventId), ...doorPinHeaders(pin || storedDoorPin(eventId)) },
    });
    if (!res.ok) return false;
    const data: unknown = await res.json().catch(() => null);
    // Malformed 200: numbers stay stale (poller backs off) —
    // never undefined counts or a non-array list crash.
    if (!isStillOutside(data)) return false;
    setProgress({
      arrived: data.arrived,
      expected: data.expected,
      list: data.stillOutside as never,
      pendingApproval: data.pendingApproval as never,
      arrivedRecent: data.arrivedRecent,
    });
    return true;
  } catch {
    // Offline — the numbers stay stale, the scan still works;
    // the poller backs off instead of retrying every 3 s.
    return false;
  }
}, [eventId, pin]);

const sync = useCallback(async (): Promise<boolean> => {
  try {
    const res = await drainOutbox({ eventId, pin: storedDoorPin(eventId) || pin || undefined, doorCredential: storedDoorCredential(eventId) || undefined });
    if (res.accepted + res.duplicates + res.rejected > 0) {
      setSyncReport({ accepted: res.accepted, duplicates: res.duplicates, rejected: res.rejected, conflicts: res.conflicts });
    }
    if (res.accepted > 0 || res.rejected > 0 || res.duplicates > 0) {
      void refreshStillOutside();
    }
    // Maturity B: report drain failure so the poller backs off
    // (15 s -> 30 s cap) instead of a bare interval retrying a
    // dead venue network at full cadence forever. An empty queue
    // is success: drainOutbox makes no request then.
    return res.failed === 0;
  } catch {
    // Still offline — the queue stays (marked failed) and drains
    // on the next try. Nothing is deleted without a server ack.
    return false;
  } finally {
    refreshPending();
  }
}, [refreshPending, refreshStillOutside, eventId, pin]);

/** Validate a PIN candidate against the still-outside endpoint
 * (403 WRONG_PIN = wrong PIN; the PIN is never checked anywhere
 * else). On success the door is unlocked for this device. */
const tryPin = useCallback(
  async (candidate: string, silent: boolean): Promise<boolean> => {
    setPinBusy(true);
    setPinError(null);
    try {
      const qs = new URLSearchParams({ event: eventId });
      const res = await fetch(
        `/api/checkin/still-outside?${qs.toString()}`,
        { cache: "no-store", headers: { ...doorCredentialHeaders(eventId), ...doorPinHeaders(candidate) } },
      );
      if (res.status === 403) {
        forgetDoorPin(eventId);
        if (!silent) setPinError(dict.doorPinGateWrong);
        return false;
      }
      if (!res.ok) {
        if (!silent) {
          setNotice({
            title: dict.offlineTitle,
            reason: dict.offlineWhy,
            action: dict.offlineNext,
          });
        }
        return false;
      }
      const data: unknown = await res.json().catch(() => null);
      if (!isStillOutside(data)) {
        // PIN answer unreadable: do not unlock on it, do not
        // remember the PIN; the gate stays with offline words.
        if (!silent) {
          setNotice({
            title: dict.offlineTitle,
            reason: dict.offlineWhy,
            action: dict.offlineNext,
          });
        }
        return false;
      }
      setPin(candidate);
      setUnlocked(true);
      setProgress({
        arrived: data.arrived,
        expected: data.expected,
        list: data.stillOutside as never,
        pendingApproval: data.pendingApproval as never,
      });
      // Memory only (Transform3): a refresh re-asks the PIN.
      rememberDoorPin(eventId, candidate);
      return true;
    } catch {
      if (!silent) {
        setNotice({
          title: dict.offlineTitle,
          reason: dict.offlineWhy,
          action: dict.offlineNext,
        });
      }
      return false;
    } finally {
      setPinBusy(false);
    }
  },
  [eventId, dict],
);

const loadMeta = useCallback(async () => {
  setMetaLoading(true);
  setMetaError(false);
  try {
    const res = await fetch(
      `/api/events/${encodeURIComponent(eventId)}`,
      { cache: "no-store" },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.event?.name) throw new Error("No event");
    setEventName(data.event.name);
    setEventDate(data.event.date);
    setEventVenueId(data.event.venueId as string | null | undefined);
    setMealOptions(Array.isArray(data.event.mealOptions) ? data.event.mealOptions : []);
    setMealOptionsAr(Array.isArray(data.event.mealOptionsAr) ? data.event.mealOptionsAr : []);
    // Door mode, BEFORE unlocked (see the state comment): the
    // view never flashes the wrong order. Name-list opens with
    // the guest list expanded and the scan behind its disclosure;
    // QR mode opens with the scan primary, as today.
    const mode = data.event.doorMode === "name-list" ? "name-list" : "qr";
    setDoorMode(mode);
    setWalkinPolicy(
      data.event.walkinPolicy === "door-admits" || data.event.walkinPolicy === "closed"
        ? data.event.walkinPolicy : "host-decides",
    );
    setHallSections(Array.isArray(data.event.hallSections) ? data.event.hallSections : null);
    setScanOpen(mode !== "name-list");
    setShowStillOutside(mode === "name-list");
    const needsPin = data.doorPinSet === true;
    setPinSet(needsPin);
    // Security A: capture the door credential from the link
    // fragment; without one (and not the demo) the door stays
    // locked — the event id alone opens nothing.
    const credential = captureDoorCredential(eventId);
    const isDemo = eventId === "demo-meridian-labs-annual-dinner";
    if (!credential && !isDemo) {
      setDoorLocked(true);
      setUnlocked(false);
      return;
    }
    setDoorLocked(false);
    if (!needsPin) {
      setUnlocked(true);
    } else {
      // Memory only: a PIN entered earlier on this page re-opens
      // the door; a refresh asks again (named security tradeoff).
      const stored = storedDoorPin(eventId);
      if (stored) void tryPin(stored, true);
    }
  } catch {
    setMetaError(true);
  } finally {
    setMetaLoading(false);
  }
}, [eventId, tryPin]);

  return { refreshPending, refreshStillOutside, sync, tryPin, loadMeta };
}
