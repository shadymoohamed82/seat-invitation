"use client";

/**
 * SeatMap night-path hook — reduced-motion, measured golden-path
 * geometry, and "Your seat" tag placement (row 3 (h); moved
 * verbatim from SeatMap.tsx). Called after the venue feature
 * boxes are known, exactly where the measurement lived before.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { DANCE_FLOOR, ENTRANCE } from "@/lib/shared/hall-geometry";
import type { HallFeature, TableWithSeats } from "@/lib/types";
import {
  nightTagPlacement,
  type NightTagPlacement,
  type NightTagRect,
} from "./night-path";

type Box = { x0: number; x1: number; y0: number; y1: number };

export function useNightPath(args: {
  tables: TableWithSeats[];
  pathSeatId: string | null;
  zoomedTable: TableWithSeats | null;
  mapWidth: number;
  mapRef: RefObject<HTMLDivElement | null>;
  stageBox: Box | null;
  entranceBox: Box | null;
  venueFeatures: HallFeature[] | null;
  showDanceFloor: boolean;
}) {
  const { tables, pathSeatId, zoomedTable, mapWidth, mapRef,
    stageBox, entranceBox, venueFeatures, showDanceFloor } = args;

  // B-PATH: the golden path is MEASURED, never assumed — the
  // destination seat's real rendered centre, in the real hall
  // geometry, so the path lands on the real seat in ANY hall shape
  // (the twin criterion). Measuring also makes RTL correct for
  // free: the path follows the rendered seat wherever it is.
  // Under prefers-reduced-motion there is no path at all.
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const pathSeatElRef = useRef<HTMLButtonElement | null>(null);
  const [pathGeom, setPathGeom] = useState<{
    sx: number;
    sy: number;
    ex: number;
    ey: number;
    w: number;
    h: number;
  } | null>(null);

  // B-PATH: measure the path once the destination seat is in the
  // DOM (and again when the map resizes, the hall changes, or the
  // guest zooms — the path only draws while unzoomed, so a zoom
  // clears it). Start = the entrance band's centre; end = the seat
  // button's centre, both in frame pixels. (Placed here, after
  // entranceBox is declared — the staged position above the map
  // measure read it before its declaration and failed tsc.)
  // The same pass measures every seat dot's centre (frame pixels,
  // destination excluded) — the night tag's soft obstacle: a side
  // covering two or more dot centres is not clear space (D10).
  const [nightDotCenters, setNightDotCenters] = useState<Array<{ x: number; y: number }>>([]);
  useLayoutEffect(() => {
    if (!pathSeatId || reducedMotion || zoomedTable) {
      setPathGeom(null);
      setNightDotCenters([]);
      return;
    }
    const frame = mapRef.current;
    const seatEl = pathSeatElRef.current;
    if (!frame || !seatEl) {
      setPathGeom(null);
      setNightDotCenters([]);
      return;
    }
    const frameRect = frame.getBoundingClientRect();
    const seatRect = seatEl.getBoundingClientRect();
    if (frameRect.width === 0 || frameRect.height === 0) {
      setPathGeom(null);
      setNightDotCenters([]);
      return;
    }
    const box = entranceBox ?? ENTRANCE;
    const ex = seatRect.left - frameRect.left + seatRect.width / 2;
    const ey = seatRect.top - frameRect.top + seatRect.height / 2;
    setPathGeom({
      sx: ((box.x0 + box.x1) / 2 / 100) * frameRect.width,
      sy: ((box.y0 + box.y1) / 2 / 100) * frameRect.height,
      ex,
      ey,
      w: frameRect.width,
      h: frameRect.height,
    });
    setNightDotCenters(
      [...frame.querySelectorAll("span.seat-dot")]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - frameRect.left + r.width / 2, y: r.top - frameRect.top + r.height / 2 };
        })
        .filter((p) => Math.abs(p.x - ex) > 3 || Math.abs(p.y - ey) > 3),
    );
  }, [pathSeatId, reducedMotion, zoomedTable, mapWidth, tables, entranceBox]);
  // TAGFIX (D10, market readiness) — move first: the tag sits on
  // the outward side of the destination seat (see
  // nightTagPlacement), falling back through above/below/left/right
  // and omitted only when no side is clear. Same measured pathGeom
  // as the path, so it holds for any hall shape; "hidden" while the
  // overlay is unmeasured. The hard obstacles are the printed
  // labels: every table's label (centred on its table — the tag
  // must never print across "T-03" again), the dance-floor and
  // entrance texts, and the overlay's own "↑ ENTRANCE" line. The
  // stage chip is a separate obstacle inside nightTagPlacement.
  const destinationTable = pathSeatId
    ? tables.find((t) => t.seats.some((s) => s.id === pathSeatId)) ?? null
    : null;
  // The dance floor's printed text sits centred in its zone
  // (a custom venue may move the zone — same box the label uses).
  const danceFloorBox =
    venueFeatures?.find((f) => f.label === "DANCE FLOOR") ?? DANCE_FLOOR;
  const danceFloorTextRect: NightTagRect | null =
    pathGeom && showDanceFloor
      ? {
          x0: (((danceFloorBox.x0 + danceFloorBox.x1) / 2 / 100) * pathGeom.w) - 32,
          x1: (((danceFloorBox.x0 + danceFloorBox.x1) / 2 / 100) * pathGeom.w) + 32,
          y0: (((danceFloorBox.y0 + danceFloorBox.y1) / 2 / 100) * pathGeom.h) - 14,
          y1: (((danceFloorBox.y0 + danceFloorBox.y1) / 2 / 100) * pathGeom.h) + 14,
        }
      : null;
  const tagLabelRects: NightTagRect[] = pathGeom
    ? [
        ...tables.map((t) => {
          const cx = (t.x / 100) * pathGeom.w;
          const cy = (t.y / 100) * pathGeom.h;
          // Long vertical tables run their label down the slab;
          // row labels sit at the row's left edge; the rest centre
          // a horizontal "T-03" on the table.
          if (t.kind === "long" && t.orient !== "h")
            return { x0: cx - 8, x1: cx + 8, y0: cy - 24, y1: cy + 24 };
          if (t.kind === "row")
            return { x0: 0.01 * pathGeom.w, x1: 0.01 * pathGeom.w + 36, y0: cy - 8, y1: cy + 8 };
          return { x0: cx - 18, x1: cx + 18, y0: cy - 9, y1: cy + 9 };
        }),
        ...(danceFloorTextRect ? [danceFloorTextRect] : []),
        ...(entranceBox
          ? [
              {
                x0: (((entranceBox.x0 + entranceBox.x1) / 2 / 100) * pathGeom.w) - 42,
                x1: (((entranceBox.x0 + entranceBox.x1) / 2 / 100) * pathGeom.w) + 42,
                y0: (((entranceBox.y0 + entranceBox.y1) / 2 / 100) * pathGeom.h) - 8,
                y1: (((entranceBox.y0 + entranceBox.y1) / 2 / 100) * pathGeom.h) + 8,
              },
            ]
          : []),
        // The overlay's own "↑ ENTRANCE" line above the start dot.
        {
          x0: pathGeom.sx - 40,
          x1: pathGeom.sx + 40,
          y0: pathGeom.sy - 34,
          y1: pathGeom.sy - 22,
        },
      ]
    : [];
  const tagPlacement: NightTagPlacement = pathGeom
    ? nightTagPlacement(
        pathGeom.ex,
        pathGeom.ey,
        pathGeom.w,
        pathGeom.h,
        stageBox,
        destinationTable
          ? {
              x: (destinationTable.x / 100) * pathGeom.w,
              y: (destinationTable.y / 100) * pathGeom.h,
            }
          : null,
        tagLabelRects,
        nightDotCenters,
      )
    : "hidden";

  return { reducedMotion, pathSeatElRef, pathGeom, tagPlacement };
}
