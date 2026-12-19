"use client";
/** Door code submission (QR + typed code, offline queueing). Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import { isEntryCodeFormat } from "@/lib/entry-code";
import { queueCheckIn } from "@/lib/checkin-queue";
import { newOperationId } from "@/lib/operation-id";
import { doorCredentialHeaders, storedDoorCredential, type DoorGuest, type DoorScanResult } from "@/lib/shared/door-types";
import type { DoorCtx } from "./door-ctx";

export function useDoorSubmit(ctx: DoorCtx) {
  const { eventId, dict, online, pin, setPin, setUnlocked, setPinError, code, setCode,
    busy, setBusy, result, setResult, setQueuedCode, setNotice, setCameraError,
    setQueuedGuest, refreshPending, refreshStillOutside, sync, doorSection } = ctx;
async function enrichResult(
  base: { guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean },
): Promise<DoorScanResult> {
  const fallback: DoorScanResult = {
    guestName: base.guestName,
    tableLabel: base.tableLabel,
    seatLabel: base.seatLabel,
    partySize: 1,
    meal: null,
    accessRequest: null,
    vip: false,
    enteredAt: base.enteredAt,
    alreadyEntered: base.alreadyEntered,
    // Living Demo: the lookup failed, so the flag is unknown —
    // false, never guessed. The still-outside row carries it when
    // the lookup succeeds below.
    isSample: false,
  };
  try {
    const qs = new URLSearchParams({
      event: eventId,
      guestId: base.guestId,
    });
    if (pin) qs.set("pin", pin);
    const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
      cache: "no-store", headers: doorCredentialHeaders(eventId),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const g = (data?.guests as DoorGuest[] | undefined)?.[0];
    if (!g) return fallback;
    return {
      guestName: g.guestName,
      tableLabel: g.tableLabel ?? base.tableLabel,
      seatLabel: g.seatLabel ?? base.seatLabel,
      partySize: g.partySize,
      meal: g.meal,
      accessRequest: g.accessRequest,
      vip: g.vip,
      enteredAt: base.enteredAt,
      alreadyEntered: base.alreadyEntered,
      isSample: g.isSample,
    };
  } catch {
    return fallback;
  }
}

/**
 * Submit a code — from the camera scan (via 'qr') or typed by hand
 * (via 'typed-code'). The method rides with the entry (design §5):
 * a typed code queued offline is still a typed code when it syncs,
 * never a scan. A timeout is NOT offline — the request may have
 * landed server-side, so it must never be queued for a second
 * attempt; a real network failure still queues, as before.
 */
async function submitCode(rawCode: string, via: "qr" | "typed-code" = "typed-code") {
  const clean = rawCode.trim().toUpperCase();
  if (!clean || busy) return;
  if (!isEntryCodeFormat(clean)) {
    setNotice({
      title: dict.invalidCodeTitle,
      reason: dict.invalidCodeWhy,
      action: dict.invalidCodeNext,
    });
    return;
  }
  setBusy(true);
  setNotice(null);
  setResult(null);
  setQueuedCode(null);
  setQueuedGuest(null);
  try {
    const res = await fetch("/api/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredentialHeaders(eventId) },
      body: JSON.stringify({
        operationId: newOperationId(),
        code: clean,
        method: via,
        scannedAt: new Date().toISOString(),
        deviceLabel: "door",
        eventId,
        ...(pin ? { pin } : {}),
        ...(doorSection ? { sectionId: doorSection } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 400) {
        setNotice({
          title: dict.invalidCodeTitle,
          reason: dict.invalidCodeWhy,
          action: dict.invalidCodeNext,
        });
        return;
      }
      if (res.status === 403) {
        // The stored PIN stopped working — back to the gate.
        setUnlocked(false);
        setPin("");
        setPinError(dict.doorPinGateWrong);
        return;
      }
      if (res.status === 404) {
        setNotice({
          title: dict.unknownCodeTitle,
          reason: dict.unknownCodeWhy,
          action: dict.doorUnknownCodeNext,
        });
        return;
      }
      if (res.status === 409) {
        if (data.code === "CONFLICT") {
          setNotice({
            title: dict.conflictTitle,
            reason: dict.conflictWhy,
            action: dict.conflictNext,
          });
          return;
        }
        // C#10: an unapproved general-link guest is refused with
        // their own message — "waiting for host approval", not
        // the no-booking message. The code rides in the unified
        // { error, code } shape.
        if (data.code === "NOT_APPROVED") {
          setNotice({
            title: dict.waitingApprovalTitle,
            reason: dict.waitingApprovalWhy,
            action: dict.waitingApprovalNext,
          });
          return;
        }
        setNotice({
          title: dict.notConfirmedTitle,
          reason: dict.notConfirmedWhy,
          action: dict.notConfirmedNext,
        });
        return;
      }
      if (res.status === 429) {
        setNotice({
          title: dict.rateLimitedTitle,
          reason: dict.rateLimitedWhy,
          action: dict.rateLimitedNext,
        });
        return;
      }
      throw new Error(data.message ?? dict.unknownCode);
    }
    setResult(
      await enrichResult({
        guestId: data.guestId,
        guestName: data.guestName,
        tableLabel: data.tableLabel,
        seatLabel: data.seatLabel,
        enteredAt: data.enteredAt,
        alreadyEntered: data.alreadyEntered,
      }),
    );
    setCameraError(null);
    setCode("");
    void refreshStillOutside();
  } catch {
    // Offline or unreachable: queue it, don't lose the scan. The
    // result card says "Queued", never a silent success.
    queueCheckIn(clean, "door", eventId, pin || undefined, via, storedDoorCredential(eventId) || undefined, doorSection ?? undefined);
    refreshPending();
    setQueuedCode(clean);
    void sync();
  } finally {
    setBusy(false);
  }
}

/**
 * DF-78 — the offline local guest. The still-outside list is
 * already on this device (3 s poll while online), and its rows
 * now carry everything the detail shows (meal, VIP, group,
 * access flag — see StillOutsideRow). A still-outside guest is
 * still outside, so checkedInAt is null by construction.
 */
  return { submitCode };
}
