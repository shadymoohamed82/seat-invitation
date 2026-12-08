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
 * counts) live in ./invite-flow-logic and are unit-tested; this file
 * only wires them to React state, exactly as the old inline code did.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { effectiveTheme, hasSeating } from "@/lib/types";
import { seatDisplayLabel } from "@/lib/i18n-client";
import type { SeatView, VenueTheme } from "@/lib/types";
import type { MapNotice } from "./HallStep";
import { noticeForCode } from "@/lib/error-ui";
import {
  countCoveredSeats,
  deriveStepFromPayload,
  effectivePartyComing,
  reconcileHoldRequests,
  seatsOfGuest,
  type DeclinedRequest,
  type InviteData,
  type InviteStep,
  type PendingRequest,
} from "./invite-flow-logic";

export type { InviteData, InviteStep, PendingRequest, DeclinedRequest };

export function useInviteFlow({ token }: { token: string }) {
  const { dict, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<InviteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // v2.4 (item 5): the host deleted this event — the invite GET
  // answers 410 with the event name, and this screen says so plainly.
  const [deleted, setDeleted] = useState<{ eventName: string } | null>(null);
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
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // S-22: the poller refs live here (above applyPayload) so applying
  // a payload can sync them — a payload carries its fingerprint, and
  // the next 3 s tick must see no change after an action just
  // delivered the fresh hall.
  const versionRef = useRef<string | null>(null);
  const statusRef = useRef<string | null>(null);
  const requestsVersionRef = useRef<string | null>(null);

  // S-22: applying a payload to state — shared by loadData (the GET)
  // and by the hold/confirm actions, whose responses now carry the
  // fresh payload (`invite`) so the client skips the follow-up GET.
  const applyPayload = useCallback((next: InviteData): InviteData => {
    setData(next);
    // S-22: sync the poller refs from the payload's fingerprint, so
    // the next tick sees no change and does not re-fetch the hall
    // this payload just delivered (the trailing GET the first S-22
    // build still left behind).
    if (next.fingerprint) {
      versionRef.current = next.fingerprint.version;
      statusRef.current = next.fingerprint.guestStatus;
      requestsVersionRef.current = next.fingerprint.requestsVersion;
    }
    setError(null);
    setDeleted(null);
    setRemoved(null);
    setInvalidLink(false);
    // v2.8 Wave 2 (§c.3): reconcile this guest's own seat requests
    // (see reconcileHoldRequests in ./invite-flow-logic).
    const reconciled = reconcileHoldRequests(
      next.holdRequests ?? [],
      pendingRequestRef.current,
    );
    if (reconciled.kind === "pending") {
      setPendingRequest(reconciled.pending);
      pendingRequestRef.current = reconciled.pending.requestId;
      setDeclinedRequest(null);
    } else if (reconciled.kind === "decided") {
      if (reconciled.declined) {
        setDeclinedRequest(reconciled.declined);
        if (reconciled.goToMap) setStep("map");
      }
      setPendingRequest(null);
      pendingRequestRef.current = null;
    }
    const nextStep = deriveStepFromPayload(
      next.guest,
      stepRef.current,
      reconciled.kind === "pending",
    );
    if (nextStep) setStep(nextStep);
    return next;
  }, []);

  const loadData = useCallback(async (): Promise<InviteData | null> => {
    try {
      const res = await fetch(`/api/invite/${token}`, { cache: "no-store" });
      if (!res.ok) {
        // v2.4 (item 5): 410 means the host deleted the event — the
        // body carries the event name for the deleted screen. A 410
        // with code GUEST_REMOVED means the host removed THIS guest.
        // Every other failure stays the generic error.
        if (res.status === 410) {
          const body = await res.json().catch(() => null);
          if (body?.code === "GUEST_REMOVED") {
            setRemoved({
              eventName: typeof body?.eventName === "string" ? body.eventName : "",
              guestName: typeof body?.guestName === "string" ? body.guestName : "",
            });
          } else {
            setDeleted({
              eventName:
                typeof body?.eventName === "string" ? body.eventName : "",
            });
          }
          return null;
        }
        // v2.5 (B): a wrong link / nonexistent event — its own screen.
        setInvalidLink(true);
        throw new Error(dict.error);
      }
      const next: InviteData = await res.json();
      return applyPayload(next);
    } catch (err) {
      // v2.23 (F8): a load failure is not "something was saved" and
      // never a raw browser message ("Failed to fetch" in the middle
      // of the Arabic UI) — the load-failed title, with its WHY/NEXT
      // rendered by InviteErrorScreen.
      setError(dict.loadFailedTitle);
      return null;
    }
  }, [token, dict.error, applyPayload]);

  // S-22: apply an action response's payload when it carries one,
  // otherwise re-fetch the GET (the old behaviour — e.g. an older
  // server that does not attach `invite` yet).
  const applyActionPayload = useCallback(
    async (invite: unknown): Promise<InviteData | null> => {
      if (invite && typeof invite === "object") {
        return applyPayload(invite as InviteData);
      }
      return loadData();
    },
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
    const tick = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/invite/${token}/version`, {
          cache: "no-store",
        });
        // v2.4 (item 5): 410 means the host deleted the event while
        // this page was open — reload so the deleted screen shows.
        if (res.status === 410) {
          await load();
          return;
        }
        if (!res.ok) return;
        const { version, guestStatus, requestsVersion } = await res.json();
        if (versionRef.current === null) {
          versionRef.current = version;
          statusRef.current = guestStatus;
          requestsVersionRef.current = requestsVersion ?? null;
          return;
        }
        if (
          version !== versionRef.current ||
          guestStatus !== statusRef.current ||
          requestsVersion !== requestsVersionRef.current
        ) {
          versionRef.current = version;
          statusRef.current = guestStatus;
          requestsVersionRef.current = requestsVersion ?? null;
          await load();
        }
      } catch {
        // Offline — keep the last data, retry next tick.
      }
    };
    const id = window.setInterval(tick, 3000);
    return () => window.clearInterval(id);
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
    if (step === "card" && data?.guest.entryCode && !qrUrl) {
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
          if (!cancelled) setQrUrl(null);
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
        setNotice(noticeForCode(dict, d.code, res.status));
        await loadData();
        return;
      }
      // v2.8 Wave 2 (§c.3): 202 HOLD_PENDING — the pick waits for the
      // host. This used to do nothing visible: the guest got no
      // feedback at all. Now the waiting screen shows instead of the
      // map (the soft-held seat does NOT count as a real hold — the
      // invite GET overlays it as HELD with no holder, so the count
      // below never mistakes it for one).
      if (res.status === 202 && d.code === "HOLD_PENDING" && d.request) {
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

  async function confirm() {
    // Phase 3 (M3): the meal is required only when the event HAS
    // meals. A seatless, meal-less guest confirms with meal null —
    // the server already accepts meal: null (confirm/route.ts).
    if (!meal && data && data.event.mealOptions.length > 0) return;
    if (!data) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meal,
          note: note.trim() || null,
          // v2.5 (A4): the host's custom questions, answered here.
          answers: Object.keys(answers).length > 0 ? answers : undefined,
          accessRequest: accessRequest ?? undefined,
          // v2.5 (A2): fewer coming than invited — the server shrinks
          // the party to this count in the same transaction. When the
          // guest never touches the selector, the held count is the
          // declaration (they held exactly the seats they need).
          // Phase 3 (M3): a seatless guest holds no seats by design
          // — the covered count is the FULL party, so no shortfall
          // is declared (the held count 0 would otherwise send
          // partyComing 0, which the route refuses with min(1)).
          partyComing: effectivePartyComing(
            partyComing,
            hasSeats ? myHeld.length + myBooked.length : data.guest.partySize,
            data.guest.partySize,
          ),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setNotice(noticeForCode(dict, d.code, res.status));
        await load();
        if (d.code === "NO_VALID_HOLD" || d.code === "SEAT_UNAVAILABLE") {
          setStep("map");
        }
        return;
      }
      // S-22: the confirm response carries the fresh payload — apply
      // it instead of the follow-up GET (one round trip saved).
      await applyActionPayload(d.invite);
      setStep("card");
    } catch {
      // S-22 (keep-alive loss mode, S-21): the confirm POST threw —
      // no response was received, so the booking may have committed
      // with the response lost. NEVER re-POST a confirm blindly. One
      // idempotent GET reconciles: a CONFIRMED guest is derived to
      // the entry card by the payload; if the GET fails too, loadData
      // shows the load-failed screen and the guest stays on confirm
      // with their meal choice intact.
      const next = await loadData();
      if (
        next &&
        (next.guest.status === "CONFIRMED" || next.guest.status === "ARRIVED")
      ) {
        setStep("card");
      }
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    // v2.5 (B): the first tap only arms the decline — the guest sees
    // "Are you sure?" with a way back. The second tap declines.
    if (!declineArmed) {
      setDeclineArmed(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/decline`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Wave 6 (K2): the old code ignored the response and moved to
        // the "declined" step even when the decline had failed — the
        // guest believed they had declined while the host still
        // counted them as coming. A failure now shows the shared
        // notice and the guest stays on the current step; the reload
        // is what corrects the step if the server DID decline and
        // only the response was lost.
        setNotice(noticeForCode(dict, d.code, res.status));
        await load();
        return;
      }
      await load();
      setStep("declined");
    } catch {
      // Offline / the request never reached the server — the guest is
      // NOT declined; say so and stay put instead of crashing the tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
      setDeclineArmed(false);
    }
  }

  async function rejoin() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/rejoin`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Wave 6 (K2): same bug class as decline — the old code
        // ignored the response and moved back to the "invite" step
        // even when the rejoin had failed, so the guest believed they
        // were coming back while the host still counted them as
        // declined. A failure now shows the shared notice and the
        // guest stays on the declined step.
        setNotice(noticeForCode(dict, d.code, res.status));
        await load();
        return;
      }
      await load();
      setStep("invite");
    } catch {
      // Offline / the request never reached the server — the guest is
      // still declined; say so and stay put instead of crashing the tap.
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setBusy(false);
    }
  }

  function toggleChangeSeat(seat: SeatView) {
    setChangeDone(null);
    setNotice(null);
    setChangeSeats((prev) => {
      if (prev.some((x) => x.id === seat.id)) {
        return prev.filter((x) => x.id !== seat.id);
      }
      if (prev.length >= (data?.guest.partySize ?? 1)) return prev;
      return [...prev, seat];
    });
  }

  async function submitChange() {
    if (!data) return;
    // Meal-only change: no new seats, just the meal.
    const seatIds = changeSeats.map((x) => x.id);
    if (seatIds.length === 0 && !changeMeal) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/change`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatIds, meal: changeMeal }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(noticeForCode(dict, d.code, res.status));
        await load();
        return;
      }
      setChangeDone(seatIds.length > 0 ? dict.changeDone : dict.changeMealDone);
      setChangeSeats([]);
      setChangeMeal(null);
      await load();
      setStep("card");
    } finally {
      setBusy(false);
    }
  }

  function startSeatChange() {
    setChangeSeats([]);
    setChangeMeal(data?.guest.meal ?? null);
    setChangeDone(null);
    setNotice(null);
    setStep("change-map");
  }

  function startMealChange() {
    setChangeSeats([]);
    setChangeMeal(data?.guest.meal ?? null);
    setChangeDone(null);
    setNotice(null);
    setStep("change-meal");
  }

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
