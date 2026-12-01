"use client";

/**
 * Guest journey (approved 4 screens):
 *  1. Invitation — monogram seal, script event name, date/time, guest name.
 *  2. Hall twin — the twin map drawn from the venue's layout data
 *     (tables, stage, dance floor, entrance). If the organizer provided
 *     a photo of the place, it appears only as a small optional
 *     thumbnail the guest can tap to view — never a banner, never
 *     render-blocking.
 *  3. Confirm + meal — hold timer, meal cards, optional note.
 *  4. QR entry card — QR + entry code + Add to Calendar.
 * A VIP/assigned guest skips the map: their seat is reserved, they only
 * confirm + choose a meal.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice, HoldTimer } from "@/components/ui";
import { googleCalendarUrl } from "@/lib/calendar";
import type { Event, Guest, SeatView, TableWithSeats, Venue } from "@/lib/types";

interface InviteData {
  guest: Guest;
  event: Event;
  venue: Venue;
  tables: TableWithSeats[];
  seats: SeatView[];
}

type Step = "invite" | "map" | "confirm" | "card" | "declined" | "waiting";

export default function InviteFlow({ token }: { token: string }) {
  const { lang, dict } = useLang();
  const [data, setData] = useState<InviteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("invite");
  const [meal, setMeal] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [showPhoto, setShowPhoto] = useState(false);
  // Inline error notice (NN/g: what happened, why, what to do next) —
  // shown next to the action that failed, never an alert() popup.
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);

  function noticeFor(code: string | undefined, status: number): {
    title: string;
    reason?: string;
    action?: string;
  } {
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
      if (!res.ok) throw new Error(dict.error);
      const next: InviteData = await res.json();
      setData(next);
      setError(null);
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
  const myBookedIds = useMemo(() => new Set(myBooked.map((s) => s.id)), [myBooked]);
  const holdExpiresAt = myHeld[0]?.holdExpiresAt ?? null;

  const tableLabelOf = useCallback(
    (seat: SeatView) =>
      data?.tables.find((t) => t.id === seat.tableId)?.label ?? seat.tableId,
    [data],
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
      setStep("confirm");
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

  if (error && !data) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-16 text-center">
        <p className="font-semibold">{error}</p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-16 text-center">
        <p>{dict.loading}</p>
      </main>
    );
  }

  const { guest, event, venue } = data;
  const theme = venue.theme;
  const date = new Date(event.date);
  const dateStr = date.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const timeStr = date.toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const seatsSummary = myBooked
    .map((s) => `${tableLabelOf(s)} · ${s.label}`)
    .join(", ");

  return (
    <main
      className="min-h-screen"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <div className="flex justify-end">
          <LanguageToggle />
        </div>

        {step === "invite" && (
          <section className="rise mt-4 text-center">
            {/* Monogram seal */}
            <div
              className="mx-auto -mt-8 flex h-16 w-16 items-center justify-center rounded-full border-2 font-serif text-3xl font-bold shadow-lg"
              style={{
                borderColor: theme.gold,
                background: theme.bg,
                color: theme.gold,
              }}
            >
              {event.name.charAt(0).toUpperCase()}
            </div>
            <p className="eyebrow mt-6" style={{ color: theme.gold }}>
              {dict.cordiallyInvited}
            </p>
            <h1 className="font-script mt-3 text-6xl leading-tight" style={{ color: theme.ink }}>
              {event.name}
            </h1>
            <div className="divider-diamond mx-auto mt-6 max-w-xs">
              <span className="text-xs" style={{ color: theme.gold }}>
                ◆
              </span>
            </div>
            <p className="mt-6 font-serif text-2xl font-semibold">{guest.name}</p>
            <p className="mt-2 text-sm tracking-wide opacity-80">
              {dateStr} · <span dir="ltr">{timeStr}</span>
            </p>
            <p className="mt-1 text-sm opacity-70">
              {venue.name} · {venue.city}
            </p>
            {guest.mode === "assigned" && myBooked.length > 0 ? (
              <div className="mt-6 rounded-2xl border p-4" style={{ borderColor: `${theme.gold}66` }}>
                <p className="font-semibold">{dict.yourReservedSeat}</p>
                <p className="mt-1 text-sm opacity-80">
                  {seatsSummary} — {dict.confirmMealOnly}
                </p>
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setStep(guest.mode === "assigned" ? "confirm" : "map")}
              className="btn-gold mt-8 w-full rounded-full px-6 py-4 text-base font-bold tracking-wide"
            >
              {guest.mode === "assigned" ? dict.confirmYourSeat : dict.chooseYourSeat}
            </button>
            <button
              type="button"
              onClick={decline}
              disabled={busy}
              className="mt-4 text-sm underline opacity-70"
            >
              {dict.cantMakeIt}
            </button>
          </section>
        )}

        {step === "map" && (
          <section className="rise mt-4">
            <p className="eyebrow text-center" style={{ color: theme.gold }}>
              {dict.realPlace}
            </p>
            <h2 className="font-serif mt-2 text-center text-3xl font-semibold">
              {dict.pickYourSeat}
            </h2>
            {/* Organizer-provided photo only: a small lazy thumbnail the
                guest can tap to view. The twin map below is the hero. */}
            {venue.photo && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setShowPhoto((v) => !v)}
                  className="flex w-full items-center gap-3 rounded-2xl border p-2 text-start"
                  style={{ borderColor: `${theme.gold}55` }}
                >
                  <Image
                    src={venue.photo}
                    alt={venue.name}
                    width={96}
                    height={64}
                    loading="lazy"
                    className="h-16 w-24 shrink-0 rounded-xl object-cover"
                  />
                  <span className="text-sm">
                    <span className="font-semibold">{dict.thePlace}</span>
                    <br />
                    <span className="opacity-70">
                      {showPhoto ? dict.hidePhoto : dict.viewPhoto}
                    </span>
                  </span>
                </button>
                {showPhoto && (
                  <div className="mt-3 overflow-hidden rounded-2xl">
                    <Image
                      src={venue.photo}
                      alt={venue.name}
                      width={800}
                      height={500}
                      loading="lazy"
                      className="w-full object-cover"
                    />
                  </div>
                )}
              </div>
            )}
            {notice && step === "map" && (
              <ErrorNotice
                title={notice.title}
                reason={notice.reason}
                action={notice.action}
                onDismiss={() => setNotice(null)}
              />
            )}
            <div className="mt-4">
              <SeatMap
                tables={data.tables}
                theme={theme}
                mySeatIds={myHeldIds}
                onSeatClick={holdSeat}
              />
            </div>
            {myHeld.length > 0 && (
              <div className="mt-4 rounded-2xl border p-4 text-center" style={{ borderColor: `${theme.gold}66` }}>
                <p className="font-semibold">
                  {myHeld.map((s) => `${tableLabelOf(s)} · ${s.label}`).join(", ")}
                </p>
                {holdExpiresAt && (
                  <p className="mt-1 text-sm">
                    <HoldTimer
                      expiresAt={holdExpiresAt}
                      onExpire={() => {
                      setNotice({
                      title: dict.holdExpiredTitle,
                      reason: dict.holdExpiredWhy,
                      action: dict.holdExpiredNext,
                    });
                    load();
                        setStep("map");
                      }}
                    />
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setStep("confirm")}
                  className="btn-gold mt-3 w-full rounded-full px-6 py-3 text-sm font-bold"
                >
                  {dict.confirmYourSeat}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setStep("invite")}
              className="mt-4 w-full text-sm underline opacity-70"
            >
              ← {dict.backToDashboard}
            </button>
          </section>
        )}

        {step === "confirm" && (
          <section className="rise mt-4">
            <p className="eyebrow text-center" style={{ color: theme.gold }}>
              {dict.almostThere}
            </p>
            <h2 className="font-serif mt-2 text-center text-3xl font-semibold">
              {dict.confirmYourSeat}
            </h2>
            {notice && step === "confirm" && (
              <ErrorNotice
                title={notice.title}
                reason={notice.reason}
                action={notice.action}
                onDismiss={() => setNotice(null)}
              />
            )}
            <div className="mt-6 rounded-2xl border bg-white/60 p-5" style={{ borderColor: `${theme.gold}44` }}>
              <p className="font-semibold">
                {guest.mode === "assigned"
                  ? seatsSummary
                  : myHeld.map((s) => `${tableLabelOf(s)} · ${s.label}`).join(", ")}
              </p>
              {holdExpiresAt && guest.mode !== "assigned" && (
                <p className="mt-1 text-sm">
                  <HoldTimer
                    expiresAt={holdExpiresAt}
                    onExpire={() => {
                      setNotice({
                        title: dict.holdExpiredTitle,
                        reason: dict.holdExpiredWhy,
                        action: dict.holdExpiredNext,
                      });
                      load();
                      setStep("map");
                    }}
                  />
                </p>
              )}
              <h3 className="mt-5 font-serif text-xl font-semibold">{dict.chooseYourMeal}</h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {event.mealOptions.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMeal(m)}
                    className="rounded-2xl border-2 p-4 text-center font-semibold transition"
                    style={{
                      borderColor: meal === m ? theme.gold : `${theme.gold}44`,
                      background: meal === m ? `${theme.gold}22` : "transparent",
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <label className="mt-4 block">
                <span className="text-sm font-semibold">{dict.anythingWeShouldKnow}</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={280}
                  className="mt-2 w-full rounded-xl border bg-white px-4 py-3"
                  style={{ borderColor: `${theme.gold}66` }}
                />
              </label>
              <button
                type="button"
                onClick={confirm}
                disabled={busy || !meal}
                className="btn-gold mt-5 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
              >
                {busy ? dict.loading : dict.confirmBooking}
              </button>
              {guest.mode !== "assigned" && (
                <button
                  type="button"
                  onClick={releaseAndBack}
                  className="mt-3 w-full text-sm underline opacity-70"
                >
                  {dict.changeSeat}
                </button>
              )}
            </div>
          </section>
        )}

        {step === "card" && (
          <section className="rise mt-4 text-center">
            <p className="eyebrow" style={{ color: theme.gold }}>
              {dict.youAreIn}
            </p>
            <h2 className="font-script mt-2 text-5xl leading-tight">{dict.seeYouThere}</h2>
            <div className="mx-auto mt-6 max-w-sm rounded-3xl border bg-white p-6 shadow-lg" style={{ borderColor: `${theme.gold}66` }}>
              {qrUrl ? (
                <img src={qrUrl} alt={dict.entryCode} className="mx-auto h-56 w-56" />
              ) : (
                <p className="py-24 text-sm opacity-60">{dict.loading}</p>
              )}
              <p className="mt-3 font-mono text-2xl font-bold tracking-[0.2em]" dir="ltr">
                {guest.entryCode}
              </p>
              <p className="mt-3 font-serif text-xl font-semibold">{guest.name}</p>
              <p className="mt-1 text-sm opacity-80">{seatsSummary}</p>
              <p className="mt-1 text-sm opacity-70">
                {dateStr} · <span dir="ltr">{timeStr}</span>
              </p>
              {guest.meal && (
                <p className="mt-1 text-sm font-semibold">{guest.meal}</p>
              )}
            </div>
            <p className="mt-4 text-sm opacity-70">{dict.showAtDoor}</p>
            <div className="mt-6 space-y-2">
              <a
                href={googleCalendarUrl(event, venue, guest, seatsSummary)}
                target="_blank"
                rel="noreferrer"
                className="btn-gold block rounded-full px-6 py-3.5 text-sm font-bold"
              >
                {dict.addToCalendar} — Google
              </a>
              <a
                href={`/api/invite/${token}/ics`}
                download
                className="block rounded-full border px-6 py-3.5 text-sm font-semibold"
                style={{ borderColor: `${theme.gold}88` }}
              >
                {dict.addToCalendar} — .ics
              </a>
            </div>
          </section>
        )}

        {step === "declined" && (
          <section className="rise mt-10 text-center">
            <h2 className="font-serif text-4xl font-semibold">{dict.declinedTitle}</h2>
            <p className="mt-3 text-sm opacity-80">{dict.declinedBody}</p>
            <button
              type="button"
              onClick={rejoin}
              disabled={busy}
              className="btn-gold mt-8 rounded-full px-6 py-3.5 text-sm font-bold"
            >
              {dict.undoDecline}
            </button>
          </section>
        )}

        {/* Waiting room: this guest came through the general link and the
            host hasn't approved them yet. No seat map, no booking — the
            page updates by itself when they're approved. (v1.1) */}
        {step === "waiting" && (
          <section className="rise mt-10 text-center">
            <p className="eyebrow" style={{ color: theme.gold }}>
              {event.name}
            </p>
            <h2 className="font-serif mt-3 text-4xl font-semibold">
              {dict.waitingApprovalTitle}, {guest.name}
            </h2>
            <p className="mt-3 text-sm opacity-80">{dict.waitingApprovalWhy}</p>
            <p className="mt-2 text-sm font-semibold">{dict.waitingApprovalNext}</p>
          </section>
        )}
      </div>
    </main>
  );
}
