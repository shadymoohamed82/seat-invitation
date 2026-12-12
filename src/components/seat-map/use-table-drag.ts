"use client";

/**
 * SeatMap table-drag hook — editor drag ghost, snap-on-release,
 * click suppression, and the NIT-6 seat pointer-hold guard
 * (row 3 (h); moved verbatim from SeatMap.tsx).
 */
import { useRef, useState, type RefObject } from "react";
import { HALL_ASPECT } from "@/lib/shared/hall-geometry";
import type { TableWithSeats } from "@/lib/types";

export function useTableDrag(args: {
  draggable: boolean;
  mapRef: RefObject<HTMLDivElement | null>;
  planScale: number;
  onTableDragEnd?: (table: TableWithSeats, x: number, y: number) => void;
}) {
  const { draggable, mapRef, planScale, onTableDragEnd } = args;
  // v2.28 drag (editor only, `draggable`): the live ghost position
  // while a table is being dragged, and the in-progress drag in a
  // ref (pointer id, press point, the table's start spot, whether
  // it moved past the 6px tap/drag threshold). A drag ends by
  // snapping to 1% and calling onTableDragEnd; the click that
  // follows a real drag is swallowed so the table is not also
  // (re-)selected by the tap handler.
  const [dragGhost, setDragGhost] = useState<{
    label: string;
    x: number;
    y: number;
  } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
    table: TableWithSeats;
  } | null>(null);
  const suppressClickRef = useRef(false);
  // NIT-6 (§2c): the seat id whose hold was already started by
  // pointerdown, so the click that follows the same tap does not
  // fire a second hold. Cleared by that click, or on pointerup /
  // pointercancel (deferred a tick, so the click of the same tap
  // still sees it). A tap that never becomes a click (the poll
  // disabled the button mid-gesture) leaves the flag to expire on
  // the next pointerup — it never blocks a later, separate tap,
  // because pointerdown always overwrites it with the new seat.
  const seatPointerHeldRef = useRef<string | null>(null);
  const clearSeatPointerHeld = (seatId: string) => {
    setTimeout(() => {
      if (seatPointerHeldRef.current === seatId)
        seatPointerHeldRef.current = null;
    }, 0);
  };
  const beginDrag = (e: React.PointerEvent, table: TableWithSeats) => {
    if (!draggable || e.button !== undefined && e.button !== 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: table.x,
      origY: table.y,
      moved: false,
      table,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const el = mapRef.current;
    if (!d || !el || e.pointerId !== d.pointerId) return;
    const rect = el.getBoundingClientRect();
    // D-C4b: the pointer delta is frame-%; the ghost lives in
    // plan-%, so divide by planScale — otherwise the table tracks
    // 5% slower than the finger and lands inset-away from the drop.
    const dxPct = ((e.clientX - d.startClientX) / rect.width) * 100 / planScale;
    const dyPct =
      ((e.clientY - d.startClientY) / (rect.width / HALL_ASPECT)) * 100 / planScale;
    const movedPx = Math.hypot(
      e.clientX - d.startClientX,
      e.clientY - d.startClientY,
    );
    if (!d.moved && movedPx < 6) return;
    d.moved = true;
    setDragGhost({
      label: d.table.label,
      x: Math.min(100, Math.max(0, d.origX + dxPct)),
      y: Math.min(100, Math.max(0, d.origY + dyPct)),
    });
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    setDragGhost(null);
    if (!d.moved) return;
    // A real drag: swallow the click that follows it, and report the
    // snapped position — the editor validates it (overlap is refused
    // with a reason) and selects the table.
    suppressClickRef.current = true;
    const el = mapRef.current;
    const rect = el?.getBoundingClientRect();
    // D-C4b: plan-% delta, as in moveDrag above.
    const dxPct = rect
      ? ((e.clientX - d.startClientX) / rect.width) * 100 / planScale
      : 0;
    const dyPct = rect
      ? ((e.clientY - d.startClientY) / (rect.width / HALL_ASPECT)) * 100 / planScale
      : 0;
    const x = Math.min(100, Math.max(0, Math.round(d.origX + dxPct)));
    const y = Math.min(100, Math.max(0, Math.round(d.origY + dyPct)));
    onTableDragEnd?.(d.table, x, y);
  };
  // A cancelled drag (system interruption) moves nothing — the
  // pointer position on cancel is unreliable, so report nothing.
  const cancelDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    setDragGhost(null);
  };

  return {
    dragGhost, suppressClickRef, seatPointerHeldRef,
    clearSeatPointerHeld, beginDrag, moveDrag, endDrag, cancelDrag,
  };
}
