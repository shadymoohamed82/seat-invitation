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
import { useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice, HoldTimer } from "@/components/ui";
import { venueName } from "@/lib/i18n";
import type { SeatView, TableWithSeats, Venue, VenueTheme } from "@/lib/types";

export interface MapNotice {
  title: string;
  reason?: string;
  action?: string;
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
}) {
  const { dict, lang } = useLang();
  const [showPhoto, setShowPhoto] = useState(false);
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
        {dict.pickYourSeat}
      </h2>
      {/* One line saying what gold and burgundy mean — a first-time
          guest must not have to learn the legend by trial and error. */}
      <p className="mt-2 text-center text-sm opacity-70">{dict.mapHint}</p>
      {/* v2.8 Wave 2 (§c.1): approval mode says so before the guest
          picks — "your seat pick goes to the host for approval". */}
      {approvalMode && (
        <p className="mt-1 text-center text-sm font-semibold">{dict.approvalModeMapLine}</p>
      )}
      {/* v2.6 (P0-3): the hold, explained in plain words on the map
          screen itself — why five minutes, and what happens after. */}
      <p className="mt-1 text-center text-xs opacity-60">{dict.holdExplainer}</p>
      {/* v2.6 (P0-4): step-free / near-entrance tables, named in
          words. (The SeatMap markers themselves are the Frontend
          agent's file — this line carries the same information.) */}
      {tables.some((t) => t.accessible) && (
        <p className="mt-1 text-center text-sm opacity-70">
          {dict.accessStepFreeTables}:{" "}
          <span dir="ltr">
            {tables.filter((t) => t.accessible).map((t) => t.displayName ?? t.label).join(", ")}
          </span>
        </p>
      )}
      {/* v2.4 (item 1): parties of 2+ see the running count, so the
          guest knows to keep tapping until every seat is held. */}
      {partySize > 1 && (
        <p className="mt-2 text-center text-sm font-semibold">
          {dict.seatsHeldProgress
            .replace("{held}", String(heldTotal))
            .replace("{total}", String(partySize))}
          {seatsLeft > 0
            ? ` — ${dict.seatsHeldMore.replace("{remaining}", String(seatsLeft))}`
            : ` — ${dict.seatsHeldDone}`}
        </p>
      )}
      {/* Organizer-provided photo. A CUSTOM venue (v2.3) shows it as
          a banner above the twin map — the "photo + map" screen: the
          real place on top, "Pick your seat" below. A built-in venue
          keeps the small tap-to-view thumbnail (v1.5). v2.23 Scope 4:
          the banner is a fixed 16/10 phone-sized frame (object-cover,
          object-center) with the scrim + frosted caption chip — the
          old banner had no fixed aspect (a tall photo pushed the map
          off-screen) and the caption sat below it on a flat bar. */}
      {venue.photo && venue.isCustom ? (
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
      ) : venue.photo ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowPhoto((v) => !v)}
            className="flex w-full items-center gap-3 rounded-2xl border p-2 text-start"
            style={{ borderColor: `${theme.gold}55` }}
          >
            <Image
              src={venue.photo}
              alt={venueName(venue, lang)}
              width={96}
              height={64}
              loading="lazy"
              unoptimized={venue.photo.startsWith("data:")}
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
            <div className="relative mt-3 aspect-[16/10] overflow-hidden rounded-2xl">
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
        </div>
      ) : null}
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {/* The map is the hero: one soft shadow lifts it off the page. */}
      <div className="mt-4 rounded-3xl shadow-xl">
        <SeatMap
          tables={tables}
          theme={theme}
          features={venue.features}
          mySeatIds={myHeldIds}
          onSeatClick={onSeatClick}
          initialZoomTableLabel={initialZoomTableLabel ?? null}
        />
      </div>
      {myHeld.length > 0 && (
        <div
          className="mt-4 rounded-2xl border p-4 text-center shadow-sm"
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
          <button
            type="button"
            onClick={onConfirm}
            className="btn-gold btn-shimmer mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold"
          >
            {dict.confirmYourSeat}
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onBack}
        className="mt-4 w-full text-sm underline opacity-70"
      >
        ← {dict.backToInvitation}
      </button>
    </section>
  );
}
