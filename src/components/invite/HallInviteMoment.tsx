"use client";

/**
 * The invitation's hall moment (slice E) — the 2D twin preview with
 * one tap into 3D, inside the invitation itself.
 *
 * Before this, the hall lived only AFTER the reply CTA: a wedding
 * that turned the hall on (view + 3D, no seating, no QR) showed a
 * line of text promising a map ("the map on your invitation shows
 * it") and no map; a company guest met the room for the first time
 * on the pick screen. Now the invitation carries the room: the real
 * twin shape (the venue's own layout, never invented), calm and
 * look-only — no legend, no booked burgundy to decode, nothing to
 * pick here — and ONE gold-outlined tap, "Step inside in 3D", or
 * "See it from your seat" when the guest's seat is already chosen.
 *
 * Persona-true: rendered only when the event HAS a hall (the caller
 * derives that from data via guest-journey.ts); no hall = no section,
 * no dead button. 3D is tap-only and lazy — Hall3DView mounts only
 * in 3D mode, so the three.js chunk never touches a guest who only
 * reads the invitation; reduced-motion guests get the camera jump
 * Hall3D already honours. Waheed: emotion first (the room where the
 * night happens, before mechanics), one distinct element (the twin
 * in its arch frame), one next step (the 3D tap; the reply CTA
 * below stays the page's primary action), choice diet (no second
 * 3D pill — the toolbar's small pill is suppressed here).
 */
import { useCallback, useMemo, useState } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { venueCity, venueName } from "@/lib/i18n-client";
import { eyebrowGold, type TableWithSeats, type Venue, type VenueTheme } from "@/lib/types";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import type { HallMomentMode } from "@/lib/shared/guest-journey";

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
   *  location, film hall): twin + 3D only, no repeated name/photo. */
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

  const gold = eyebrowGold(theme);
  const buttonLabel = mode === "from-seat" ? dict.hallMomentFromSeat : dict.hallMomentStepInside;
  const buttonSub =
    mode === "from-seat"
      ? dict.hallMomentFromSeatSub
      : mode === "view"
        ? dict.hallMomentViewSub
        : dict.hallMomentPreviewSub;

  return (
    <section
      data-hall-moment={mode}
      aria-label={venueName(venue, lang)}
      className={embedded ? "mx-auto w-full max-w-md text-center" : "mx-auto mt-14 w-full max-w-md text-center"}
    >
      {!embedded && (<>
      <p className="eyebrow" style={{ color: gold }}>
        {dict.hallMomentEyebrow}
      </p>
      <h2 className="mt-3 break-words font-serif text-3xl font-semibold">
        <bdi>{venueName(venue, lang)}</bdi>
      </h2>
      {venueCity(venue, lang) && (
        <p className="mt-1 text-sm" style={{ color: theme.muted }}>
          <bdi>{venueCity(venue, lang)}</bdi>
        </p>
      )}
      </>)}
      <div
        className="mt-6 overflow-hidden border shadow-sm"
        style={{
          borderColor: `${theme.gold}59`,
          background: theme.surface,
          borderRadius: "999px 999px 18px 18px",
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
        <div className="px-3 pb-3 pt-4">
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
          />
        </div>
      </div>
      {threeDStatus.available && threeDStatus.mode === "2d" && (
        <button
          type="button"
          onClick={() => setThreeDRequest((n) => n + 1)}
          className="mx-auto mt-4 flex min-h-12 w-full max-w-[560px] items-center justify-center gap-3 rounded-2xl border-2 px-4 py-2"
          style={{ borderColor: `${theme.gold}aa`, color: theme.ink }}
        >
          <CubeIcon className="h-5 w-5 shrink-0" />
          <span className="text-center leading-tight">
            <span className="block text-[15px] font-bold">{buttonLabel}</span>
            <span className="block text-[11px] opacity-70">{buttonSub}</span>
          </span>
        </button>
      )}
    </section>
  );
}
