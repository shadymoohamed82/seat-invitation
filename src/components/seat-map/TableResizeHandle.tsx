"use client";

/**
 * Editor resize handle for the selected table (see SeatMapProps.
 * onTableResize) — split from SeatMapTables so each file stays
 * one job. Guests never render it.
 */
import { useRef, useState } from "react";
import { snapTableSizePct, tableSizePct } from "@/lib/shared/table-resize";
import type { TableWithSeats } from "@/lib/types";

/**
 * The selected table's corner handle (editor only): a 44px touch
 * target on the physical bottom-right corner — physical, not
 * inline-end, so the drag maths read the same in Arabic RTL.
 * Dragging outward grows, inward shrinks; the requested size is
 * snapped before it is reported, and a refused size (the editor's
 * overlap gate said no) turns the handle burgundy mid-drag.
 * Arrow keys on the focused handle step the size for keyboards.
 */
export function TableResizeHandle({
  table, mapWidth, gold, label, onResize, onResizeEnd,
}: {
  table: TableWithSeats;
  mapWidth: number;
  gold: string;
  label: string;
  onResize: (table: TableWithSeats, sizePct: number) => boolean;
  onResizeEnd?: () => void;
}) {
  const [blocked, setBlocked] = useState(false);
  const dragRef = useRef<{
    pointerId: number; startX: number; startY: number;
    startPct: number; lastPct: number;
  } | null>(null);
  const currentPct = () =>
    tableSizePct({ kind: table.kind, seats: table.seats.length, scale: table.scale });
  const report = (pct: number) => {
    const snapped = snapTableSizePct(table.kind, pct);
    setBlocked(!onResize(table, snapped));
    return snapped;
  };
  return (
    <button
      type="button"
      aria-label={label}
      data-resize-handle={table.label}
      className="absolute z-20 flex items-center justify-center rounded-full border-2 shadow-md focus:outline-none focus-visible:ring-2"
      style={{
        right: -22, bottom: -22, width: 44, height: 44,
        borderColor: "#fff",
        background: blocked ? "#8E2438" : gold,
        color: "#fff", cursor: "nwse-resize", touchAction: "none",
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button !== undefined && e.button !== 0) return;
        e.stopPropagation();
        dragRef.current = {
          pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
          startPct: currentPct(), lastPct: currentPct(),
        };
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d || e.pointerId !== d.pointerId) return;
        e.stopPropagation();
        // Corner drag: the average of the two axes, scaled so a
        // ~36px pull on a phone map is about one preset step.
        const pullPx = ((e.clientX - d.startX) + (e.clientY - d.startY)) / 2;
        const pct = d.startPct + (pullPx / Math.max(1, mapWidth)) * 220;
        const snapped = snapTableSizePct(table.kind, pct);
        if (snapped !== d.lastPct) {
          d.lastPct = snapped;
          report(snapped);
        }
      }}
      onPointerUp={(e) => {
        if (dragRef.current?.pointerId !== e.pointerId) return;
        e.stopPropagation();
        dragRef.current = null;
        setBlocked(false);
        onResizeEnd?.();
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setBlocked(false);
        onResizeEnd?.();
      }}
      onKeyDown={(e) => {
        const step = table.kind === "long" ? 10 : 5;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault(); e.stopPropagation();
          report(currentPct() + step); onResizeEnd?.();
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault(); e.stopPropagation();
          report(currentPct() - step); onResizeEnd?.();
        }
      }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M4 20 20 4M9 20h11V9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" transform="rotate(90 12 12)" />
      </svg>
    </button>
  );
}

// Default export for the next/dynamic chunk in SeatMapTables
// (editor-only lazy cut, Design47); the named export stays.
export default TableResizeHandle;
