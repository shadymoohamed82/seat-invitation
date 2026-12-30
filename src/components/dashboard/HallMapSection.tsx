"use client";

/**
 * Design42 S5 — the hall row + focused hall surface. Occasion
 * Home carries one status row (tables · seats taken, units
 * named); tap 1 opens the surface and the live map leads it —
 * the SeatMap twin, step-free tables line, and the two VIP tap
 * hints. The five seating tools (SeatingSections) render under
 * the map only while this surface is open: seating ops are two
 * taps from Home, never five cards in its scroll. Deep links
 * (#vip/#swap/#place-hall) and the VIP pick-a-guest flow open
 * the surface themselves — an anchor never lands collapsed.
 * Hall-view occasions (venue, no seating) get the same row and
 * map with no tool ghost beneath.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import type { SeatView, TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import { tablesForHallView, type HallSection, type HallView } from "@/lib/shared/hall-sections";
import { selectedSeatLabel } from "./dashboardDerived";
import {
  hallSurfaceForHash, openHall, toggleHall, useHallSurface,
} from "./hall-surface";

/**
 * Step 8 (F P2), pure so the test can prove it without a DOM: which
 * seats became booked between two polls. The same diff pattern as
 * changedStatKeys in StatsSection — only a seat that flipped from
 * free to booked pulses, never the already-booked seats, never on
 * the first load (prev null), never a seat that was freed.
 */
export function newlyBookedSeatIds(
  prev: Pick<SeatView, "id" | "bookedByGuestId">[] | null,
  next: Pick<SeatView, "id" | "bookedByGuestId">[],
): string[] {
  if (!prev) return [];
  const prevById = new Map(prev.map((s) => [s.id, s.bookedByGuestId]));
  return next
    .filter((s) => s.bookedByGuestId !== null && prevById.get(s.id) == null)
    .map((s) => s.id);
}

export default function HallMapSection({
  eventId,
  venue,
  tables,
  seats,
  theme,
  assignGuestId,
  selectedSeatId,
  onSeatClick,
  layoutLocked,
  hallSections = null,
  /** Living Demo (D-LD2): the demo dashboard only — the legend line
   * under the map ("Gold is free · Burgundy is taken — N taken so
   * far"), counted from the booked seats on this render. Real events
   * show no such line. */
  showSampleLegend = false,
}: {
  eventId: string;
  venue: Venue;
  tables: TableWithSeats[];
  seats: SeatView[];
  theme: VenueTheme;
  assignGuestId: string;
  selectedSeatId: string | null;
  onSeatClick: (seat: SeatView) => void;
  /** True when the first guest has booked — a custom hall's map is
   * locked then (v2.3, §3.3) and the edit entry point hides. */
  layoutLocked: boolean;
  /** E11: separated halls — the twin shows ONE hall at a time. */
  hallSections?: HallSection[] | null;
  showSampleLegend?: boolean;
}) {
  const { dict, lang } = useLang();
  const surface = useHallSurface(eventId);
  // Deep link into the surface (#vip from Needs-you, #swap,
  // #place-hall): open at the right tool, on mount and on
  // in-page hash taps alike.
  useEffect(() => {
    const applyHash = () => {
      const target = hallSurfaceForHash(window.location.hash, eventId);
      if (target) openHall(eventId, target.tool);
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, [eventId]);
  // Picking a VIP guest means tapping their seat on this map —
  // the surface opens itself so the tap target is never hidden.
  useEffect(() => {
    if (assignGuestId) openHall(eventId, "vip");
  }, [assignGuestId, eventId]);
  const [hallView, setHallView] = useState<HallView>("men");
  const viewTables = tablesForHallView(tables, hallSections, hallView);
  const hasUnassigned = tables.some((t) => t.sectionId !== "men" && t.sectionId !== "women");
  // Step 8 (F P2): the live map pulse — the diff between the
  // previous poll's seats and this render's, same ref/effect
  // pattern as StatsSection's flash keys. The set only grows with
  // newly booked seats; the pulse itself is a once-animation, so a
  // seat that keeps the class after its 900 ms simply looks booked.
  const prevSeatsRef = useRef<SeatView[] | null>(null);
  const [pulseSeatIds, setPulseSeatIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  useEffect(() => {
    const fresh = newlyBookedSeatIds(prevSeatsRef.current, seats);
    if (fresh.length > 0) {
      setPulseSeatIds((prev) => new Set([...prev, ...fresh]));
    }
    prevSeatsRef.current = seats;
  }, [seats]);
  const taken = seats.filter((x) => x.status === "BOOKED").length;
  return (
    <>
      <button type="button" data-hall-row aria-expanded={surface.open}
        aria-controls="hall-surface" onClick={() => toggleHall(eventId)}
        className="flex min-h-14 w-full items-center gap-3 border-t py-3 text-start focus-visible:outline focus-visible:outline-2"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">{dict.hallMap}</span>
          <span className="chrome-ink-2 block text-sm">
            {seats.length > 0
              ? dict.hallRowFact
                  .replace("{tables}", String(tables.length))
                  .replace("{taken}", String(taken))
                  .replace("{total}", String(seats.length))
              : <bdi>{venue.name}</bdi>}
          </span>
        </span>
        <span aria-hidden className={`chrome-ink-2 motion-safe:transition-transform ${surface.open ? "rotate-180" : ""}`}>⌄</span>
      </button>
      {surface.open && (
    <section id="hall-surface" className="card-live mt-2 p-4" data-hall-surface data-hall-room>
      {/* v2.23 Scope 4: the venue photo is a full-width 16/10 banner
          with the scrim + frosted caption chip — the old 128×80
          thumbnail was too small to read the place from. */}
      {hallSections && (
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={dict.sepHallsTitle}>
          {hallSections.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={hallView === s.id}
              onClick={() => setHallView(s.id)}
              className={hallView === s.id ? "min-h-11 rounded-full border-2 px-4 py-2 text-sm font-bold" : "min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"}>
              {lang === "ar" ? s.labelAr : s.labelEn}
            </button>
          ))}
          {hasUnassigned && (
            <button type="button" role="radio" aria-checked={hallView === "unassigned"}
              onClick={() => setHallView("unassigned")}
              className={hallView === "unassigned" ? "min-h-11 rounded-full border-2 px-4 py-2 text-sm font-bold" : "min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"}>
              {dict.sepHallsNoHall}
            </button>
          )}
        </div>
      )}
      <div className="mt-4">
        <SeatMap
          tables={viewTables}
          theme={theme}
          features={venue.features}
          selectedSeatIds={selectedSeatId ? new Set([selectedSeatId]) : new Set()}
          onSeatClick={assignGuestId ? onSeatClick : undefined}
          viewOnly3D
          pulseSeatIds={pulseSeatIds}
          // Premium round (Step 9, D-C4a): this map lives in the dark
          // .card-live surface, so the chrome (3D pill, legend) uses
          // the card's ivory ink, not the venue theme's ink — a light
          // venue theme's dark ink is unreadable on the dark card.
          chromeInk="var(--card-live-ink)"
        />
      </div>
      {/* Custom hall (v2.3, §3.3): the map is editable from
          Settings. v2.5 (A12): a booked map is no longer frozen —
          the host may still edit it WITH a warning (booked guests
          keep their seats when the new map has them), so the entry
          point stays and the screen says what editing does. */}
      {/* Seats-taken fact lives once, on the hall row above. */}
      {venue.isCustom && (
        <p className="mt-3">
          <Link
            href="#settings-map"
            className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
          >
            {dict.editMap}
          </Link>
          {layoutLocked && (
            <span className="mt-1 block text-sm text-[var(--card-live-ink)]">{dict.mapLockedEdit}</span>
          )}
        </p>
      )}
      {/* Living Demo (D-LD2): the legend line under the map, demo
          only — one line that turns the sparse map into a story of
          filling. The count is the booked seats on this render, so
          a visitor's own booking moves it too. No per-seat sample
          tag, no special seat colour, no legend entry for samples:
          booked burgundy is booked burgundy. */}
      {showSampleLegend && (
        <p className="mt-3 text-sm text-[var(--card-live-ink)]">
          {dict.demoHallLegend.replace(
            "{taken}",
            String(seats.filter((s) => s.status === "BOOKED").length),
          )}
        </p>
      )}
      {/* v1.5 (P0-2): the two hints below were bg-amber-50 — a light
          amber box with ivory text on the dark Summit theme. They
          are gold-tinted now, so the text is always the theme's
          ink on the theme. */}
      {viewTables.some((t) => t.accessible) && (
        <p className="mt-3 text-sm text-[var(--card-live-ink)]">
          {dict.accessStepFreeTables}:{" "}
          <span dir="ltr">
            {viewTables.filter((t) => t.accessible).map((t) => t.displayName ?? t.label).join(", ")}
          </span>
        </p>
      )}
      {assignGuestId && !selectedSeatId && (
        <p className="mt-3 rounded-xl border p-3 text-sm font-semibold" style={{ background: `${theme.gold}22`, borderColor: `${theme.gold}44` }}>
          {dict.vipTapSeat}
        </p>
      )}
      {assignGuestId && selectedSeatId && (
        <p className="mt-3 rounded-xl border p-3 text-sm font-semibold" style={{ background: `${theme.gold}22`, borderColor: `${theme.gold}44` }}>
          {dict.vipSelectedSeat}:{" "}
          {selectedSeatLabel(seats, selectedSeatId)}
        </p>
      )}
    </section>
      )}
    </>
  );
}
