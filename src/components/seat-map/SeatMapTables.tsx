"use client";

/**
 * SeatMap tables — every table box and its seat dots (row 3 (h);
 * moved verbatim from SeatMap.tsx). Client component in
 * src/components, never behind the seating server barrel
 * (D-3B1-2/3). All geometry comes from hall-geometry/seat-pixels;
 * this file only draws what SeatMap hands it.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  LONG_TABLE_H_PCT,
  LONG_TABLE_OVERHANG,
  LONG_TABLE_W_PCT,
  OVAL_TABLE_W_PCT,
  ROUND_TABLE_H_PCT,
  ROUND_TABLE_W_PCT,
  ROW_BOX_H_PCT,
  SEAT_ORBIT,
  SQUARE_TABLE_H_PCT,
  SQUARE_TABLE_W_PCT,
  rowSeatMapPos,
  squareSeatPos,
} from "@/lib/shared/hall-geometry";
import {
  capSeatHitPx,
  longSeatDotPx,
  longSeatHitPx,
  ovalSeatSpacingPx,
  rowSeatDotPx,
  rowSeatHitPx,
  seatDotPx,
  seatDotRenderPx,
  seatHitPx,
  squareSeatSpacingPx,
} from "@/lib/shared/seat-pixels";
import { longTableRenderSize } from "@/lib/shared/layout-check";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";
import { CrownIcon } from "@/components/icons";
import { SeatDot, deepGold, tableKeyActivates } from "./seat-dot";
import dynamic from "next/dynamic";
import type { useLang } from "../LanguageProvider";

// Editor-only corner handle, lazy (Design47): the sole supplier of
// onTableResize is CustomVenueEditor, so a static import rode every
// SeatMap first load — guest hall step, sample seat step, previews —
// for a control guests never render. Same component/props/gate;
// only the import boundary moves. ssr:false is load-bearing for the
// CSP (see SamplePreview): SSR'd next/dynamic preload links carry
// no per-request nonce and strict-dynamic refuses our own chunk.
// No loading shell: while the chunk loads on first table selection
// the editor's presets/slider/steppers (same applyResize path) are
// already usable, and a ghost handle would invite a dead drag.
const TableResizeHandle = dynamic(() => import("./TableResizeHandle"), {
  ssr: false,
  loading: () => null,
});

export interface SeatMapTablesProps {
  tables: TableWithSeats[];
  theme: VenueTheme;
  dict: ReturnType<typeof useLang>["dict"];
  mapWidth: number;
  compact: boolean;
  mySeatIds?: Set<string>;
  selectedSeatIds: Set<string>;
  onSeatClick?: (seat: SeatView) => void;
  pendingSeatId: string | null;
  shakenSeatId: string | null;
  onTableClick?: (table: TableWithSeats) => void;
  selectedTableLabel: string | null;
  zoomEnabled: boolean;
  zoomedTable: TableWithSeats | null;
  setZoomedTable: Dispatch<SetStateAction<TableWithSeats | null>>;
  draggable: boolean;
  dragGhost: { label: string; x: number; y: number } | null;
  beginDrag: (e: React.PointerEvent, table: TableWithSeats) => void;
  moveDrag: (e: React.PointerEvent) => void;
  endDrag: (e: React.PointerEvent) => void;
  cancelDrag: (e: React.PointerEvent) => void;
  suppressClickRef: MutableRefObject<boolean>;
  seatPointerHeldRef: MutableRefObject<string | null>;
  clearSeatPointerHeld: (seatId: string) => void;
  pathSeatId: string | null;
  pathSeatElRef: MutableRefObject<HTMLButtonElement | null>;
  pulseSeatIds?: ReadonlySet<string>;
  reducedMotion: boolean;
  /** Editor only — see SeatMapProps.onTableResize. */
  onTableResize?: (table: TableWithSeats, sizePct: number) => boolean;
  /** Design40 canvas: vertical stretch vs the 100/128 plan (>1 = taller
   * frame). Box heights divide by it so round tables stay round and
   * seat spacing in px is unchanged; y positions spread. */
  stretchY?: number;
  onTableResizeEnd?: () => void;
}

export function SeatMapTables({
  tables, theme, dict, mapWidth, compact, mySeatIds, selectedSeatIds,
  onSeatClick, pendingSeatId, shakenSeatId, onTableClick,
  selectedTableLabel, zoomEnabled, zoomedTable, setZoomedTable,
  draggable, dragGhost, beginDrag, moveDrag, endDrag, cancelDrag,
  suppressClickRef, seatPointerHeldRef, clearSeatPointerHeld,
  pathSeatId, pathSeatElRef, pulseSeatIds, reducedMotion,
  onTableResize, onTableResizeEnd, stretchY = 1,
}: SeatMapTablesProps) {
  return (
    <>
        {/* Tables */}
        {tables.map((table) => {
          // v2.28 drag: while this table is being dragged its ghost
          // position replaces its stored one (live, unsnapped).
          const ghost =
            dragGhost && dragGhost.label === table.label ? dragGhost : null;
          const left = `${ghost ? ghost.x : table.x}%`;
          const top = `${ghost ? ghost.y : table.y}%`;
          const seats = table.seats;
          const isLong = table.kind === "long";
          const isRow = table.kind === "row";
          const isSquare = table.kind === "square";
          const isOval = table.kind === "oval";
          // Sizes from layout.ts — the geometry test (tests/layout.test.ts)
          // proves these do not overlap at desktop and phone widths.
          // A row spans the full width of the map; its box is only
          // 6.5% tall (rows are 9.5% apart, so they never touch).
          // v2.5 (A1): the map honours the table's own geometry — a
          // compact round table renders smaller (scale), a long table
          // renders at its seat-count height (hPct), and a horizontal
          // long table swaps width and height (orient "h").
          // v2.28: a square has the round box; an oval is the same
          // height but wider (20%), so its seats sit on an ellipse.
          const scale = table.scale && table.scale > 0 && table.scale <= 1 ? table.scale : 1;
          const longSize = isLong ? longTableRenderSize(table) : null;
          const widthPct = isRow
            ? 100
            : isLong
              ? longSize!.wPct
              : isSquare
                ? SQUARE_TABLE_W_PCT * scale
                : isOval
                  ? OVAL_TABLE_W_PCT * scale
                  : ROUND_TABLE_W_PCT * scale;
          const heightPct = (isRow
            ? ROW_BOX_H_PCT
            : isLong
              ? longSize!.hPct
              : isSquare
                ? SQUARE_TABLE_H_PCT * scale
                : ROUND_TABLE_H_PCT * scale) / stretchY;
          // v2.17.2 (P2, Wave 6): a table is keyboard-operable when it
          // is clickable — Tab reaches it, Enter/Space do what a tap
          // does, and the screen reader hears its state (zoomed open
          // or selected). Before this the div had role="button" and
          // an onClick but no tabIndex and no key handler at all.
          const interactive = !!(onTableClick || zoomEnabled);
          const isZoomed = zoomedTable?.label === table.label;
          const activateTable = () => {
            if (onTableClick) onTableClick(table);
            else if (zoomEnabled)
              setZoomedTable((cur) =>
                cur?.label === table.label ? null : table,
              );
          };
          return (
            <div
              key={table.id}
              className="absolute"
              data-table={table.label}
              onClick={
                interactive
                  ? () => {
                      // v2.28: the click that follows a real drag is
                      // swallowed — the drag already moved the table.
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false;
                        return;
                      }
                      activateTable();
                    }
                  : undefined
              }
              onPointerDown={draggable ? (e) => beginDrag(e, table) : undefined}
              onPointerMove={draggable ? moveDrag : undefined}
              onPointerUp={draggable ? endDrag : undefined}
              onPointerCancel={draggable ? cancelDrag : undefined}
              onKeyDown={
                interactive
                  ? (e) => {
                      if (tableKeyActivates(e.key, e.target, e.currentTarget)) {
                        e.preventDefault();
                        activateTable();
                      }
                    }
                  : undefined
              }
              role={interactive ? "group" : undefined}
              aria-label={interactive ? `${table.label} ${seats.filter((x) => x.status === "FREE").length} ${dict.freeShort}` : undefined}
              style={{
                left,
                top,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
                transform: "translate(-50%, -50%)",
                cursor: draggable
                  ? "grab"
                  : onTableClick || zoomEnabled
                    ? "pointer"
                    : undefined,
                // v2.28 drag: touch-action none ONLY in drag mode, so
                // a finger drag moves the table instead of scrolling
                // the page — and only on the table itself, never the
                // whole map.
                touchAction: draggable ? "none" : undefined,
                outline:
                  selectedTableLabel === table.label
                    ? `2px solid ${theme.gold}`
                    : undefined,
                outlineOffset: 2,
                borderRadius: isLong || isSquare ? "0.6rem" : "50%",
              }}
            >
              {/* Table surface — a circle for round tables, a vertical slab
                  for long tables, a faint horizontal band for a row.
                  v2.28: a square is a rounded slab, an oval an ellipse
                  (the box is wider than it is tall, so 50% reads as
                  an oval). */}
              {isRow ? (
                <div
                  className="absolute inset-x-0 top-[12%] bottom-[12%] rounded-full border"
                  style={{
                    borderColor: `${theme.gold}44`,
                    background: `${theme.ink}0a`,
                  }}
                  aria-hidden
                />
              ) : (
                <div
                  data-table-cloth
                  className="absolute inset-0 border"
                  style={{
                    borderRadius: isLong || isSquare ? "0.6rem" : "50%",
                    borderColor: `${theme.gold}aa`,
                    // Dressed cloth, not a diagram disc: lit centre,
                    // falling drape edge, soft contact shadow.
                    background: table.vip
                      ? `radial-gradient(circle at 50% 42%, ${theme.surface} 0%, ${theme.gold}40 62%, ${theme.gold}66 100%)`
                      : `radial-gradient(circle at 50% 42%, ${theme.surface} 0%, ${theme.surface} 55%, ${theme.ink}26 100%)`,
                    boxShadow: `inset 0 0 0 3px ${theme.surface}88, inset 0 -6px 10px ${theme.ink}22, 0 3px 7px ${theme.ink}33`,
                  }}
                >
                  {/* centrepiece — a small floral ring behind the label */}
                  {!isLong && (
                    <span aria-hidden className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                      style={{ width: "46%", height: "46%", border: `2px dotted ${theme.burgundy}88`, background: `radial-gradient(circle, ${theme.gold}30 0%, transparent 70%)` }} />
                  )}
                  {isLong && (
                    <span aria-hidden className="absolute inset-[18%] rounded-full"
                      style={{ background: `linear-gradient(${table.orient === "h" ? "90deg" : "180deg"}, transparent, ${theme.burgundy}30, transparent)` }} />
                  )}
                </div>
              )}
              {table.vip && isRow ? (
                <span
                  className="absolute left-[4.5%] top-1/2 -translate-y-1/2"
                  style={{ color: deepGold(theme) }}
                  title={dict.vipReserved}
                  role="img"
                  aria-label={dict.vipReserved}
                >
                  <CrownIcon className="h-4 w-4" />
                </span>
              ) : table.vip ? (
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2"
                  style={{ color: deepGold(theme) }}
                  title={dict.vipReserved}
                  role="img"
                  aria-label={dict.vipReserved}
                >
                  <CrownIcon className="h-4 w-4" />
                </span>
              ) : null}
              {/* Table label — centred for round tables; INSIDE the
                  slab for long tables (F31). A below-table label sat
                  at the map's bottom edge for the outer long tables
                  (T-09/T-10, y 61 + 21% half-height) and fell off the
                  frame entirely when one was zoomed (the zoom centres
                  the table, so anything below it clips); a horizontal
                  long table's below-label also crowded the ENTRANCE
                  strip. A vertical slab is too narrow for a horizontal
                  label, so it runs down the slab (writing-mode) — the
                  seats sit OUTSIDE the slab on every side, so the
                  label never collides with a dot, and it scales with
                  the table when zoomed. */}
              {(() => {
                const freeCount = seats.filter((x) => x.status === "FREE").length;
                const labelText = isRow ? table.label : `${table.label}`;
                return (
                  <button
                    type="button"
                    data-table-label
                    aria-expanded={zoomEnabled ? isZoomed : undefined}
                    aria-pressed={onTableClick ? selectedTableLabel === table.label : undefined}
                    onClick={(e) => { e.stopPropagation(); activateTable(); }}
                    className={isRow
                      ? "absolute left-[1%] top-1/2 -translate-y-1/2 text-xs font-bold leading-none tabular-nums tracking-wider"
                      : "absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-none"}
                    style={{
                      color: theme.ink,
                      writingMode: isLong && table.orient !== "h" ? "vertical-rl" : undefined,
                      // Design40 targets: the table is the guest's
                      // first tap (zoom / select) — never under 44px
                      // on either axis, even on a narrow preview.
                      minWidth: 44,
                      minHeight: 44,
                    }}
                    dir="ltr"
                  >
                    <span className="whitespace-nowrap rounded-full px-1 text-xs font-bold leading-none tabular-nums tracking-wider"
                      style={isLong ? { background: `${theme.surface}d9` } : undefined}>{labelText}{isLong && !compact ? ` · ${freeCount}` : ""}</span>
                    {!isRow && !isLong && !compact && (
                      <span data-table-free className="whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums"
                        style={{ background: `${theme.surface}d9`, color: theme.ink, border: `1px solid ${theme.gold}77` }}>
                        {freeCount} {dict.freeShort}
                      </span>
                    )}
                  </button>
                );
              })()}
              {/* Seats */}
              {seats.map((seat, i) => {
                const mine = mySeatIds?.has(seat.id) ?? false;
                const selected = selectedSeatIds.has(seat.id);
                const clickable =
                  !!onSeatClick && (seat.status === "FREE" || mine || selected);
                let px: number, py: number;
                if (isRow) {
                  // Row: the arc position is in MAP-% (from
                  // layout.ts). The row's box spans the full map width,
                  // so x carries over; y is converted into box-%.
                  const pos = rowSeatMapPos(table.y, i, seats.length, table.straight);
                  px = pos.x;
                  py =
                    ((pos.y - (table.y - ROW_BOX_H_PCT / stretchY / 2)) /
                      (ROW_BOX_H_PCT / stretchY)) *
                    100;
                } else if (isLong) {
                  // Vertical long table: seats run down both long sides.
                  // px sits just outside the box (overhang, % of box width).
                  // v2.5 (A1): a HORIZONTAL long table runs along the
                  // bottom instead — seats run along the top and bottom
                  // edges, 10% of the box height outside the slab.
                  if (table.orient === "h") {
                    const half = Math.ceil(seats.length / 2);
                    const side = i < half ? 0 : 1; // 0 = top edge, 1 = bottom edge
                    const idx = side === 0 ? i : i - half;
                    const count = side === 0 ? half : seats.length - half;
                    px = ((idx + 0.5) / count) * 100;
                    py = side === 0 ? -LONG_TABLE_OVERHANG * 100 : 100 + LONG_TABLE_OVERHANG * 100;
                  } else {
                    const half = Math.ceil(seats.length / 2);
                    const side = i < half ? 0 : 1; // 0 = left side, 1 = right side
                    const idx = side === 0 ? i : i - half;
                    const count = side === 0 ? half : seats.length - half;
                    px = side === 0 ? -LONG_TABLE_OVERHANG * 100 : 100 + LONG_TABLE_OVERHANG * 100;
                    py = ((idx + 0.5) / count) * 100;
                  }
                } else if (isSquare) {
                  // v2.28: square seats sit around the four sides
                  // (layout.ts squareSeatPos) — same box as a round
                  // table, so the dots land on the slab's edges.
                  const pos = squareSeatPos(i, seats.length);
                  px = pos.px;
                  py = pos.py;
                } else {
                  // Round — and oval (v2.28): the same angle formula
                  // in box-%, so on the oval's wider box the seats
                  // sit on an ellipse, not a circle.
                  const angle = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
                  px = 50 + 50 * Math.cos(angle) * SEAT_ORBIT;
                  py = 50 + 50 * Math.sin(angle) * SEAT_ORBIT;
                }
                // Dots and tap targets size to the rendered map width
                // (see the comment at the top of this component). The
                // compact picker thumbnails always use the smallest sizes.
                const size = isRow
                  ? compact
                    ? 10
                    : rowSeatDotPx(mapWidth)
                  : isLong
                    ? compact
                      ? 10
                      : longSeatDotPx(mapWidth)
                    : compact
                      ? 12
                      : seatDotPx(mapWidth);
                const key = seat.id;
                // Tap target: forgiving, but always smaller than the seat
                // spacing — it must never cover a neighbouring seat's
                // centre, or a tap picks the wrong seat (v1 used a fixed
                // 36px and did exactly that on phones). S-24 fix round:
                // the spacing is the table's OWN — seat count and
                // compact scale included (layout.ts seatHitPx /
                // capSeatHitPx). A 30-table hall renders at 0.7 scale,
                // where the old uncapped 25px box covered the
                // neighbour's centre and a real tap on T-01,1 held
                // T-01,2. The long tables had
                // the same hole until the premium round: longSeatHitPx
                // was uncapped dot+14 (28px) against ~17.5px of
                // spacing on a phone map, so a tap 5px off-centre
                // held the neighbour (T-09,2→T-09,3). It takes the
                // table's OWN seat count and height, so a stored
                // table whose hPct deviates from the generated
                // height still gets its true spacing.
                const hit = isRow
                  ? compact
                    ? 24
                    : rowSeatHitPx(mapWidth)
                  : isLong
                    ? compact
                      ? 24
                      : longSeatHitPx(mapWidth, seats.length, table.hPct)
                    : compact
                      ? 24
                      : isSquare
                        ? capSeatHitPx(
                            mapWidth,
                            squareSeatSpacingPx(mapWidth, seats.length, scale),
                          )
                        : isOval
                          ? capSeatHitPx(
                              mapWidth,
                              ovalSeatSpacingPx(mapWidth, seats.length, scale),
                            )
                          : seatHitPx(mapWidth, seats.length, scale);
                // D2 (premium round): the visible dot is clamped to
                // its own hit box (layout.ts seatDotRenderPx). The
                // hit box above shrinks where the geometry demands
                // it, but the dot did not — at 0.7 scale the dot was
                // 15px in an 11px button, and the button's flex
                // layout squeezed the dot's width to 11px while its
                // height stayed 15px, so the neighbour's dot painted
                // over the bottom edge of the seat above's button and
                // a real tap 4.5px below T-01,3's centre held seat 4.
                // The clamp is a no-op wherever the dot already fits
                // (scale 1, 10 seats: dot 15, hit 16; demo long
                // tables: dot 14, hit 15); it only bites where the
                // dot itself was the problem.
                const dotSize = seatDotRenderPx(size, hit);
                const dot = (
                  <SeatDot
                    seat={seat}
                    mine={mine}
                    selected={selected}
                    pending={pendingSeatId === seat.id}
                    shake={shakenSeatId === seat.id}
                    theme={theme}
                    size={dotSize}
                    tableLabel={table.label}
                    destPulse={
                      (seat.id === pathSeatId || pulseSeatIds?.has(seat.id)) &&
                      !reducedMotion
                    }
                    facingDeg={Math.atan2(50 - py, 50 - px) * (180 / Math.PI)}
                  />
                );
                // v2.5 (B): EVERY seat is a button when the map is
                // interactive — a seat booked by someone else is a
                // DISABLED button, not a span, and its label says the
                // state ("T-03, Seat 4 — Booked"). A screen reader (and
                // a sighted guest tapping it) now knows it is taken
                // instead of wondering why nothing happens.
                const stateName =
                  seat.status === "BOOKED"
                    ? dict.booked
                    : seat.status === "HELD"
                      ? mine
                        ? dict.heldForYou
                        : dict.seatStateHeld
                      : dict.free;
                const ariaLabel = `${table.label}, ${seat.label} — ${stateName}`;
                if (clickable) {
                  return (
                    <button
                      key={key}
                      type="button"
                      ref={
                        seat.id === pathSeatId
                          ? (el) => {
                              pathSeatElRef.current = el;
                            }
                          : undefined
                      }
                      // NIT-6 (§2c): initiate the hold on pointerdown,
                      // not on click. On a churning hall the 3 s poll
                      // can flip this seat FREE → HELD/BOOKED between
                      // pointerdown and click; the button becomes
                      // disabled in place and the browser suppresses
                      // the click, so a click-only tap vanished with
                      // no feedback. The hold started at pointerdown
                      // still lands — and when the seat really was
                      // taken in that window the server answers
                      // SEAT_UNAVAILABLE, which useInviteFlow shows
                      // as the taken notice instead of silence. One
                      // gesture, one request: the click that follows
                      // this pointerdown is swallowed (see the ref
                      // above). Keyboard / assistive-tech activation
                      // has no pointerdown, so it still fires on
                      // click, exactly once.
                      onPointerDown={(e) => {
                        if (e.button !== undefined && e.button !== 0)
                          return;
                        seatPointerHeldRef.current = seat.id;
                        onSeatClick(seat);
                      }}
                      onPointerUp={() => clearSeatPointerHeld(seat.id)}
                      onPointerCancel={() =>
                        clearSeatPointerHeld(seat.id)
                      }
                      onClick={(e) => {
                        // In table-select mode a seat tap must not
                        // also select the table underneath it — and
                        // on a guest map it must not zoom it either.
                        if (onTableClick || zoomEnabled) e.stopPropagation();
                        if (seatPointerHeldRef.current === seat.id) {
                          seatPointerHeldRef.current = null;
                          return;
                        }
                        onSeatClick(seat);
                      }}
                      className="absolute flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2"
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        width: hit,
                        height: hit,
                        transform: "translate(-50%, -50%)",
                      }}
                      aria-label={ariaLabel}
                    >
                      {dot}
                    </button>
                  );
                }
                if (onSeatClick) {
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled
                      className="absolute flex items-center justify-center rounded-full"
                      style={{
                        left: `${px}%`,
                        top: `${py}%`,
                        width: hit,
                        height: hit,
                        transform: "translate(-50%, -50%)",
                      }}
                      aria-label={ariaLabel}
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
                    aria-label={ariaLabel}
                  >
                    {dot}
                  </span>
                );
              })}
              {/* Editor resize handle — only the selected table, only
                  when the editor asked for it; guests never see it. */}
              {onTableResize && selectedTableLabel === table.label && !isRow && (
                <TableResizeHandle
                  table={table}
                  mapWidth={mapWidth}
                  gold={theme.gold}
                  label={dict.editorSizeHandle.replace("{label}", table.label)}
                  onResize={onTableResize}
                  onResizeEnd={onTableResizeEnd}
                />
              )}
            </div>
          );
        })}
    </>
  );
}
