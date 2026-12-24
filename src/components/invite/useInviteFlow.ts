"use client";

/**
 * Guest journey — the orchestrator hook (Wave 3 split of InviteFlow).
 *
 * This hook owns EVERYTHING InviteFlow.tsx used to own inline: loading
 * the invitation payload, the 3-second version poll, the hold queue,
 * the hold/confirm/decline/rejoin/change actions, and which step is
 * showing. It renders nothing. The thin InviteFlow.tsx calls it once
 * and composes the step components under ./invite/ from what it
 * returns; a step never fetches, it receives data + callbacks as props.
 *
 * The approved journey, in order: invitation → hall twin → confirm +
 * meal → QR entry card. A VIP/assigned guest skips the map: their seat
 * is reserved, they only confirm + choose a meal.
 *
 * Pure decisions (request reconciliation, step derivation, coverage
 * counts) live in @/lib/shared/invite-flow-logic and are unit-tested; this file
 * only wires them to React state, exactly as the old inline code did.
 *
 * Row 4C split by concern, state + hook order unchanged here:
 * ./invite-load (apply payload / GET / action payload / 3s poll tick),
 * ./invite-hold-queue (serial hold queue), ./invite-actions
 * (confirm/decline/rejoin/change). Those are plain helpers/factories
 * with no state of their own; this hook owns every useState/useRef/
 * useCallback/useEffect in its original order and the public API
 * InviteFlow consumes is unchanged.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { effectiveTheme, hasSeating } from "@/lib/types";
import { seatDisplayLabel } from "@/lib/i18n-client";
import type { SeatView, VenueTheme } from "@/lib/types";
import type { MapNotice } from "./HallStep";
import {
  seatsOfGuest,
  type DeclinedRequest,
  type InviteData,
  type InviteStep,
  type PendingRequest,
} from "@/lib/shared/invite-flow-logic";
import {
  applyInviteActionPayload,
  applyInvitePayload,
  loadInviteData,
  pollInviteVersion,
} from "./invite-load";
import { createInviteHoldQueue } from "./invite-hold-queue";
import { phasePollBaseMs, startPoller } from "@/lib/shared/poll-schedule";
import { createInviteActions } from "./invite-actions";

export type { InviteData, InviteStep, PendingRequest, DeclinedRequest };

export function useInviteFlow({ token }: { token: string }) {
  const { dict, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<InviteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // v2.4 (item 5): the host deleted this event — the invite GET
  // answers 410 with the event name, and this screen says so plainly.
  const [deleted, setDeleted] = useState<{ eventName: string } | null>(null);
  // Lifecycle (L3+L2): the server closed the guest view itself
  // (410 LINK_CLOSED, enforce mode) — calm closed screen, never
  // the deleted screen. Unreachable while the flag is off.
  const [linkClosed, setLinkClosed] = useState(false);
  const [step, setStep] = useState<InviteStep>("invite");
  const [meal, setMeal] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // v2.5 (A4): the host's custom questions, answered at confirmation.
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // v2.6 (P0-4): the structured access request, chosen at confirm.
  const [accessRequest, setAccessRequest] = useState<"entrance" | "step-free" | null>(null);
  // v2.6 (P0-3): the post-confirm change — new seats picked on the
  // map, then a meal, then one atomic change call. After the numbers
  // deadline the server refuses with FROZEN and a reason.
  const [changeSeats, setChangeSeats] = useState<SeatView[]>([]);
  const [changeMeal, setChangeMeal] = useState<string | null>(null);
  const [changeDone, setChangeDone] = useState<string | null>(null);
  // v2.5 (A2): how many of the party are actually coming, when fewer
  // seats are held than the invitation covers. null = the full party.
  const [partyComing, setPartyComing] = useState<number | null>(null);
  // v2.5 (B): "Can't make it" asks first — the first tap arms the
  // confirm, the second declines. No more accidental declines.
  const [declineArmed, setDeclineArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  // Cohesion22: QR generation can fail (chunk load on venue Wi-Fi).
  // The ticket must say so by ending the skeleton — the typed entry
  // code below is the fallback the door can always use.
  const [qrFailed, setQrFailed] = useState(false);
  // Inline error notice (NN/g: what happened, why, what to do next) —
  // shown next to the action that failed, never an alert() popup.
  // v2.8 Wave 2: the shared helper (src/lib/error-ui.ts) replaces the
  // local noticeFor — one mapping from API code to copy, everywhere.
  const [notice, setNotice] = useState<MapNotice | null>(null);
  // v2.8 Wave 2 (control dial §c.3): the guest's own pending seat
  // request, while it waits for the host. The waiting screen renders
  // INSTEAD of the map; the request survives a reload because the
  // invite GET returns this guest's own requests (loadData rebuilds
  // it below). A decline is remembered separately, so the guest sees
  // the reason once, on the map, and picks another seat — the copy
  // never reads as a rejection of the guest.
  const [pendingRequest, setPendingRequest] = useState<PendingRequest | null>(null);
  const pendingRequestRef = useRef<string | null>(null);
  const [declinedRequest, setDeclinedRequest] = useState<DeclinedRequest | null>(null);
  // The guest tapped "back to map" on the waiting screen — show the
  // map (the request still waits; the seat shows held). A new pick
  // clears this and shows the new wait.
  const [waitingDismissed, setWaitingDismissed] = useState(false);
  // v2.8 Wave 2 (§e.1): "Find my table" — the entry card opens the
  // map zoomed to the guest's table.
  const [findMyTableLabel, setFindMyTableLabel] = useState<string | null>(null);

  // v2.5 (B): the host removed this guest — their link answers 410
  // with the guest + event names, and this screen says so plainly,
  // exactly like a deleted event. Never "Something went wrong".
  const [removed, setRemoved] = useState<{ eventName: string; guestName: string } | null>(null);
  // v2.5 (B): a wrong invite link / nonexistent event — its own
  // screen, not the generic error. "The link may be mistyped,
  // revoked by the host, or expired."
  const [invalidLink, setInvalidLink] = useState(false);

  // loadData needs the current step to decide whether to leave the
  // waiting room, but the step state itself must not re-create
  // loadData (the poll effect depends on it — a new loadData every
  // step change would restart the interval). A ref mirrors the step;
  // it always holds the last rendered step, which is what the old
  // functional updater `setStep((s) => ...)` read.
  const stepRef = useRef<InviteStep>("invite");
  // HN1: one link-opened beacon per mount (host-only "link opened",
  // never "read"; server throttles repeats). Fire-and-forget.
  useEffect(() => {
    void fetch(`/api/invite/${token}/opened`, { method: "POST" }).catch(() => {});
  }, [token]);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // S-22: the poller refs live here (above applyPayload) so applying
  // a payload can sync them — a payload carries its fingerprint, and
  // the next 3 s tick must see no change after an action just
  // delivered the fresh hall.
  const versionRef = useRef<string | null>(null);
  // Cost card 3: event date for phase-aware polling, synced on apply.
  const eventDateRef = useRef<string | null>(null);
  const statusRef = useRef<string | null>(null);
  const requestsVersionRef = useRef<string | null>(null);

  // S-22: applying a payload to state (invite-load.ts) — shared by
  // loadData (the GET) and the hold/confirm actions.
  const applyPayload = useCallback(
    (next: InviteData): InviteData => {
      eventDateRef.current = next.event.date;
      return applyInvitePayload(
        {
          setData,
          setError,
          setDeleted,
          setRemoved,
          setInvalidLink,
          setPendingRequest,
          setDeclinedRequest,
          setStep,
          pendingRequestRef,
          stepRef,
          versionRef,
          statusRef,
          requestsVersionRef,
        },
        next,
      );
    },
    [],
  );

  const loadData = useCallback(
    (): Promise<InviteData | null> =>
      loadInviteData({
        token,
        dict,
        applyPayload,
        setRemoved,
        setDeleted,
        setLinkClosed,
        setInvalidLink,
        setError,
      }),
    [token, dict.error, applyPayload],
  );

  // S-22: apply an action response's payload when it carries one,
  // otherwise re-fetch the GET (invite-load.ts).
  const applyActionPayload = useCallback(
    (invite: unknown): Promise<InviteData | null> =>
      applyInviteActionPayload({ applyPayload, loadData }, invite),
    [applyPayload, loadData],
  );

  const load = useCallback(async () => {
    await loadData();
  }, [loadData]);

  useEffect(() => {
    load();
    // Live updates, cheaply: poll the tiny version fingerprint every 3s
    // and re-fetch the full payload ONLY when something actually changed
    // (another guest booking, a hold expiring, the host approving). The
    // full hall used to be re-downloaded and re-rendered every 3s.
    // v2.8 Wave 2: the requests fingerprint rides alongside — a
    // denial changes NO seat (so `version` does not move), but it
    // moves the requests fingerprint, so the waiting guest learns
    // approval AND denial within one 3s cycle.
    const tick = () =>
      pollInviteVersion({ token, load, versionRef, statusRef, requestsVersionRef });
    // Slice A: no overlapping ticks, jitter, failure backoff —
    // 300 open invitations must not arrive as one 100 req/s wave
    // against a struggling backend. Healthy cadence stays 3 s.
    // Cost card 3: phase-aware cadence — 30 s when the event is
    // >24 h away (300 open tabs: 100 -> 10 req/s), 3 s day-of/live
    // and while waiting on approval or picking seats, stopped 12 h
    // after start. Unknown date (before first load) stays 3 s.
    const poller = startPoller(tick, {
      baseMs: () =>
        phasePollBaseMs(
          eventDateRef.current,
          Date.now(),
          pendingRequestRef.current !== null ||
            stepRef.current === "map" ||
            stepRef.current === "confirm",
        ),
    });
    return () => poller.stop();
  }, [load, token]);

  const { held: myHeld, booked: myBooked } = useMemo(
    () => (data ? seatsOfGuest(data.seats, data.guest.id) : { held: [], booked: [] }),
    [data],
  );
  // Phase 3 (M3): does this event have seating? The journey collapses
  // for a seatless event — no map step, no hold, no shortfall, no
  // seat change. The single source of truth (hasSeating): a venue AND
  // tables; a no-hall event has neither.
  const hasSeats = data ? hasSeating(data.event, data.tables) : false;
  const myHeldIds = useMemo(() => new Set(myHeld.map((s) => s.id)), [myHeld]);
  const holdExpiresAt = myHeld[0]?.holdExpiresAt ?? null;

  // v2.8 Wave 2 (§c.3): the host approved — the request became a real
  // hold. Clear the wait and move to confirm once the party is
  // covered, exactly as an instant hold does. (The soft-held overlay
  // never lands in myHeld — its heldByGuestId is null — so this only
  // fires on a real approval.)
  useEffect(() => {
    if (!pendingRequest || myHeld.length === 0 || !data) return;
    const covered = myHeld.length + myBooked.length;
    setPendingRequest(null);
    pendingRequestRef.current = null;
    if (covered >= data.guest.partySize) setStep("confirm");
  }, [pendingRequest, myHeld, myBooked, data]);

  // How a seat reads to a human — "T-03 · 4" at a table, "Row C · Seat
  // 12" in a cinema row (v1.2). Used everywhere a seat is named.
  const seatLabelOf = useCallback(
    (seat: SeatView) => {
      const table = data?.tables.find((t) => t.id === seat.tableId);
      return table
        ? seatDisplayLabel(table.kind, table.label, seat.label, dict)
        : `${seat.tableId} · ${seat.label}`;
    },
    [data, dict],
  );

  const seatsSummary = useMemo(
    () => myBooked.map((s) => seatLabelOf(s)).join(", "),
    [myBooked, seatLabelOf],
  );

  // v2.4 (item 1): the confirm step lists EVERY seat the guest will
  // book — held seats plus seats the host already reserved for them
  // (VIP). The old code showed only one side depending on the mode,
  // so a VIP with a reserved seat who held a second one saw only
  // half their booking.
  const confirmSeats = useMemo(
    () => [...myBooked, ...myHeld].map((s) => seatLabelOf(s)).join(", "),
    [myBooked, myHeld, seatLabelOf],
  );

  // The theme the host picked in Settings wins; otherwise the venue's
  // own theme. Never venue.theme directly (see lib/types.ts).
  // O5 (D5 as revised): the organizer's brand accent takes gold's
  // place when the event has no theme override of its own — the
  // precedence lives in effectiveTheme, this call only hands it the
  // accent the payload resolved.
  const theme: VenueTheme | null = data
    ? effectiveTheme(
        data.event,
        data.venue,
        resolvedTheme === "dark",
        data.organizer?.accent ?? null,
      )
    : null;

  // QR for the entry card, generated on the device from the entry code.
  // The QR library is loaded on demand (dynamic import) so it is not
  // part of the invite page's first load — it is only needed at the card
  // step.
  useEffect(() => {
    // QR only if the door is QR mode (Design44): a name-list or
    // confirmation-only guest never gets a QR generated at all.
    if (step === "card" && data?.event.doorMode === "qr" && data?.guest.entryCode && !qrUrl) {
      let cancelled = false;
      import("qrcode")
        .then((mod) =>
          mod.default.toDataURL(data.guest.entryCode as string, {
            errorCorrectionLevel: "M",
            margin: 2,
            width: 480,
            color: { dark: "#2A1D13", light: "#FFFFFF" },
          }),
        )
        .then((url) => {
          if (!cancelled) setQrUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrFailed(true);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [step, data?.guest.entryCode, qrUrl]);

  // v2.5 (B): fast taps used to be LOST — holdSeat returned early
  // while `busy` was true, so 15 taps booked 4 seats. Holds now run
  // through a serial queue: every tap registers (or is visibly
  // refused by the server notice), one at a time, in tap order.
  const holdQueueRef = useRef<SeatView[]>([]);
  const holdRunningRef = useRef(false);
  // L-05 (full-team round, Phase 2): the seat whose hold is in
  // flight (optimistic gold glow on the map, pending bar until the
  // server answers) and the seat that just lost the race (shake
  // once). The glow is never a booking — myHeld only moves when
  // the server's fresh payload says so.
  const [pendingSeatId, setPendingSeatId] = useState<string | null>(null);
  const [shakenSeatId, setShakenSeatId] = useState<string | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const { holdSeat, releaseAndBack } = createInviteHoldQueue({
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
  });

  const {
    confirm,
    decline,
    rejoin,
    toggleChangeSeat,
    submitChange,
    startSeatChange,
    startMealChange,
  } = createInviteActions({
    token,
    dict,
    data,
    meal,
    note,
    answers,
    accessRequest,
    partyComing,
    hasSeats,
    myHeld,
    myBooked,
    declineArmed,
    changeSeats,
    changeMeal,
    load,
    loadData,
    applyActionPayload,
    setBusy,
    setNotice,
    setStep,
    setDeclineArmed,
    setChangeSeats,
    setChangeMeal,
    setChangeDone,
  });

  // One shared hold-expiry handler (the map and confirm steps used to
  // duplicate it): tell the guest why, reload, send them back to the map.
  const onHoldExpired = useCallback(() => {
    setNotice({
      title: dict.holdExpiredTitle,
      reason: dict.holdExpiredWhy,
      action: dict.holdExpiredNext,
    });
    load();
    setStep("map");
  }, [dict.holdExpiredTitle, dict.holdExpiredWhy, dict.holdExpiredNext, load]);

  return {
    dict,
    lang,
    data,
    error,
    deleted,
    linkClosed,
    removed,
    invalidLink,
    step,
    setStep,
    theme,
    // Phase 3 (M3): the journey collapses when the event has no
    // seating — InviteFlow routes the CTA and the change actions
    // from this one flag.
    hasSeats,
    meal,
    setMeal,
    note,
    setNote,
    answers,
    setAnswers,
    accessRequest,
    setAccessRequest,
    changeSeats,
    changeMeal,
    setChangeMeal,
    changeDone,
    partyComing,
    setPartyComing,
    declineArmed,
    setDeclineArmed,
    busy,
    qrUrl,
    qrFailed,
    notice,
    setNotice,
    pendingRequest,
    declinedRequest,
    setDeclinedRequest,
    waitingDismissed,
    setWaitingDismissed,
    findMyTableLabel,
    setFindMyTableLabel,
    myHeld,
    myBooked,
    myHeldIds,
    holdExpiresAt,
    pendingSeatId,
    shakenSeatId,
    seatLabelOf,
    seatsSummary,
    confirmSeats,
    load,
    loadData,
    holdSeat,
    releaseAndBack,
    confirm,
    decline,
    rejoin,
    toggleChangeSeat,
    submitChange,
    startSeatChange,
    startMealChange,
    onHoldExpired,
  };
}
