"use client";

/**
 * Guest journey, step 2 — the hall twin (seat map).
 * The twin map drawn from the venue's layout data; if the organizer
 * provided a photo of the place, it appears only as a small optional
 * thumbnail the guest can tap to view — never a banner, never
 * render-blocking. A held seat shows the hold bar with its timer and
 * the confirm button; the back link returns to the invitation (not
 * to any dashboard — a guest has no dashboard).
 */
import { useCallback, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice, HoldTimer, PendingSpinner } from "@/components/ui";
import { venueName } from "@/lib/i18n-client";
import type { SeatView, TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import { freeSeatCount, nearestAlternatives } from "@/lib/shared/door-rush";

/** Small 3D-cube mark for the hero button (inline SVG, currentColor — no new asset). */
function CubeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M12 2.5 21 7.5v9l-9 5-9-5v-9l9-5z" />
      <path d="M12 12 21 7.5M12 12v9.5M12 12 3 7.5" />
    </svg>
  );
}

export interface MapNotice {
  title: string;
  reason?: string;
  action?: string;
  /** Wave 4 Slice 4: recovery context — which seat was just taken. */
  code?: string;
  takenSeatId?: string;
}

export default function HallStep({
  tables,
  venue,
  theme,
  myHeld,
  myHeldIds,
  holdExpiresAt,
  partySize,
  bookedCount,
  seatLabelOf,
  notice,
  onSeatClick,
  onConfirm,
  onBack,
  onHoldExpired,
  onDismissNotice,
  approvalMode,
  initialZoomTableLabel,
  pathSeatId,
  pendingSeatId = null,
  shakenSeatId = null,
  recovery,
  viewOnly = false,
  lookOnly = false,
}: {
  tables: TableWithSeats[];
  venue: Venue;
  theme: VenueTheme;
  myHeld: SeatView[];
  myHeldIds: Set<string>;
  holdExpiresAt: string | null;
  /** How many seats this invitation covers (v2.4, item 1). */
  partySize: number;
  /** Seats the host already booked for this guest (VIP) — they count
   *  toward the party size, exactly as holdSeat counts them. */
  bookedCount: number;
  seatLabelOf: (seat: SeatView) => string;
  notice: MapNotice | null;
  onSeatClick: (seat: SeatView) => void;
  onConfirm: () => void;
  onBack: () => void;
  onHoldExpired: () => void;
  onDismissNotice: () => void;
  /** v2.8 Wave 2 (§c.1): in approval mode the map says so under the
   * legend — no guest discovers the dial by waiting in silence. */
  approvalMode?: boolean;
  /** v2.8 Wave 2 (§e.1): "Find my table" opens the map zoomed to
   * this table. Null = no zoom. */
  initialZoomTableLabel?: string | null;
  /** B-PATH: the booked seat "Find my table" walks the path to.
   * When absent the path follows the latest held seat instead. */
  pathSeatId?: string | null;
  /** L-05: the seat whose hold is in flight (optimistic glow) and
   * the seat that just lost the race (shake once) — passed through
   * to SeatMap, which owns the dot classes. */
  pendingSeatId?: string | null;
  shakenSeatId?: string | null;
  /** Wave 4 Slice 4: full/taken recovery — waitlist state + actions. */
  recovery?: {
    waitlisted: boolean;
    onJoinWaitlist: () => void;
    onCheckAgain: () => void;
  };
  /** Persona-true hall view (Shady 2026-12-14): the event has a
   *  hall but seating is off — guests see the hall shape (twin +
   *  3D on tap) and pick nothing. No legend, no hold copy, no
   *  recovery; one continue to confirmation. */
  viewOnly?: boolean;
  /** Slice E: a confirmed guest looking again (find-my-table / see
   *  the hall again) — pure looking: no legend, no hold copy, no
   *  continue-to-confirm; the one way out is back to their card. */
  lookOnly?: boolean;
}) {
  const { dict, lang } = useLang();
  // 3D Option 1: the hero button lives here, above the map; the
  // hold card's "my table in 3D" lives below it. Both open 3D
  // through SeatMap's open-signal (a counter, so two taps on the
  // same table still open). SeatMap reports the offer's state —
  // the hero shows only while 3D is actually available; when it
  // is not, SeatMap's own reason line shows in its place.
  const [threeDStatus, setThreeDStatus] = useState({
    available: false,
    failed: false,
    mode: "2d" as "2d" | "3d",
  });
  const handleThreeDStatus = useCallback(
    (s: { available: boolean; failed: boolean; mode: "2d" | "3d" }) => {
      setThreeDStatus((prev) =>
        prev.available === s.available &&
        prev.failed === s.failed &&
        prev.mode === s.mode
          ? prev
          : s,
      );
    },
    [],
  );
  const [threeDRequest, setThreeDRequest] = useState<{
    n: number;
    focus: string | null;
  }>({ n: 0, focus: null });
  const open3D = useCallback((focus: string | null) => {
    setThreeDRequest((r) => ({ n: r.n + 1, focus }));
  }, []);
  // B-PATH: the golden path walks to the "Find my table" seat when
  // one is given, otherwise to the latest held seat — the seat the
  // guest just picked. The confirm bar slides up with it.
  const pathTargetId =
    pathSeatId ?? myHeld[myHeld.length - 1]?.id ?? null;
  // v2.4 (item 1): the running count — held + reserved, against the
  // party size. A 1-seat guest never sees this line (their flow is
  // one tap → confirm, unchanged).
  const heldTotal = myHeld.length + bookedCount;
  const seatsLeft = Math.max(0, partySize - heldTotal);

  return (
    <section className="rise mt-4">
      {/* v1.5 (P1-6): the "The real place" eyebrow is gone — it claimed
          a photo that was not there. When the organizer provides a
          venue photo, its thumbnail below already says "The place". */}
      <h2 className="font-serif mt-2 text-center text-3xl font-semibold">
        {viewOnly || lookOnly ? dict.hallViewTitle : dict.pickYourSeat}
      </h2>
      {/* One line saying what gold and burgundy mean — a first-time
          guest must not have to learn the legend by trial and error.
          Hall view says the opposite truth: nothing to pick. */}
      <p className="mt-2 text-center text-sm opacity-70">
        {viewOnly || lookOnly ? dict.hallViewHint : dict.mapHint}
      </p>
      {/* 3D Option 1: the hero control — the one way into 3D on
          the hall step. Full width (same 560 px as the map),
          48 px tall, gold-outlined, with the cube mark. 2D stays
          the default: this opens 3D only on a tap, never by
          itself. Shown only while 3D is available and the guest
          is on the 2D map; otherwise SeatMap's reason line shows
          in its place, above the map. */}
      {threeDStatus.available && threeDStatus.mode === "2d" && (
        <button
          type="button"
          onClick={() => open3D(null)}
          className="mx-auto mt-4 flex h-12 w-full max-w-[560px] items-center justify-center gap-3 rounded-2xl border-2 px-4"
          style={{ borderColor: `${theme.gold}aa`, color: theme.ink }}
        >
          <CubeIcon className="h-5 w-5 shrink-0" />
          <span className="text-center leading-tight">
            <span className="block text-[15px] font-bold">{dict.view3D}</span>
            <span className="block text-[11px] opacity-70">
              {viewOnly || lookOnly ? dict.view3DHeroSubView : dict.view3DHeroSub}
            </span>
          </span>
        </button>
      )}
      {/* v2.8 Wave 2 (§c.1): approval mode says so before the guest
          picks — "your seat pick goes to the host for approval". */}
      {!viewOnly && !lookOnly && approvalMode && (
        <p className="mt-1 text-center text-sm font-semibold">{dict.approvalModeMapLine}</p>
      )}
      {/* v2.6 (P0-3): the hold, explained in plain words on the map
          screen itself — why five minutes, and what happens after. */}
      {!viewOnly && !lookOnly && (
        <p className="mt-1 text-center text-xs opacity-60">{dict.holdExplainer}</p>
      )}
      {/* v2.6 (P0-4): step-free / near-entrance tables, named in
          words. (The SeatMap markers themselves are the Frontend
          agent's file — this line carries the same information.) */}
      {!viewOnly && !lookOnly && tables.some((t) => t.accessible) && (
        <p className="mt-1 text-center text-sm opacity-70">
          {dict.accessStepFreeTables}:{" "}
          <span dir="ltr">
            {tables.filter((t) => t.accessible).map((t) => t.displayName ?? t.label).join(", ")}
          </span>
        </p>
      )}
      {/* v2.4 (item 1): parties of 2+ see the running count, so the
          guest knows to keep tapping until every seat is held. */}
      {!viewOnly && !lookOnly && partySize > 1 && (
        <p className="mt-2 text-center text-sm font-semibold">
          {dict.seatsHeldProgress
            .replace("{held}", String(heldTotal))
            .replace("{total}", String(partySize))}
          {seatsLeft > 0
            ? ` — ${dict.seatsHeldMore.replace("{remaining}", String(seatsLeft))}`
            : ` — ${dict.seatsHeldDone}`}
        </p>
      )}
      {/* Organizer-provided photo — the "photo + map" screen: the
          real place on top, "Pick your seat" below. Step 8 (F P9b):
          the banner is the SAME for a built-in hall and a custom
          hall whenever a real photo exists. Content check (pinned
          in tests/platform-feel-step8.test.ts): every built-in
          venue ships with photo: null — a built-in hall never has
          a stock image, so any photo it shows is one the organizer
          uploaded, i.e. a real photo of the place. No thumbnail,
          no enlargement of a stock image: the thumbnail branch is
          gone, and a hall with no photo still shows no photo at all.
          v2.23 Scope 4: the banner is a fixed 16/10 phone-sized
          frame (object-cover, object-center) with the scrim +
          frosted caption chip — the old banner had no fixed aspect
          (a tall photo pushed the map off-screen) and the caption
          sat below it on a flat bar. */}
      {venue.photo && (
        <div className="relative mt-4 aspect-[16/10] overflow-hidden rounded-2xl">
          <Image
            src={venue.photo}
            alt={venueName(venue, lang)}
            width={800}
            height={500}
            loading="lazy"
            unoptimized={venue.photo.startsWith("data:")}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="photo-scrim absolute inset-0" aria-hidden />
          <p className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
            {dict.thePlace}
          </p>
        </div>
      )}
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {!viewOnly && !lookOnly && recovery && (() => {
        const free = freeSeatCount(tables);
        const takenId = notice?.takenSeatId ?? null;
        const alts = takenId ? nearestAlternatives(tables, takenId, seatsLeft) : [];
        const full = seatsLeft > 0 && free < seatsLeft;
        if (!full && alts.length === 0) return null;
        const seatById = new Map(tables.flatMap((t) => t.seats.map((s) => [s.id, s])));
        return (
          <section className="card-live mt-4 p-4" aria-label={full ? dict.rushFullTitle : dict.rushRecoveryTitle}>
            <h3 className="font-serif text-xl font-semibold">
              {full ? dict.rushFullTitle : dict.rushRecoveryTitle}
            </h3>
            <p className="mt-1 text-sm opacity-80">
              {full ? dict.rushFullWhy : dict.rushRecoveryNext}
            </p>
            {!full && alts.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {alts.map((a) => (
                  <button key={a.seatId} type="button"
                    onClick={() => { const s = seatById.get(a.seatId); if (s) onSeatClick(s); }}
                    className="min-h-11 rounded-full border-2 px-4 py-2 text-sm font-bold">
                    {a.sameTable ? `${dict.rushSameTable} · ` : ""}
                    <span dir="ltr">{a.tableLabel} · {a.seatLabel}</span>
                  </button>
                ))}
              </div>
            )}
            {full && (recovery.waitlisted ? (
              <p className="mt-3 text-sm font-semibold" role="status">{dict.rushWaitlisted}</p>
            ) : (
              <button type="button" onClick={recovery.onJoinWaitlist}
                className="btn-gold mt-3 min-h-12 w-full rounded-full px-6 py-3 text-base font-bold">
                {dict.rushJoinWaitlist}
              </button>
            ))}
            {full && (
              <button type="button" onClick={recovery.onCheckAgain}
                className="pill-action mt-2 min-h-11 w-full rounded-full border px-6 py-2.5 text-sm font-bold">
                {dict.rushCheckAgain}
              </button>
            )}
          </section>
        );
      })()}
      {/* The map is the hero: one soft shadow lifts it off the page. */}
      <div className="mt-4 rounded-3xl shadow-xl">
        <SeatMap
          tables={tables}
          theme={theme}
          features={venue.features}
          mySeatIds={viewOnly && !lookOnly ? undefined : myHeldIds}
          onSeatClick={viewOnly || lookOnly ? undefined : onSeatClick}
          showLegend={!viewOnly && !lookOnly}
          viewOnly3D={viewOnly || lookOnly}
          hideThreeDPill
          pendingSeatId={pendingSeatId}
          shakenSeatId={shakenSeatId}
          initialZoomTableLabel={initialZoomTableLabel ?? null}
          open3DSignal={threeDRequest.n}
          open3DFocusLabel={threeDRequest.focus}
          onThreeDStatus={handleThreeDStatus}
          pathSeatId={pathTargetId}
        />
      </div>
      {/* L-05: while a hold is in flight and no seat is held yet,
          the confirm bar slides up with a PENDING state — the gold
          sweep + spinner + the specific verb — instead of silence.
          The bar never claims the seat: it says "Holding…", and the
          real confirm button only appears once the server has held
          a seat (myHeld above). */}
      {!viewOnly && !lookOnly && pendingSeatId && myHeld.length === 0 && (
        <div
          className="btn-shimmer mt-4 rounded-2xl border p-4 text-center shadow-sm"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
          aria-busy="true"
        >
          <p className="inline-flex items-center justify-center gap-2 text-sm font-semibold">
            <PendingSpinner />
            {dict.pendingHoldingSeat}
          </p>
        </div>
      )}
      {!viewOnly && !lookOnly && myHeld.length > 0 && (
        <div
          className="night-bar-rise mt-4 rounded-2xl border p-4 text-center shadow-sm"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <p className="font-semibold">
            {myHeld.map((s) => seatLabelOf(s)).join(", ")}
          </p>
          {holdExpiresAt && (
            <p className="mt-1 text-sm">
              <HoldTimer expiresAt={holdExpiresAt} onExpire={onHoldExpired} />
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onConfirm}
              className="btn-gold btn-shimmer flex-1 rounded-full px-6 py-3.5 text-sm font-bold"
            >
              {dict.confirmYourSeat}
            </button>
            {/* 3D Option 1: the high-intent moment — right after
                the pick, the guest is offered their own table in
                3D, focused on the held table. Beside confirm on
                wide screens, under it on a phone. The hold timer
                keeps running and confirm stays visible under the
                3D view, exactly as today. B-ordering: the golden
                path draws on 2D first (not in this head yet); this
                offer only appears once the hold — and its card —
                has landed, never stacked on another motion.
                Hidden while the guest is already in 3D — the
                toolbar's "Find my table" does the re-focus there. */}
            {threeDStatus.available && threeDStatus.mode === "2d" && (
              <button
                type="button"
                onClick={() => open3D(myHeld[0]?.tableLabel ?? null)}
                className="flex-1 rounded-full border-2 px-6 py-3.5 text-sm font-bold"
                style={{ borderColor: `${theme.gold}aa`, color: theme.ink }}
              >
                {dict.viewMyTable3D}
              </button>
            )}
          </div>
        </div>
      )}
      {viewOnly && !lookOnly && (
        <button
          type="button"
          onClick={onConfirm}
          className="btn-gold btn-shimmer mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold"
        >
          {dict.hallViewContinue}
        </button>
      )}
      <button
        type="button"
        onClick={onBack}
        className="mt-4 w-full text-sm underline opacity-70"
      >
        <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {lookOnly ? dict.backToYourCard : dict.backToInvitation}
      </button>
    </section>
  );
}
