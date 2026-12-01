"use client";

/**
 * The hall twin — the seat map drawn from the venue's LAYOUT data
 * (tables, stage, dance floor, entrance). No photo is involved: the map
 * IS the venue. Tables are positioned by their x/y on a 100×130 hall
 * plan (stage at the top, dance floor in the centre, entrance at the
 * bottom). Round tables show their seats as dots around the circle;
 * long tables show seats along both long sides.
 *
 * Seat colours (locked, approved): glowing gold = available,
 * deep burgundy = booked, gold crown = VIP reserved. A seat held by the
 * current guest gets a gold ring; a seat held by someone else pulses.
 *
 * PERFORMANCE: the map is memoised and each seat dot is a memoised
 * component — a live update that changes one seat must not re-render
 * the other 119. Available seats use a flat gold dot with a hairline
 * ring (no blur shadow: a 10px blur on 120 dots is the single most
 * expensive paint on the page); the glow appears only on hover, on the
 * guest's own seats, and in the legend — one or two elements at a time.
 */
import { memo } from "react";
import { useLang } from "./LanguageProvider";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

export interface SeatMapProps {
  tables: TableWithSeats[];
  theme: VenueTheme;
  /** Seat ids the current guest holds (gold ring). */
  mySeatIds?: Set<string>;
  /** Seat ids currently selected in a host flow (e.g. VIP assign). */
  selectedSeatIds?: Set<string>;
  /** Called when an available seat is tapped (guest/host flows). */
  onSeatClick?: (seat: SeatView) => void;
  compact?: boolean;
  showLegend?: boolean;
}

function CrownIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-1.5 9h-15L3 8zm1.8 10h14.4v1.8H4.8V18z" />
    </svg>
  );
}

function seatFill(seat: SeatView, mine: boolean, theme: VenueTheme): string {
  if (seat.status === "BOOKED") return theme.burgundy;
  if (seat.status === "HELD") return mine ? theme.gold : "#A08A5A";
  return theme.gold;
}

/** One seat dot — memoised so a map update only re-renders changed seats. */
const SeatDot = memo(function SeatDot({
  seat,
  mine,
  theme,
  size,
  tableLabel,
}: {
  seat: SeatView;
  mine: boolean;
  theme: VenueTheme;
  size: number;
  tableLabel: string;
}) {
  return (
    <span
      className={[
        "seat-dot block rounded-full border",
        seat.status === "FREE" ? "seat-dot-available" : "",
        mine ? "seat-dot-mine" : "",
        seat.status === "HELD" && !mine ? "seat-dot-held" : "",
      ].join(" ")}
      style={{
        width: size,
        height: size,
        backgroundColor:
          seat.status === "FREE" || mine
            ? theme.gold
            : seatFill(seat, mine, theme),
        borderColor:
          seat.status === "FREE"
            ? "#fff8"
            : seat.status === "BOOKED"
              ? "#00000033"
              : theme.gold,
        opacity: seat.status === "HELD" && !mine ? 0.55 : 1,
      }}
      title={`${tableLabel} · ${seat.label}`}
    />
  );
});

export const SeatMap = memo(function SeatMap({
  tables,
  theme,
  mySeatIds = new Set(),
  selectedSeatIds = new Set(),
  onSeatClick,
  compact = false,
  showLegend = true,
}: SeatMapProps) {
  const { dict } = useLang();

  const hallStyle = {
    "--theme-bg": theme.bg,
    "--theme-ink": theme.ink,
    "--theme-gold": theme.gold,
  } as React.CSSProperties;

  return (
    <div style={hallStyle}>
      <div
        className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-2xl border"
        style={{
          aspectRatio: "100 / 128",
          borderColor: `${theme.gold}55`,
          background: `linear-gradient(180deg, ${theme.bg} 0%, ${theme.bg} 70%, ${theme.ink}18 100%)`,
        }}
      >
        {/* Stage — top */}
        <div
          className="absolute left-1/2 top-[2%] h-[7%] w-[56%] -translate-x-1/2 rounded-md border text-center text-[10px] font-semibold tracking-[0.3em] uppercase flex items-center justify-center"
          style={{ borderColor: `${theme.gold}88`, color: theme.gold, background: `${theme.ink}14` }}
        >
          {dict.stage}
        </div>

        {/* Dance floor — centre */}
        <div
          className="absolute left-1/2 top-1/2 h-[16%] w-[30%] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-dashed flex items-center justify-center text-center text-[10px] tracking-[0.25em] uppercase opacity-70"
          style={{ borderColor: `${theme.gold}66`, color: theme.ink }}
        >
          {dict.danceFloor}
        </div>

        {/* Entrance — bottom */}
        <div
          className="absolute bottom-[1.5%] left-1/2 h-[4%] w-[26%] -translate-x-1/2 rounded-t-md border-b-0 text-center text-[10px] tracking-[0.3em] uppercase flex items-end justify-center pb-0.5 opacity-80"
          style={{ borderColor: `${theme.gold}88`, color: theme.ink }}
        >
          {dict.entrance}
        </div>

        {/* Tables */}
        {tables.map((table) => {
          const left = `${table.x}%`;
          const top = `${table.y}%`;
          const seats = table.seats;
          const isLong = table.kind === "long";
          const widthPct = isLong ? 34 : 17;
          const heightPct = isLong ? 9 : 13.5;
          return (
            <div
              key={table.id}
              className="absolute"
              style={{
                left,
                top,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              {/* Table surface */}
              <div
                className="absolute inset-0 rounded-full border shadow-sm"
                style={{
                  borderRadius: isLong ? "0.6rem" : "50%",
                  borderColor: `${theme.gold}aa`,
                  background: table.vip
                    ? `linear-gradient(135deg, ${theme.gold}33, ${theme.gold}11)`
                    : `${theme.ink}0d`,
                }}
              />
              {table.vip && (
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2"
                  style={{ color: theme.gold }}
                  title={dict.vipReserved}
                  aria-label={dict.vipReserved}
                >
                  <CrownIcon className="h-4 w-4" />
                </span>
              )}
              {/* Table label */}
              <span
                className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tracking-wider"
                style={{ color: theme.ink }}
                dir="ltr"
              >
                {table.label}
              </span>
              {/* Seats */}
              {seats.map((seat, i) => {
                const mine = mySeatIds.has(seat.id);
                const selected = selectedSeatIds.has(seat.id);
                const clickable =
                  !!onSeatClick && (seat.status === "FREE" || mine || selected);
                let px: number, py: number;
                if (isLong) {
                  // Seats along both long sides.
                  const half = Math.ceil(seats.length / 2);
                  const row = i < half ? 0 : 1;
                  const idx = row === 0 ? i : i - half;
                  const count = row === 0 ? half : seats.length - half;
                  px = ((idx + 0.5) / count) * 100;
                  py = row === 0 ? -14 : 114;
                } else {
                  const angle = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
                  px = 50 + 50 * Math.cos(angle) * 1.28;
                  py = 50 + 50 * Math.sin(angle) * 1.28;
                }
                const size = compact ? 12 : 18;
                const dot = (
                  <SeatDot
                    seat={seat}
                    mine={mine}
                    theme={theme}
                    size={size}
                    tableLabel={table.label}
                  />
                );
                const key = seat.id;
                // Hit area 36px (dot is 18px): a guest books in seconds
                // without thinking, so the tap target must be forgiving.
                const hit = 36;
                if (clickable) {
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onSeatClick(seat)}
                      className="absolute flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2"
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        width: hit,
                        height: hit,
                        transform: "translate(-50%, -50%)",
                      }}
                      aria-label={`${table.label}, ${seat.label}`}
                    >
                      {dot}
                    </button>
                  );
                }
                return (
                  <span
                    key={key}
                    className="absolute flex items-center justify-center"
                    style={{
                      left: `${px}%`,
                      top: `${py}%`,
                      width: hit,
                      height: hit,
                      transform: "translate(-50%, -50%)",
                    }}
                    aria-label={`${table.label}, ${seat.label}`}
                  >
                    {dot}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      {showLegend && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs" style={{ color: theme.ink }}>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: theme.gold, boxShadow: `0 0 8px ${theme.gold}` }} />
            {dict.free}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: theme.burgundy }} />
            {dict.booked}
          </span>
          <span className="flex items-center gap-1.5">
            <CrownIcon className="h-3.5 w-3.5" />
            {dict.vipReserved}
          </span>
        </div>
      )}
    </div>
  );
});
