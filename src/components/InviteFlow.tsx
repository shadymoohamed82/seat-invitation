"use client";

/**
 * Guest journey — the shell (v1.2 split).
 *
 * This file owns ONLY: loading the invitation payload, the 3-second
 * version poll, the hold/confirm/decline/rejoin actions, and which step
 * is showing. Each step is one focused component under ./invite/:
 * InviteScreen (the cinematic invitation), HallStep (the twin map),
 * ConfirmStep (confirm + meal), EntryCard (the QR card), StatusScreens
 * (declined + waiting room). A step never fetches: it receives data +
 * callbacks as props.
 *
 * The approved journey, in order: invitation → hall twin → confirm +
 * meal → QR entry card. A VIP/assigned guest skips the map: their seat
 * is reserved, they only confirm + choose a meal.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { ThemeToggle, ErrorNotice, Skeleton } from "@/components/ui";
import { effectiveTheme } from "@/lib/types";
import { mealDisplayName, seatDisplayLabel } from "@/lib/i18n";
import type { Event, Guest, SeatView, TableWithSeats, Venue } from "@/lib/types";
import InviteScreen from "./invite/InviteScreen";
import HallStep, { type MapNotice } from "./invite/HallStep";
import ConfirmStep from "./invite/ConfirmStep";
import EntryCard from "./invite/EntryCard";
import WaitingForApproval from "./invite/WaitingForApproval";
import { DeclinedScreen, WaitingScreen } from "./invite/StatusScreens";
import ResendLink from "./ResendLink";
import { noticeForCode } from "@/lib/error-ui";
import { formatEventDateTime } from "@/lib/i18n";

interface InviteData {
  guest: Guest;
  event: Event;
  venue: Venue;
  tables: TableWithSeats[];
  seats: SeatView[];
  /** v2.8 Wave 2: this guest's own seat requests only — pending +
   * latest decided — never another guest's. */
  holdRequests?: {
    id: string;
    status: "pending" | "approved" | "denied";
    tableLabel: string;
    seatLabel: string;
    reason: string | null;
    createdAt: string;
    decidedAt: string | null;
  }[];
}

type Step = "invite" | "map" | "confirm" | "card" | "declined" | "waiting" | "change-map" | "change-confirm" | "change-meal";

export default function InviteFlow({ token }: { token: string }) {
  const { dict, lang } = useLang();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<InviteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // v2.4 (item 5): the host deleted this event — the invite GET
  // answers 410 with the event name, and this screen says so plainly.
  const [deleted, setDeleted] = useState<{ eventName: string } | null>(null);
  const [step, setStep] = useState<Step>("invite");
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
  const [pendingRequest, setPendingRequest] = useState<{
    requestId: string;
    tableLabel: string;
    seatLabel: string;
  } | null>(null);
  const pendingRequestRef = useRef<string | null>(null);
  const [declinedRequest, setDeclinedRequest] = useState<{
    tableLabel: string;
    seatLabel: string;
    reason: string | null;
  } | null>(null);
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
      setData(next);
      setError(null);
      setDeleted(null);
      setRemoved(null);
      setInvalidLink(false);
      // v2.8 Wave 2 (§c.3): reconcile this guest's own seat requests.
      // A pending request (re)builds the waiting state — including
      // after a reload, when the client-side state is gone. A request
      // we were waiting on that is now decided-denied becomes the
      // decline copy on the map; an approved one shows up as a real
      // hold, and the approval effect below moves the guest on.
      const own = next.holdRequests ?? [];
      const pending = own.find((r) => r.status === "pending");
      if (pending) {
        setPendingRequest({
          requestId: pending.id,
          tableLabel: pending.tableLabel,
          seatLabel: pending.seatLabel,
        });
        pendingRequestRef.current = pending.id;
        setDeclinedRequest(null);
      } else if (pendingRequestRef.current) {
        const decided = own.find((r) => r.id === pendingRequestRef.current);
        if (decided && decided.status === "denied") {
          setDeclinedRequest({
            tableLabel: decided.tableLabel,
            seatLabel: decided.seatLabel,
            reason: decided.reason,
          });
          setStep("map");
        }
        setPendingRequest(null);
        pendingRequestRef.current = null;
      }
      if (next.guest.status === "DECLINED") setStep("declined");
      else if (next.guest.status === "CONFIRMED" || next.guest.status === "ARRIVED") {
        setStep("card");
      } else if (next.guest.source === "general" && !next.guest.approved) {
        // Waiting for the host's approval — the live version already
        // counts approved guests, so this page refreshes by itself the
        // moment the host approves (see the polling tick below).
        setStep("waiting");
      } else if (pending) {
        // v2.8 Wave 2 (coordinator integration): a pending seat request
        // shows the waiting screen on load too, not only after a live
        // tap — the guest re-opening their link must see their wait,
        // not the invitation. The waiting screen renders in the "map"
        // step, so go there; the invitation is behind "back to map"
        // only while a request waits.
        setStep("map");
      } else {
        // Approved since the last check: leave the waiting room.
        setStep((s) => (s === "waiting" ? "invite" : s));
      }
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.error);
      return null;
    }
  }, [token, dict.error]);

  const load = useCallback(async () => {
    await loadData();
  }, [loadData]);

  const versionRef = useRef<string | null>(null);
  const statusRef = useRef<string | null>(null);
  const requestsVersionRef = useRef<string | null>(null);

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

  const myHeld = useMemo(
    () =>
      (data?.seats ?? []).filter(
        (s) => s.status === "HELD" && s.heldByGuestId === data?.guest.id,
      ),
    [data],
  );
  const myBooked = useMemo(
    () =>
      (data?.seats ?? []).filter(
        (s) => s.status === "BOOKED" && s.bookedByGuestId === data?.guest.id,
      ),
    [data],
  );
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

  async function pumpHold() {
    if (holdRunningRef.current) return;
    const seat = holdQueueRef.current.shift();
    if (!seat) return;
    holdRunningRef.current = true;
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatId: seat.id }),
      });
      const d = await res.json();
      if (!res.ok) {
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
        await loadData();
        return;
      }
      const next = await loadData();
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
      const heldAfter = next.seats.filter(
        (s) =>
          (s.status === "HELD" && s.heldByGuestId === next.guest.id) ||
          (s.status === "BOOKED" && s.bookedByGuestId === next.guest.id),
      ).length;
      if (heldAfter >= next.guest.partySize) {
        setStep("confirm");
      }
    } finally {
      holdRunningRef.current = false;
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
    if (!meal) return;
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
          partyComing:
            partyComing ??
            (myHeld.length + myBooked.length < guest.partySize
              ? myHeld.length + myBooked.length
              : undefined),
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
      await load();
      setStep("card");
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
    try {
      await fetch(`/api/invite/${token}/decline`, { method: "POST" });
      await load();
      setStep("declined");
    } finally {
      setBusy(false);
      setDeclineArmed(false);
    }
  }

  async function rejoin() {
    setBusy(true);
    try {
      await fetch(`/api/invite/${token}/rejoin`, { method: "POST" });
      await load();
      setStep("invite");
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

  if (deleted) {
    // v2.4 (item 5): the host deleted this event. Plain language,
    // in the guest's language, with the event name when known — never
    // "An error occurred".
    return (
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
        <p className="font-serif mt-10 text-3xl font-semibold">
          {dict.eventDeletedTitle}
        </p>
        {deleted.eventName && (
          <p className="mt-4 text-sm opacity-80">
            {dict.eventDeletedWhy.replace("{name}", deleted.eventName)}
          </p>
        )}
      </main>
    );
  }
  if (invalidLink) {
    return (
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
        <p className="font-serif mt-10 text-3xl font-semibold">
          {dict.invalidLinkTitle}
        </p>
        <p className="mt-4 text-sm opacity-80">{dict.invalidLinkWhy}</p>
        <p className="mt-2 text-sm opacity-80">{dict.invalidLinkNext}</p>
        <div className="mx-auto mt-8 max-w-md text-start">
          <ResendLink />
        </div>
      </main>
    );
  }
  if (removed) {
    // v2.5 (B): the host removed this guest. Plain language, in the
    // guest's language, with the guest + event names when known —
    // never "An error occurred".
    return (
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6 text-center">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
        <p className="font-serif mt-10 text-3xl font-semibold">
          {dict.guestRemovedTitle}
        </p>
        {removed.eventName && removed.guestName && (
          <p className="mt-4 text-sm opacity-80">
            {dict.guestRemovedWhy
              .replace("{guest}", removed.guestName)
              .replace("{event}", removed.eventName)}
          </p>
        )}
      </main>
    );
  }
  if (error && !data) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-16 text-center">
        <p className="font-semibold">{error}</p>
      </main>
    );
  }
  if (!data) {
    // Skeleton, shaped like the invitation (seal + script name + CTA)
    // — the guest never sees a blank page while their link loads.
    return (
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6" aria-busy="true">
        <div className="flex justify-end gap-2">
          <Skeleton className="h-7 w-7 rounded-full" />
          <Skeleton className="h-7 w-20 rounded-full" />
        </div>
        <div className="mt-4 flex flex-col items-center">
          <Skeleton className="h-20 w-20 rounded-full" />
          <Skeleton className="mt-6 h-3 w-40 rounded-full" />
          <Skeleton className="mt-4 h-14 w-72 rounded-2xl" />
          <Skeleton className="mt-6 h-8 w-48 rounded-2xl" />
          <Skeleton className="mt-4 h-4 w-64 rounded-2xl" />
          <Skeleton className="mt-8 h-14 w-full rounded-full" />
        </div>
      </main>
    );
  }

  const { guest, event, venue } = data;
  // The theme the host picked in Settings wins; otherwise the venue's
  // own theme. Never venue.theme directly (see lib/types.ts).
  const theme = effectiveTheme(event, venue, resolvedTheme === "dark");
  // v2.4 (item 1): the confirm step lists EVERY seat the guest will
  // book — held seats plus seats the host already reserved for them
  // (VIP). The old code showed only one side depending on the mode,
  // so a VIP with a reserved seat who held a second one saw only
  // half their booking.
  const confirmSeats = [...myBooked, ...myHeld]
    .map((s) => seatLabelOf(s))
    .join(", ");

  return (
    <main
      className="min-h-screen"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>

        {step === "invite" && (
          <InviteScreen
            event={event}
            venue={venue}
            guest={guest}
            seatsSummary={seatsSummary}
            theme={theme}
            busy={busy}
            declineArmed={declineArmed}
            onCancelDecline={() => setDeclineArmed(false)}
            onChooseSeat={() =>
              // v2.4 (item 1): a VIP whose reserved seats already cover
              // the whole party goes straight to confirmation; a VIP
              // with fewer reserved seats than their party size still
              // picks the rest on the map, like everyone else.
              setStep(
                guest.mode === "assigned" &&
                  myBooked.length >= guest.partySize
                  ? "confirm"
                  : "map",
              )
            }
            onDecline={decline}
          />
        )}

        {step === "map" &&
          (pendingRequest && !waitingDismissed ? (
            <WaitingForApproval
              request={pendingRequest}
              approvalExpectation={event.approvalExpectation}
              deadlineLabel={
                event.numbersDeadline
                  ? formatEventDateTime(new Date(event.numbersDeadline), lang)
                  : null
              }
              theme={theme}
              onBackToMap={() => setWaitingDismissed(true)}
            />
          ) : (
            <>
              {declinedRequest && (
                <div
                  className="rise mt-4 rounded-2xl border p-4 text-center"
                  style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                >
                  <p className="font-semibold">
                    {dict.waitingDeclined.replace(
                      "{seat}",
                      dict.waitingSeat
                        .replace("{table}", declinedRequest.tableLabel)
                        .replace("{seat}", declinedRequest.seatLabel),
                    )}
                  </p>
                  {declinedRequest.reason && (
                    <p className="mt-1 text-sm opacity-80">
                      {declinedRequest.reason === "numbers deadline passed"
                        ? dict.dialDeadlinePassedGuest
                        : declinedRequest.reason}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeclinedRequest(null)}
                    className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                  >
                    {dict.waitingBackToMap}
                  </button>
                </div>
              )}
              <HallStep
                tables={data.tables}
                venue={venue}
                theme={theme}
                myHeld={myHeld}
                myHeldIds={myHeldIds}
                holdExpiresAt={holdExpiresAt}
                partySize={guest.partySize}
                bookedCount={myBooked.length}
                seatLabelOf={seatLabelOf}
                notice={notice}
                onSeatClick={(seat) => {
                  // v2.8 Wave 2 (§e.1): "Find my table" opens the map
                  // to LOOK — a confirmed guest viewing their table
                  // must not start a new pick by tapping.
                  if (findMyTableLabel) return;
                  setDeclinedRequest(null);
                  holdSeat(seat);
                }}
                onConfirm={() => setStep("confirm")}
                onBack={() => {
                  if (findMyTableLabel) {
                    setFindMyTableLabel(null);
                    setStep("card");
                    return;
                  }
                  setStep("invite");
                }}
                onHoldExpired={onHoldExpired}
                onDismissNotice={() => setNotice(null)}
                approvalMode={event.pickMode === "approval" && !findMyTableLabel}
                initialZoomTableLabel={findMyTableLabel}
              />
            </>
          ))}

        {step === "confirm" && (
          <ConfirmStep
            event={event}
            guest={guest}
            theme={theme}
            seatsSummary={confirmSeats}
            holdExpiresAt={holdExpiresAt}
            heldCount={myHeld.length + myBooked.length}
            meal={meal}
            note={note}
            busy={busy}
            notice={notice}
            answers={answers}
            partyComing={partyComing}
            accessRequest={accessRequest}
            onAnswers={setAnswers}
            onAccessRequest={setAccessRequest}
            onPartyComing={setPartyComing}
            onMeal={setMeal}
            onNote={setNote}
            onConfirm={confirm}
            onChangeSeat={releaseAndBack}
            onHoldExpired={onHoldExpired}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "card" && (
          <>
            {changeDone && (
              <p className="mt-4 rounded-2xl border p-3 text-center text-sm font-semibold" style={{ borderColor: `${theme.gold}66`, background: theme.surface }}>
                {changeDone}
              </p>
            )}
            <EntryCard
              guest={guest}
              event={event}
              venue={venue}
              theme={theme}
              seatsSummary={seatsSummary}
              qrUrl={qrUrl}
              token={token}
              onChangeSeat={startSeatChange}
              onChangeMeal={startMealChange}
              onFindMyTable={() => {
                // v2.8 Wave 2 (§e.1): open the map zoomed to the
                // guest's table.
                const first = myBooked[0];
                setFindMyTableLabel(first?.tableLabel ?? null);
                setStep("map");
              }}
            />
          </>
        )}

        {step === "change-map" && (
          <HallStep
            tables={data.tables}
            venue={venue}
            theme={theme}
            myHeld={changeSeats}
            myHeldIds={new Set(changeSeats.map((x) => x.id))}
            holdExpiresAt={null}
            partySize={guest.partySize}
            bookedCount={0}
            seatLabelOf={seatLabelOf}
            notice={notice}
            onSeatClick={toggleChangeSeat}
            onConfirm={() => setStep("change-confirm")}
            onBack={() => setStep("card")}
            onHoldExpired={onHoldExpired}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {(step === "change-confirm" || step === "change-meal") && (
          <section className="rise mt-4">
            <p className="eyebrow text-center" style={{ color: theme.gold }}>
              {step === "change-meal" ? dict.changeMealTitle : dict.changeTitle}
            </p>
            {notice && (
              <ErrorNotice
                title={notice.title}
                reason={notice.reason}
                action={notice.action}
                onDismiss={() => setNotice(null)}
              />
            )}
            <div className="mt-6 rounded-2xl border p-6 shadow-md" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
              {step === "change-confirm" && (
                <p className="font-semibold">
                  {changeSeats.map((x) => seatLabelOf(x)).join(", ") || dict.changePickNew}
                </p>
              )}
              <h3 className="mt-4 font-serif text-xl font-semibold">{dict.chooseYourMeal}</h3>
              <div className="mt-4 grid grid-cols-2 gap-4">
                {event.mealOptions.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChangeMeal(m)}
                    className="rounded-2xl border-2 p-4 text-center font-semibold transition hover:shadow-md"
                    style={{
                      borderColor: changeMeal === m ? theme.gold : `${theme.gold}44`,
                      background: changeMeal === m ? `${theme.gold}22` : "transparent",
                    }}
                  >
                    {mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={submitChange}
                disabled={busy || (step === "change-confirm" && changeSeats.length === 0 && !changeMeal) || (step === "change-meal" && !changeMeal)}
                className="btn-gold mt-6 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
              >
                {busy ? dict.loading : dict.changeConfirm}
              </button>
              <button
                type="button"
                onClick={() => setStep("card")}
                className="mt-4 w-full text-sm underline opacity-70"
              >
                {dict.cancel}
              </button>
            </div>
          </section>
        )}

        {step === "declined" && (
          <DeclinedScreen theme={theme} busy={busy} onRejoin={rejoin} />
        )}

        {step === "waiting" && (
          <WaitingScreen
            event={event}
            venue={venue}
            guestName={guest.name}
            theme={theme}
          />
        )}
      </div>
    </main>
  );
}
