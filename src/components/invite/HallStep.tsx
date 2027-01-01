"use client";

/**
 * Guest journey, step 2 — the hall twin (seat map), Design41
 * Slice E order: orientation + the task lead. The map is the hero;
 * the old hero 3D button above it is deleted (§3.7 item 9) — 3D is
 * the quiet second tap after a seat is held (or under the map in
 * hall-view), never a competitor to picking. The organizer's venue
 * photo sits below the map as the arrival keepsake, never pushing
 * the picking map off a phone screen. A held seat shows the sticky
 * confirm bar (◆ readout in words, hold timer, one primary verb);
 * the back link returns to the invitation (not to any dashboard —
 * a guest has no dashboard).
 */
import { useCallback, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice, HoldTimer, PendingSpinner } from "@/components/ui";
import { venueName } from "@/lib/i18n-client";
import type { SeatView, TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import { freeSeatCount, nearestAlternatives } from "@/lib/shared/door-rush";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import { worldCtaStyle } from "./world-cta";

export interface MapNotice {
  title: string;
  reason?: string;
  action?: string;
  /** Wave 4 Slice 4: recovery context — which seat was just taken. */
  code?: string;
  takenSeatId?: string;
}

export default function HallStep({
  tables: passedTables,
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
  // Hall-view (venue, seating off): the twin draws the venue's own
  // layout as free preview tables. Derived HERE, inside this lazy
  // chunk (CI513 bundle root fix) — InviteFlow is first load for
  // every guest, and venue-layout pulls the layout-generation
  // graph a confirmation-only guest must never download.
  const tables = viewOnly ? layoutTablesForVenue(venue) : passedTables;
  // Design41 Slice E: no hero 3D button. The quiet verbs — under
  // the map in hall-view, in the sticky confirm bar after a pick —
  // open 3D through SeatMap's open-signal (a counter, so two taps
  // on the same table still open). SeatMap reports the offer's
  // state; the verbs show only while 3D is actually available and
  // the guest is on the 2D map, otherwise SeatMap's reason line
  // shows in their place.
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
      <h2 className="font-extrabold tracking-tight mt-2 text-center text-3xl">
        {viewOnly || lookOnly ? dict.hallViewTitle : dict.pickYourSeat}
      </h2>
      {/* One line saying what gold and burgundy mean — a first-time
          guest must not have to learn the legend by trial and error.
          Hall view says the opposite truth: nothing to pick. */}
      <p className="mt-2 text-center text-sm opacity-70">
        {viewOnly || lookOnly ? dict.hallViewHint : dict.mapHint}
      </p>
      {/* v2.8 Wave 2 (§c.1): approval mode says so before the guest
          picks — "your seat pick goes to the host for approval". */}
      {!viewOnly && !lookOnly && approvalMode && (
        <p className="mt-1 text-center text-sm font-semibold">{dict.approvalModeMapLine}</p>
      )}
      {/* v2.6 (P0-3): the hold, explained in plain words on the map
          screen itself — why five minutes, and what happens after. */}
      {!viewOnly && !lookOnly && (
        <p className="mt-1 text-center text-[13px] opacity-75">{dict.holdExplainer}</p>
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
        /* Capacity as one bento chip: count + unit + what's left,
           tabular so the number never jitters as seats are held. */
        <p className="mt-3 text-center">
          <span
            className="card-live inline-flex min-h-11 items-center px-5 py-2 text-sm font-bold tabular-nums"
            style={{ borderRadius: 999 }}
          >
            {dict.seatsHeldProgress
              .replace("{held}", String(heldTotal))
              .replace("{total}", String(partySize))}
            {seatsLeft > 0
              ? ` — ${dict.seatsHeldMore.replace("{remaining}", String(seatsLeft))}`
              : ` — ${dict.seatsHeldDone}`}
          </span>
        </p>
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
            <h3 className="font-extrabold tracking-tight text-xl">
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
                className="mt-3 min-h-12 w-full rounded-full px-6 py-3 text-base font-bold" style={worldCtaStyle(theme)}>
                {dict.rushJoinWaitlist}
              </button>
            ))}
            {full && (
              <button type="button" onClick={recovery.onCheckAgain}
                className="btn-secondary mt-2 min-h-11 w-full rounded-full border px-6 py-2.5 text-sm font-bold">
                {dict.rushCheckAgain}
              </button>
            )}
          </section>
        );
      })()}
      {/* The map is the hero, framed like the hall-arrival scene:
          an inset hairline ring + soft lift, map first and never
          cropped (no arch over an interactive surface). */}
      <div
        className="mt-4 overflow-hidden rounded-[1.75rem] shadow-xl"
        style={{
          outline: "1px solid var(--gold-hairline)",
          outlineOffset: -1,
          boxShadow: "0 18px 44px -28px rgba(59,42,30,0.45)",
        }}
      >
        <SeatMap
          presentation="canvas"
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
      {/* Beat 4 quiet verb, hall-view/look-only: no seat to pick,
          so 3D waits under the revealed room — one quiet line,
          view copy, never pick copy. Picking guests meet 3D in
          the sticky confirm bar after their seat is held. */}
      {(viewOnly || lookOnly) && threeDStatus.available && threeDStatus.mode === "2d" && (
        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={() => open3D(null)}
            className="mx-auto flex min-h-11 items-center px-4 py-2 text-[15px] font-bold underline underline-offset-4"
            style={{ color: theme.ink }}
          >
            {dict.view3D}
          </button>
          <p className="-mt-1 text-[13px] opacity-75">{dict.view3DHeroSubView}</p>
        </div>
      )}
      {/* Arrival keepsake (Design41 Slice E): the organizer's real
          photo of the place, below the map — emotion after
          orientation, never a banner pushing picking off-screen.
          Built-in venues ship photo: null, so any photo here is
          the organizer's own, never stock. */}
      {venue.photo && (
        <div className="relative mt-4 overflow-hidden rounded-2xl" style={{ background: theme.surface }}>
          <Image
            src={venue.photo}
            alt={venueName(venue, lang)}
            width={800}
            height={343}
            loading="lazy"
            unoptimized={venue.photo.startsWith("data:")}
            className="block h-auto max-h-[70dvh] w-full object-contain"
          />
          <div className="photo-scrim absolute inset-0" aria-hidden />
          <p className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
            {dict.thePlace}
          </p>
        </div>
      )}
      {/* L-05: while a hold is in flight and no seat is held yet,
          the confirm bar slides up with a PENDING state — the gold
          sweep + spinner + the specific verb — instead of silence.
          The bar never claims the seat: it says "Holding…", and the
          real confirm button only appears once the server has held
          a seat (myHeld above). */}
      {!viewOnly && !lookOnly && pendingSeatId && myHeld.length === 0 && (
        <div
          className="btn-shimmer sticky z-10 mt-4 rounded-2xl border p-4 text-center shadow-lg"
          style={{ background: theme.surface, borderColor: `${theme.gold}66`, bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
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
          className="night-bar-rise sticky z-10 mt-4 rounded-2xl border p-4 text-center shadow-lg"
          style={{ background: theme.surface, borderColor: `${theme.gold}66`, bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        >
          <p className="font-semibold">
            <span aria-hidden style={{ color: theme.gold }}>◆</span>{" "}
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
              className="btn-shimmer min-h-12 flex-1 rounded-full px-6 py-3.5 text-sm font-bold" style={worldCtaStyle(theme)}
            >
              {dict.confirmYourSeat}
            </button>
            {/* Beat 4 quiet verb — right after
                the pick, the guest is offered their own table in
                3D, focused on the held table. Beside confirm on
                wide screens, under it on a phone. The hold timer
                keeps running and confirm stays visible under the
                3D view, exactly as today. The golden path has
                already drawn on the 2D map above; this quiet verb
                only appears once the hold — and its bar — has
                landed, never stacked on another motion.
                Hidden while the guest is already in 3D — the
                toolbar's "Find my table" does the re-focus there. */}
            {threeDStatus.available && threeDStatus.mode === "2d" && (
              <button
                type="button"
                onClick={() => open3D(myHeld[0]?.tableLabel ?? null)}
                className="min-h-12 flex-1 rounded-full px-6 py-3.5 text-sm font-bold underline underline-offset-4"
                style={{ color: theme.ink }}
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
          className="btn-shimmer mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold" style={worldCtaStyle(theme)}
        >
          {dict.hallViewContinue}
        </button>
      )}
      <button
        type="button"
        onClick={onBack}
        className="btn-secondary mx-auto mt-3 flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-5 py-2.5 text-sm font-bold"
        style={{ borderColor: `${theme.gold}99`, color: theme.ink }}
      >
        <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {lookOnly ? dict.backToYourCard : dict.backToInvitation}
      </button>
    </section>
  );
}
