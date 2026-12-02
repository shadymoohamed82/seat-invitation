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
import { seatDisplayLabel } from "@/lib/i18n";
import type { Event, Guest, SeatView, TableWithSeats, Venue } from "@/lib/types";
import InviteScreen from "./invite/InviteScreen";
import HallStep, { type MapNotice } from "./invite/HallStep";
import ConfirmStep from "./invite/ConfirmStep";
import EntryCard from "./invite/EntryCard";
import { DeclinedScreen, WaitingScreen } from "./invite/StatusScreens";

interface InviteData {
  guest: Guest;
  event: Event;
  venue: Venue;
  tables: TableWithSeats[];
  seats: SeatView[];
}

type Step = "invite" | "map" | "confirm" | "card" | "declined" | "waiting";

export default function InviteFlow({ token }: { token: string }) {
  const { dict } = useLang();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<InviteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // v2.4 (item 5): the host deleted this event — the invite GET
  // answers 410 with the event name, and this screen says so plainly.
  const [deleted, setDeleted] = useState<{ eventName: string } | null>(null);
  const [step, setStep] = useState<Step>("invite");
  const [meal, setMeal] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  // Inline error notice (NN/g: what happened, why, what to do next) —
  // shown next to the action that failed, never an alert() popup.
  const [notice, setNotice] = useState<MapNotice | null>(null);

  function noticeFor(code: string | undefined, status: number): MapNotice {
    if (status === 429)
      return { title: dict.rateLimitedTitle, reason: dict.rateLimitedWhy, action: dict.rateLimitedNext };
    switch (code) {
      case "SEAT_UNAVAILABLE":
        return { title: dict.seatTakenTitle, reason: dict.seatTakenWhy, action: dict.seatTakenNext };
      case "NO_VALID_HOLD":
        return { title: dict.holdExpiredTitle, reason: dict.holdExpiredWhy, action: dict.holdExpiredNext };
      case "PARTY_LIMIT":
        return { title: dict.partyLimitTitle, reason: dict.partyLimitWhy, action: dict.partyLimitNext };
      case "NOT_APPROVED":
        return { title: dict.waitingApprovalTitle, reason: dict.waitingApprovalWhy, action: dict.waitingApprovalNext };
      default:
        return { title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext };
    }
  }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/invite/${token}`, { cache: "no-store" });
      if (!res.ok) {
        // v2.4 (item 5): 410 means the host deleted the event — the
        // body carries the event name for the deleted screen. Every
        // other failure stays the generic error.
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
      const next: InviteData = await res.json();
      setData(next);
      setError(null);
      setDeleted(null);
      if (next.guest.status === "DECLINED") setStep("declined");
      else if (next.guest.status === "CONFIRMED" || next.guest.status === "ARRIVED") {
        setStep("card");
      } else if (next.guest.source === "general" && !next.guest.approved) {
        // Waiting for the host's approval — the live version already
        // counts approved guests, so this page refreshes by itself the
        // moment the host approves (see the polling tick below).
        setStep("waiting");
      } else {
        // Approved since the last check: leave the waiting room.
        setStep((s) => (s === "waiting" ? "invite" : s));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.error);
    }
  }, [token, dict.error]);

  const versionRef = useRef<string | null>(null);
  const statusRef = useRef<string | null>(null);

  useEffect(() => {
    load();
    // Live updates, cheaply: poll the tiny version fingerprint every 3s
    // and re-fetch the full payload ONLY when something actually changed
    // (another guest booking, a hold expiring, the host approving). The
    // full hall used to be re-downloaded and re-rendered every 3s.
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
        const { version, guestStatus } = await res.json();
        if (versionRef.current === null) {
          versionRef.current = version;
          statusRef.current = guestStatus;
          return;
        }
        if (version !== versionRef.current || guestStatus !== statusRef.current) {
          versionRef.current = version;
          statusRef.current = guestStatus;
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

  async function holdSeat(seat: SeatView) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/invite/${token}/hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatId: seat.id }),
      });
      const d = await res.json();
      if (!res.ok) {
        setNotice(noticeFor(d.code, res.status));
        await load();
        return;
      }
      await load();
      // v2.4 (item 1): a party of N holds N seats before confirming.
      // The old code jumped to the confirm step after the FIRST hold,
      // so a 2-seat guest was asked for 1 seat and booked 1. Now the
      // guest stays on the map until held + already-booked (a VIP's
      // reserved seats count — holdSeat counts them server-side too)
      // reaches the party size; only then does the confirm step open.
      // A 1-seat guest's flow is unchanged: one tap → confirm.
      // myHeld/myBooked below are the pre-hold values from this
      // render; the hold just made adds exactly one held seat.
      const heldAfter = myHeld.length + 1 + myBooked.length;
      if (heldAfter >= (data?.guest.partySize ?? 1)) {
        setStep("confirm");
      }
    } finally {
      setBusy(false);
    }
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
        body: JSON.stringify({ meal, note: note.trim() || null }),
      });
      const d = await res.json();
      if (!res.ok) {
        setNotice(noticeFor(d.code, res.status));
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
    setBusy(true);
    try {
      await fetch(`/api/invite/${token}/decline`, { method: "POST" });
      await load();
      setStep("declined");
    } finally {
      setBusy(false);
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

        {step === "map" && (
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
            onSeatClick={holdSeat}
            onConfirm={() => setStep("confirm")}
            onBack={() => setStep("invite")}
            onHoldExpired={onHoldExpired}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "confirm" && (
          <ConfirmStep
            event={event}
            guest={guest}
            theme={theme}
            seatsSummary={confirmSeats}
            holdExpiresAt={holdExpiresAt}
            meal={meal}
            note={note}
            busy={busy}
            notice={notice}
            onMeal={setMeal}
            onNote={setNote}
            onConfirm={confirm}
            onChangeSeat={releaseAndBack}
            onHoldExpired={onHoldExpired}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "card" && (
          <EntryCard
            guest={guest}
            event={event}
            venue={venue}
            theme={theme}
            seatsSummary={seatsSummary}
            qrUrl={qrUrl}
            token={token}
          />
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
