"use client";
/**
 * Door code submission (QR + typed code, offline queueing).
 *
 * Transform4 D2/D3 — the zaffa rush:
 * - D2 busy stale closure: the camera loop holds the submitCode it
 *   was started with, whose `busy` was frozen false, so rapid family
 *   scans raced and a slow first POST resolving last overwrote the
 *   second guest's card. Now a ref-held sequence token decides: a
 *   new (different) code supersedes the in-flight one, and only the
 *   LATEST submission may set result/notice/queued/busy or buzz.
 *   The same code already in flight is a duplicate decode — dropped
 *   (a SET of in-flight codes, not just the latest: A→B→A while A
 *   is still in flight must not re-POST A under a fresh operationId
 *   and buzz a false already-entered). An invalid-format code is
 *   also the latest action: it claims the card so an in-flight
 *   result cannot overwrite its notice. Manual check-in claims the
 *   same token (claimDoorCard, via ctx).
 *   A superseded scan is never lost: its POST still lands, and on
 *   network failure it still queues AND syncs at once (below) —
 *   only the card is latest-wins, never the entry.
 * - D3 one operationId per scan, minted once: the online POST and
 *   the offline queue entry carry the SAME id, and a hung POST
 *   aborts at ~8s into that queue. If the aborted POST had in fact
 *   landed, server dedup acks the replay as a duplicate — the scan
 *   is counted once, never twice, never lost.
 */
import { useRef } from "react";
import { canonicalEntryCode } from "@/lib/entry-code";
import { formatEventTime } from "@/lib/i18n-client";
import { queueCheckIn } from "@/lib/checkin-queue";
import { newOperationId } from "@/lib/operation-id";
import { doorCredentialHeaders, doorPinHeaders, storedDoorCredential, type DoorGuest, type DoorScanResult } from "@/lib/shared/door-types";
import { DOOR_POST_TIMEOUT_MS, vibrateDoorResult, vibrateDoorVerdict } from "./door-feedback";
import type { DoorCtx } from "./door-ctx";

/** Hung-POST ceiling before the scan queues offline (D3). */
export const DOOR_SUBMIT_TIMEOUT_MS = DOOR_POST_TIMEOUT_MS;

export function useDoorSubmit(ctx: DoorCtx) {
  const { eventId, dict, lang, pin, setPin, setUnlocked, setPinError, setCode,
    setBusy, setResult, setQueuedCode, setNotice, setCameraError,
    setQueuedGuest, refreshPending, refreshStillOutside, sync, doorSection,
    hallSections } = ctx;
  // D2: refs, not render state — the camera's captured submitCode
  // and this render's submitCode share the same token truth.
  const submitSeqRef = useRef(0);
  // In-flight codes -> their claim check (identity = ownership).
  const inFlightRef = useRef(new Map<string, () => boolean>());
  const claimDoorCard = () => {
    const seq = ++submitSeqRef.current;
    return () => seq === submitSeqRef.current;
  };
async function enrichResult(
  base: { guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean },
  signal?: AbortSignal,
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
    const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
      cache: "no-store", signal,
      headers: { ...doorCredentialHeaders(eventId), ...doorPinHeaders(pin) },
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const g = (Array.isArray(data?.guests)
      ? data.guests as DoorGuest[] : undefined)?.[0];
    if (!g || typeof g.guestName !== "string") return fallback;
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
 * never a scan.
 */
async function submitCode(rawCode: string, via: "qr" | "typed-code" = "typed-code") {
  if (!rawCode.trim()) return;
  // REC-4A: one canonical form for dedup, POST and queue — a typed
  // variant (missing dashes, Arabic-Indic digits, lower case) is
  // the same code, not a second in-flight scan under a fresh
  // operation id that buzzes a false already-entered.
  const clean = canonicalEntryCode(rawCode);
  if (clean && inFlightRef.current.has(clean)) return; // duplicate decode, any position
  if (!clean) {
    // The invalid code is the latest action: claim the card so an
    // in-flight result cannot overwrite this notice, and release
    // busy — the superseded scan's finally no longer clears it.
    claimDoorCard();
    setBusy(false);
    vibrateDoorVerdict("not-admitted");
    setNotice({
      title: dict.invalidCodeTitle,
      reason: dict.invalidCodeWhy,
      action: dict.invalidCodeNext,
    });
    return;
  }
  const isLatest = claimDoorCard();
  inFlightRef.current.set(clean, isLatest);
  // D3: minted once, shared by POST + any queue entry.
  const operationId = newOperationId();
  setBusy(true);
  setNotice(null);
  setResult(null);
  setQueuedCode(null);
  setQueuedGuest(null);
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), DOOR_SUBMIT_TIMEOUT_MS);
  try {
    const res = await fetch("/api/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...doorCredentialHeaders(eventId) },
      signal: abort.signal,
      body: JSON.stringify({
        operationId,
        code: clean,
        method: via,
        scannedAt: new Date().toISOString(),
        deviceLabel: "door",
        eventId,
        ...(pin ? { pin } : {}),
        ...(doorSection ? { sectionId: doorSection } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && (typeof data.guestName !== "string" || !data.guestName ||
        typeof data.enteredAt !== "string")) {
      // Malformed 200: queue under the same operation id (catch
      // below) — never an admitted card with no name, code cleared.
      throw new Error("checkin shape");
    }
    if (!res.ok) {
      if (!isLatest()) return; // superseded: the newer scan owns the card
      // 403 returns to the PIN gate (its own screen); every other
      // refusal is a not-admitted verdict and buzzes like one.
      if (res.status !== 403) vibrateDoorVerdict("not-admitted");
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
          next: "search",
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
        // Separated halls (REC-4A): three refusals, three
        // guidances — never collapse them into "other hall", which
        // sent unassigned guests away from the host and guests at
        // the right gate away from an unconfigured device. An
        // already-entered guest's original entry time rides along
        // (anti-passback), shown under whichever guidance applies.
        if (data.code === "WRONG_HALL") {
          const enteredLine = typeof data.enteredAt === "string" && data.enteredAt
            ? ` ${dict.alreadyEntered} — ${dict.enteredAt} ${formatEventTime(new Date(data.enteredAt), lang)}.`
            : "";
          if (data.hallDecision === "unassigned") {
            setNotice({
              title: dict.hallUnassignedTitle,
              reason: dict.hallUnassignedWhy + enteredLine,
              action: dict.hallUnassignedNext,
            });
            return;
          }
          if (data.hallDecision === "lane-required") {
            setNotice({
              title: dict.hallLaneTitle,
              reason: dict.hallLaneWhy + enteredLine,
              action: dict.hallLaneNext,
            });
            return;
          }
          // Wrong hall: name the correct hall when this device
          // knows both labels (names only — the other hall's gate
          // and note never ride a door payload).
          const correct = hallSections?.find((s) => s.id !== doorSection);
          const hallName = correct
            ? (lang === "ar" ? correct.labelAr : correct.labelEn)
            : null;
          setNotice(hallName ? {
            title: dict.wrongHallTitle,
            reason: dict.wrongHallNamedWhy.replace("{hall}", hallName) + enteredLine,
            action: dict.wrongHallNamedNext.replace("{hall}", hallName),
          } : {
            title: dict.wrongHallTitle,
            reason: dict.wrongHallWhy + enteredLine,
            action: dict.wrongHallNext,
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
    // Verdict first, enrich second: name/table/seat/time are
    // already proven by the scan response, so the door reads the
    // answer now — party/meal/VIP/access fill in when the lookup
    // lands, instead of the whole card waiting on a second round
    // trip in the zaffa queue. One buzz, at the verdict.
    const baseResult: DoorScanResult = {
      guestName: data.guestName,
      tableLabel: data.tableLabel ?? null,
      seatLabel: data.seatLabel ?? null,
      partySize: 1,
      meal: null,
      accessRequest: null,
      vip: false,
      enteredAt: data.enteredAt,
      alreadyEntered: data.alreadyEntered,
      isSample: false,
    };
    if (isLatest()) {
      setResult(baseResult);
      setNotice(null);
      vibrateDoorResult(baseResult.alreadyEntered);
      setCameraError(null);
      setCode("");
      setBusy(false);
    }
    void refreshStillOutside();
    const enriched = await enrichResult({
      guestId: data.guestId,
      guestName: data.guestName,
      tableLabel: data.tableLabel,
      seatLabel: data.seatLabel,
      enteredAt: data.enteredAt,
      alreadyEntered: data.alreadyEntered,
    }, abort.signal);
    if (!isLatest()) return; // a newer family member owns the card now
    setResult(enriched);
  } catch {
    // Offline, unreachable, or aborted at ~8s: queue it under the
    // SAME operationId, don't lose the scan. Even a superseded
    // scan queues — only the card is latest-wins, never the entry.
    queueCheckIn(clean, "door", eventId, pin || undefined, via, storedDoorCredential(eventId) || undefined, doorSection ?? undefined, operationId);
    refreshPending();
    if (isLatest()) {
      setQueuedCode(clean);
      vibrateDoorVerdict("queued");
    }
    // Sync on ANY queue, superseded or not: the entry must not sit
    // until the 15s poller just because a newer scan owns the card.
    void sync();
  } finally {
    window.clearTimeout(timer);
    if (inFlightRef.current.get(clean) === isLatest) inFlightRef.current.delete(clean);
    if (isLatest()) setBusy(false);
  }
}

  return { submitCode, claimDoorCard };
}
