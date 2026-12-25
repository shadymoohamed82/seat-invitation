/**
 * Guest journey — the hold queue (feature-boundaries row 4C split of
 * useInviteFlow).
 *
 * A plain factory, no React state of its own: useInviteFlow owns the
 * queue/running refs and the pending/shaken seat state in its
 * original order and hands them in. The factory is called on every
 * render, exactly as the hook's inline function declarations were
 * recreated on every render, so closures capture the same render's
 * values and the serial queue (one tap at a time, in tap order)
 * behaves byte-for-byte as before. pumpHold / holdSeat /
 * releaseAndBack bodies are moved verbatim.
 */
import type { Dispatch, SetStateAction } from "react";
import { noticeForCode } from "@/lib/error-ui";
import type { Dict } from "@/lib/i18n-client";
import type { SeatView } from "@/lib/types";
import {
  countCoveredSeats,
  type InviteData,
  type InviteStep,
  type PendingRequest,
  type DeclinedRequest,
} from "@/lib/shared/invite-flow-logic";
import type { MapNotice } from "./HallStep";

export interface InviteHoldQueueDeps {
  token: string;
  dict: Dict;
  myHeld: SeatView[];
  load: () => Promise<void>;
  loadData: () => Promise<InviteData | null>;
  applyActionPayload: (invite: unknown) => Promise<InviteData | null>;
  setNotice: Dispatch<SetStateAction<MapNotice | null>>;
  setPendingRequest: Dispatch<SetStateAction<PendingRequest | null>>;
  setDeclinedRequest: Dispatch<SetStateAction<DeclinedRequest | null>>;
  setWaitingDismissed: Dispatch<SetStateAction<boolean>>;
  setStep: Dispatch<SetStateAction<InviteStep>>;
  setPendingSeatId: Dispatch<SetStateAction<string | null>>;
  setShakenSeatId: Dispatch<SetStateAction<string | null>>;
  pendingRequestRef: { current: string | null };
  holdQueueRef: { current: SeatView[] };
  holdRunningRef: { current: boolean };
  shakeTimerRef: { current: number | null };
}

export function createInviteHoldQueue(deps: InviteHoldQueueDeps) {
  const {
    token,
    dict,
    myHeld,
    load,
    loadData,
    applyActionPayload,
    setNotice,
    setPendingRequest,
    setDeclinedRequest,
    setWaitingDismissed,
    setStep,
    setPendingSeatId,
    setShakenSeatId,
    pendingRequestRef,
    holdQueueRef,
    holdRunningRef,
    shakeTimerRef,
  } = deps;

  async function pumpHold() {
    if (holdRunningRef.current) return;
    const seat = holdQueueRef.current.shift();
    if (!seat) return;
    holdRunningRef.current = true;
    setPendingSeatId(seat.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatId: seat.id }),
      });
      const d = await res.json();
      if (!res.ok) {
        // L-05: the lost race — the seat shakes once and the notice
        // names the next step (noticeForCode already maps
        // SEAT_UNAVAILABLE to "that seat was just taken"). The
        // shake clears after the animation so a later tap on the
        // same seat can shake again.
        if (d.code === "SEAT_UNAVAILABLE") {
          setShakenSeatId(seat.id);
          if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
          shakeTimerRef.current = window.setTimeout(() => setShakenSeatId(null), 600);
        }
        setNotice({
          ...noticeForCode(dict, d.code, res.status),
          code: d.code,
          ...(d.code === "SEAT_UNAVAILABLE" ? { takenSeatId: seat.id } : {}),
        });
        await loadData();
        return;
      }
      // v2.8 Wave 2 (§c.3): 202 HOLD_PENDING — the pick waits for the
      // host. This used to do nothing visible: the guest got no
      // feedback at all. Now the waiting screen shows instead of the
      // map (the soft-held seat does NOT count as a real hold — the
      // invite GET overlays it as HELD with no holder, so the count
      // below never mistakes it for one).
      if (res.status === 202 && d.code === "HOLD_PENDING" &&
          d.request && typeof d.request.id === "string" &&
          typeof d.request.tableLabel === "string" &&
          typeof d.request.seatLabel === "string") {
        const req = d.request as { id: string; tableLabel: string; seatLabel: string };
        setPendingRequest({ requestId: req.id, tableLabel: req.tableLabel, seatLabel: req.seatLabel });
        pendingRequestRef.current = req.id;
        setWaitingDismissed(false);
        setDeclinedRequest(null);
        // S-22: the 202 carries the fresh payload too — apply it
        // instead of the follow-up GET.
        await applyActionPayload(d.invite);
        return;
      }
      // S-22: the 200 carries the fresh payload — apply it instead
      // of the follow-up GET (one round trip saved per tap).
      const next = await applyActionPayload(d.invite);
      // v2.4 (item 1): a party of N holds N seats before confirming.
      // The old code jumped to the confirm step after the FIRST hold,
      // so a 2-seat guest was asked for 1 seat and booked 1. Now the
      // guest stays on the map until held + already-booked (a VIP's
      // reserved seats count — holdSeat counts them server-side too)
      // reaches the party size; only then does the confirm step open.
      // A 1-seat guest's flow is unchanged: one tap → confirm.
      // The count comes from the fresh payload, not a stale closure —
      // the queue processes one tap at a time, so the next tap sees
      // the new state.
      if (!next) return;
      const heldAfter = countCoveredSeats(next.seats, next.guest.id);
      if (heldAfter >= next.guest.partySize) {
        setStep("confirm");
      }
    } catch {
      // S-22 (keep-alive loss mode, S-21): the hold POST threw — no
      // response was received, so the hold may or may not have
      // committed. NEVER re-POST blindly (a second hold of a seat
      // the guest already holds is safe server-side since S-22, but
      // guessing is still wrong when the failure was elsewhere).
      // One idempotent GET reconciles: if the seat IS held, the
      // covered-count check below moves the guest on exactly as a
      // successful hold would; if the GET fails too, loadData shows
      // the load-failed screen and the guest stays on the map with
      // nothing half-done.
      const next = await loadData();
      if (!next) return;
      const heldAfter = countCoveredSeats(next.seats, next.guest.id);
      if (heldAfter >= next.guest.partySize) {
        setStep("confirm");
      }
    } finally {
      holdRunningRef.current = false;
      // L-05: the pending glow ends with this attempt — success or
      // failure. The next queued tap (if any) sets its own glow when
      // its pump starts, so the glow never lingers on a stale seat.
      setPendingSeatId((prev) => (prev === seat.id ? null : prev));
      pumpHold();
    }
  }

  function holdSeat(seat: SeatView) {
    holdQueueRef.current.push(seat);
    pumpHold();
  }

  async function releaseAndBack() {
    for (const seat of myHeld) {
      await fetch(`/api/invite/${token}/hold`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatId: seat.id }),
      });
    }
    await load();
    setStep("map");
  }

  return { holdSeat, releaseAndBack };
}
