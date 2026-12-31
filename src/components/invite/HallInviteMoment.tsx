"use client";

/**
 * The invitation's hall chapter — arrival, doors, reveal, seat lit
 * (Design41 Slice E, spec §3.6 beats 1–4; beat 5 is the EntryCard
 * ticket). 2D-first: the twin is the room, 3D a quiet second tap.
 *
 * Beat 1 ARRIVAL — hall name, city and, when a seat is already the
 * guest's, their readout in words (◆ + seatDisplayLabel, only facts
 * we truly have) sit OUTSIDE the doors, in the DOM at first paint.
 * Information never waits on animation: the twin mounts under the
 * doors from the first frame, never display:none.
 * Beat 2 DOORS — two arch panels in the world material part in
 * 600ms on the one verb, "Step inside"; Skip shows while they part
 * and lands the final frame at once. Reduced-motion guests (and
 * embedded look-only previews, where the place is already named)
 * start on the final frame — no ritual to get past.
 * Beat 3 REVEAL — the twin under a night veil; stage / dance-floor /
 * entrance anchors are SeatMap's own labels, orientation first.
 * Beat 4 SEAT LIT — the veil opens around the guest's table (gold
 * ring + ◆ readout already in words above), the entrance path
 * draws once (SeatMap pathSeatId), everything else steps back.
 * No assigned seat: the veil lifts fully — the room, calm.
 *
 * Persona-true: rendered only when the event HAS a hall (caller
 * derives via guest-journey.ts); no hall = no chapter, no ghost.
 * Hall-view-only gets beats 1–3 + venue facts, no seat theatre.
 * 3D stays tap-only lazy (Hall3DView mounts in 3D mode only) and
 * is now ONE quiet verb under the frame — the big outlined button
 * that competed with the room is deleted (§3.7 item 9). Waheed:
 * emotion first (the doorway of the night), measured accent (gold
 * on seam, ◆ and the one verb), one distinct element (the arch
 * doors), one next step per beat, choice diet, calm — still until
 * tapped, one 600ms parting, nothing loops.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { seatDisplayLabel, venueCity, venueName } from "@/lib/i18n-client";
import { eyebrowGold, type TableWithSeats, type Venue, type VenueTheme } from "@/lib/types";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import type { HallMomentMode } from "@/lib/shared/guest-journey";
import { worldCtaStyle } from "./world-cta";

const clampPct = (n: number) => Math.min(92, Math.max(8, n));

export default function HallInviteMoment({
  venue,
  theme,
  tables,
  mode,
  focusTableLabel = null,
  mySeatIds,
  embedded = false,
}: {
  venue: Venue;
  theme: VenueTheme;
  /** Real tables when seating exists; empty for hall-view (the
   *  venue's own layout draws the shape). */
  tables: TableWithSeats[];
  mode: HallMomentMode;
  /** The guest's chosen table — 3D opens looking from it. */
  focusTableLabel?: string | null;
  mySeatIds?: Set<string>;
  /** Inside a section that already names the place (ceremony
   *  location, film hall, sample): final frame at once, twin +
   *  quiet 3D only, no repeated name/photo, no doors ritual. */
  embedded?: boolean;
}) {
  const { dict, lang } = useLang();
  const [threeDStatus, setThreeDStatus] = useState({
    available: false,
    failed: false,
    mode: "2d" as "2d" | "3d",
  });
  const handleThreeDStatus = useCallback(
    (s: { available: boolean; failed: boolean; mode: "2d" | "3d" }) => {
      setThreeDStatus((prev) =>
        prev.available === s.available && prev.failed === s.failed && prev.mode === s.mode
          ? prev
          : s,
      );
    },
    [],
  );
  const [threeDRequest, setThreeDRequest] = useState(0);

  // Doors: closed only for the standalone chapter. `parting` is the
  // 600ms window where Skip is visible; `instant` (Skip or reduced
  // motion) removes the transition so the final frame lands at once.
  const [entered, setEntered] = useState(embedded);
  const [parting, setParting] = useState(false);
  const [instant, setInstant] = useState(embedded);
  const partTimer = useRef<number | null>(null);
  const doorsRef = useRef<HTMLButtonElement | null>(null);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const threeDRef = useRef<HTMLButtonElement | null>(null);
  // Keyboard focus must never sit on the parted (invisible) doors:
  // it moves to Skip while they part, then to the 3D verb / doors'
  // section once Skip lands the final frame (finish3).
  useEffect(() => {
    if (parting && document.activeElement === doorsRef.current) {
      skipRef.current?.focus({ preventScroll: true });
    }
  }, [parting]);
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setInstant(true);
      setEntered(true);
    }
    return () => {
      if (partTimer.current) window.clearTimeout(partTimer.current);
    };
  }, []);
  const stepInside = useCallback(() => {
    setEntered(true);
    setParting(true);
    partTimer.current = window.setTimeout(() => setParting(false), 600);
  }, []);
  const skipDoors = useCallback(() => {
    if (partTimer.current) window.clearTimeout(partTimer.current);
    setInstant(true);
    setEntered(true);
    setParting(false);
    // Skip unmounts on this tap — hand focus to the next verb
    // instead of dropping it on <body>.
    requestAnimationFrame(() => threeDRef.current?.focus({ preventScroll: true }));
  }, []);

  // The preview is the room's SHAPE, not its live availability:
  // other guests' holds/bookings are not the invitation's story and
  // burgundy without a legend is jargon. The guest's own chosen
  // seat keeps its ring so "from your seat" is visible in 2D too.
  const previewTables = useMemo<TableWithSeats[]>(() => {
    const source = tables.length > 0 ? tables : layoutTablesForVenue(venue);
    return source.map((t) => ({
      ...t,
      seats: t.seats.map((s) =>
        mySeatIds?.has(s.id)
          ? s
          : { ...s, status: "FREE" as const, heldByGuestId: null, bookedByGuestId: null },
      ),
    }));
  }, [tables, venue, mySeatIds]);

  // Beat 1/4 facts: the guest's own seat, in words, from real data
  // only. No seat assigned = no readout, no invented proximity.
  const mySeat = useMemo(() => {
    if (!mySeatIds || mySeatIds.size === 0) return null;
    for (const t of tables) {
      const seat = t.seats.find((s) => mySeatIds.has(s.id));
      if (seat) return { table: t, seat };
    }
    return null;
  }, [tables, mySeatIds]);
  const mySeatId = mySeat?.seat.id ?? null;
  // Night-veil opening around the guest's table (plan x 0–100,
  // y 0–130 → frame %). Approximate by design: a glow, not a claim.
  const litX = mySeat ? clampPct(mySeat.table.x) : 50;
  const litY = mySeat ? clampPct((mySeat.table.y / 130) * 100) : 50;

  const gold = eyebrowGold(theme);
  const arrivalLine = mySeat
    ? dict.hallArrivalTableWaiting
    : mode === "view"
      ? dict.hallMomentViewSub
      : dict.hallMomentPreviewSub;
  const quietThreeDLabel =
    mode === "from-seat" ? dict.hallMomentFromSeat : dict.view3D;

  return (
    <section
      data-hall-moment={mode}
      aria-label={venueName(venue, lang)}
      className={embedded ? "mx-auto w-full max-w-md text-center" : "mx-auto mt-14 w-full max-w-md text-center"}
    >
      {/* Merged framing (Invite35 Lane D): one header grammar in
          both placements — same eyebrow, same arrival line. The
          venue name/city render only standalone; embedded, the
          place chapter above already names it (no repeat). */}
      <div data-hall-framing>
        <p className="eyebrow" style={{ color: theme.muted }}>
          {dict.hallMomentEyebrow}
        </p>
        {!embedded && (
          <>
            <h2 className="mt-3 break-words font-extrabold tracking-tight text-3xl">
              <bdi>{venueName(venue, lang)}</bdi>
            </h2>
            {venueCity(venue, lang) && (
              <p className="mt-1 text-sm" style={{ color: theme.muted }}>
                <bdi>{venueCity(venue, lang)}</bdi>
              </p>
            )}
          </>
        )}
        <p className="mt-2 text-[15px] leading-relaxed" style={{ color: theme.muted }}>
          {arrivalLine}
        </p>
      </div>
      {mySeat && (
        <p data-hall-seat-readout className="mt-1 text-base font-bold">
          <span aria-hidden style={{ color: gold }}>◆</span>{" "}
          <bdi>
            {seatDisplayLabel(mySeat.table.kind, mySeat.table.displayName ?? mySeat.table.label, mySeat.seat.label, dict)}
          </bdi>
        </p>
      )}
      <div
        className="relative mt-6 overflow-hidden border shadow-sm"
        style={{
          borderColor: `${theme.gold}59`,
          background: theme.surface,
          borderRadius: "1.5rem",
          boxShadow: "0 18px 44px -28px rgba(59,42,30,.45)",
        }}
      >
        {!embedded && venue.photo && (
          <div className="relative aspect-[21/9] overflow-hidden">
            <Image
              src={venue.photo}
              alt={venueName(venue, lang)}
              width={800}
              height={343}
              loading="lazy"
              unoptimized={venue.photo.startsWith("data:")}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="photo-scrim absolute inset-0" aria-hidden />
          </div>
        )}
        <div className="relative px-3 pb-3 pt-4">
          <SeatMap
            tables={previewTables}
            theme={theme}
            features={venue.features}
            mySeatIds={mySeatIds}
            showLegend={false}
            viewOnly3D
            hideThreeDPill
            open3DSignal={threeDRequest}
            open3DFocusLabel={focusTableLabel}
            onThreeDStatus={handleThreeDStatus}
            pathSeatId={mySeatId}
          />
          {/* Beat 3/4: the night veil. Darkens the room so anchors
              read first; opens around the guest's table so their
              seat is the one lit object. No seat = veil lifts. */}
          <div
            data-hall-night-veil
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              opacity: entered ? 1 : 0,
              transition: instant ? "none" : "opacity 600ms ease",
              background: mySeat
                ? `radial-gradient(circle at ${litX}% ${litY}%, transparent 0 16%, rgba(43,29,16,.27) 46%)`
                : "radial-gradient(circle at 50% 46%, transparent 0 58%, rgba(43,29,16,.13) 100%)",
            }}
          />
          {/* Beat 2: the arch doors. Decorative panels over a twin
              that is already in the DOM; the whole doorway is the
              one 44px+ tap target carrying the one verb. */}
          {!embedded && (
            <button
              ref={doorsRef}
              type="button"
              data-hall-doors
              onClick={entered ? undefined : stepInside}
              aria-label={dict.hallArrivalStepInside}
              tabIndex={entered ? -1 : 0}
              className={`absolute inset-0 block h-full w-full cursor-pointer ${entered && !parting ? "invisible" : ""}`}
              style={{ pointerEvents: entered ? "none" : "auto" }}
            >
              {(["start", "end"] as const).map((side) => (
                <span
                  key={side}
                  aria-hidden
                  className="absolute inset-y-0 block w-1/2"
                  style={{
                    [side === "start" ? "insetInlineStart" : "insetInlineEnd"]: 0,
                    background: `linear-gradient(${side === "start" ? "to left" : "to right"}, ${theme.surface} 78%, ${theme.gold}26)`,
                    borderInlineEnd: side === "start" ? `1px solid ${theme.gold}80` : undefined,
                    borderInlineStart: side === "end" ? `1px solid ${theme.gold}80` : undefined,
                    // Panels part OUTWARD: in RTL the start panel
                    // sits on the right, so its sign flips.
                    transform: entered
                      ? `translateX(${(side === "start") === (lang !== "ar") ? "-102%" : "102%"})`
                      : "translateX(0)",
                    transition: instant ? "none" : "transform 600ms ease",
                  }}
                >
                  {/* Inner arch line-art: each panel carries half
                      the doorway, meeting at the seam — material,
                      not a blank shutter. */}
                  <span
                    aria-hidden
                    className="absolute inset-y-5 block border"
                    style={{
                      [side === "start" ? "insetInlineStart" : "insetInlineEnd"]: "14%",
                      [side === "start" ? "insetInlineEnd" : "insetInlineStart"]: 0,
                      borderColor: `${theme.gold}4d`,
                      borderInlineEnd: side === "start" ? "none" : undefined,
                      borderInlineStart: side === "end" ? "none" : undefined,
                      // Curve on the outer corner; mirrors in RTL
                      // where the start panel sits on the right.
                      borderRadius:
                        (side === "start") === (lang !== "ar")
                          ? "999px 0 0 0"
                          : "0 999px 0 0",
                    }}
                  />
                </span>
              ))}
              <span
                aria-hidden
                className="absolute left-1/2 top-[38%] -translate-x-1/2 text-lg"
                style={{ color: gold, opacity: entered ? 0 : 1, transition: instant ? "none" : "opacity 200ms ease" }}
              >
                ◆
              </span>
              <span
                className="absolute bottom-5 left-1/2 flex min-h-11 -translate-x-1/2 items-center whitespace-nowrap rounded-full px-6 py-2.5 text-[15px] font-bold"
                style={{ ...worldCtaStyle(theme), opacity: entered ? 0 : 1, transition: instant ? "none" : "opacity 200ms ease" }}
              >
                {dict.hallArrivalStepInside}
              </span>
            </button>
          )}
          {parting && !instant && (
            <button
              ref={skipRef}
              type="button"
              onClick={skipDoors}
              className="chrome-btn-secondary absolute bottom-3 end-3 z-10 flex min-h-11 items-center px-4 py-2 text-sm shadow-sm"
            >
              {dict.hallArrivalSkip}
            </button>
          )}
        </div>
      </div>
      {/* Beat 4's optional second tap: one quiet verb, only once the
          guest is inside (or in an embedded final frame). */}
      {entered && threeDStatus.available && threeDStatus.mode === "2d" && (
        <button
          ref={threeDRef}
          type="button"
          onClick={() => setThreeDRequest((n) => n + 1)}
          className="chrome-btn-secondary mx-auto mt-3 flex min-h-11 items-center px-5 py-2 text-[15px]"
        >
          {quietThreeDLabel}
        </button>
      )}
    </section>
  );
}
