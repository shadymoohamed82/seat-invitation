"use client";

/**
 * The hall twin — the seat map drawn from the venue's LAYOUT data
 * (tables, stage, dance floor, entrance). No photo is involved: the map
 * IS the venue. Tables are positioned by their x/y on a 100×128 hall
 * plan (stage at the top, dance floor in the centre, entrance at the
 * bottom). Round tables show their seats as dots around the circle;
 * LONG tables stand VERTICALLY on the far sides, seats running down
 * both long sides — exactly like the approved hall-twin image. A row
 * hall instead shows curved ROWS A–H facing the stage and main screen,
 * with a centre aisle and VIP rows at the front (v1.2, retired from
 * the options in v2.23 — existing row halls still render).
 *
 * GEOMETRY (v1.1 — the map-overlap fix): sizes and positions come from
 * src/lib/shared/hall-geometry.ts, the single source of truth, and are checked by
 * tests/layout.test.ts at desktop and phone widths. The rules that keep
 * the map clean: a round table's box is 15% wide with a 1.15 seat orbit
 * (v1 used 17% / 1.28, so adjacent rows touched), and long tables are
 * narrow vertical boxes (6.5% × 42%) — v1 drew them 34% wide and
 * horizontal, hanging 12% off the canvas and on top of the round
 * columns. Never change a size here without re-running the layout test.
 * v2.28: square tables share the round box (seats around four sides),
 * oval tables are wider (20%) with seats on an ellipse, and the editor
 * passes `draggable` so a table can be dragged (snap 1%, overlap
 * refused by the editor) as well as nudged.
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
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLang } from "./LanguageProvider";
import Hall3DView from "./hall3d/Hall3DView";
import { hasWebGL } from "@/lib/shared/webgl";
import { findMyTableLabel } from "./hall3d/geometry";
import { mixHex, type HallFeature } from "@/lib/types";
import { resolveTwinFeatures } from "@/lib/shared/twin-features";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

import type { SeatMapProps } from "./seat-map/props";
export type { SeatMapProps } from "./seat-map/props";

import {
  MAP_FRAME_INSET_PCT,
  goldenPathD,
  zoomTransform2DInset,
} from "./seat-map/night-path";
import { CrownIcon } from "@/components/icons";
import { deepGold } from "./seat-map/seat-dot";
import { SeatMapTables } from "./seat-map/SeatMapTables";
import { HallFeatureZones, SeatMapLegend, SeatMapToolbar } from "./seat-map/SeatMapChrome";
import { useTableDrag } from "./seat-map/use-table-drag";
import { useNightPath } from "./seat-map/use-night-path";
export {
  MAP_FRAME_INSET_PCT,
  NIGHT_TAG_GAP_PX,
  NIGHT_TAG_HALF_WIDTH_PX,
  NIGHT_TAG_HEIGHT_PX,
  goldenPathD,
  nightTagPlacement,
  nightTagRectFor,
  yourSeatTagHidden,
  zoomTransform2DInset,
} from "./seat-map/night-path";
export type { NightTagPlacement, NightTagRect, NightTagSide } from "./seat-map/night-path";
export { deepGold, seatDotColors, tableKeyActivates } from "./seat-map/seat-dot";
export type { SeatDotColors } from "./seat-map/seat-dot";

export const SeatMap = memo(function SeatMap({
  tables,
  theme,
  // v2.6 (P0-7/P1-7): mySeatIds is UNDEFINED outside the guest flow —
  // the dashboard, editor and picker never pass it. Its presence is
  // the signal that this is a guest map: only a guest map gets the
  // 3D toggle and tap-to-zoom (a host assigning seats stays in 2D).
  mySeatIds,
  selectedSeatIds = new Set(),
  onSeatClick,
  pendingSeatId = null,
  shakenSeatId = null,
  onTableClick,
  selectedTableLabel = null,
  allow3D,
  compact = false,
  presentation = "embedded",
  showLegend = true,
  initialZoomTableLabel = null,
  viewOnly3D = false,
  hideThreeDPill = false,
  chromeInk: chromeInkProp,
  open3DSignal = 0,
  open3DFocusLabel = null,
  onThreeDStatus,
  pathSeatId = null,
  pulseSeatIds,
  features,
  draggable = false,
  onTableDragEnd,
  onTableResize,
  onTableResizeEnd,
}: SeatMapProps) {
  const { dict } = useLang();
  // Design40 canvas: full-journey surfaces only (see props.ts).
  const canvas = presentation === "canvas" && !compact;
  const heightRatio = canvas ? 1.52 : 1.28;
  const stretchY = heightRatio / 1.28;

  // D-C4: the chrome ink — the surface's ink, defaulting to the
  // venue theme's ink (every light-surface caller is unchanged).
  const chromeInk = chromeInkProp ?? theme.ink;

  // D-C4b: the frame inset for this map. Row halls skip it (their
  // seats are map-% inside a full-width box — the box-% = map-%
  // identity must not move); every other hall insets the plan so
  // the outer dots clear the frame. planScale converts a pointer
  // delta (frame-%) into plan-% for the drag handlers below.
  const frameInsetPct = tables.some((t) => t.kind === "row")
    ? 0
    : MAP_FRAME_INSET_PCT;
  const planScale = 1 - (2 * frameInsetPct) / 100;

  const guestMode = mySeatIds !== undefined;
  // Tap a table to zoom it (P1-7) — guest maps only, never the editor
  // (where a table tap selects the table for editing).
  const zoomEnabled = guestMode && !compact && !onTableClick;
  // The 3D toggle (P0-7) — guest maps only, never compact thumbnails.
  // v2.8: viewOnly3D also enables it on a non-guest map (dashboard,
  // viewing only — no seat clicks in 3D there).
  const threeDEnabled =
    (guestMode && !compact && !!onSeatClick && allow3D !== false) ||
    (viewOnly3D && !compact);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  // Efficiency37: manual zoom/pan over the tap-table zoom, with a
  // fit-to-hall reset — a 300-seat hall must be explorable, and the
  // guest must always have one obvious way back to the whole room.
  const [manualScale, setManualScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const panDragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const fitHall = () => { setManualScale(1); setPanOffset({ x: 0, y: 0 }); setZoomedTable(null); };
  const [zoomedTable, setZoomedTable] = useState<TableWithSeats | null>(() =>
    initialZoomTableLabel
      ? (tables.find((t) => t.label === initialZoomTableLabel) ?? null)
      : null,
  );
  // v2.8 (§e.1): "Find my table" — the map opens (or re-opens)
  // zoomed to the target table when the prop changes.
  useEffect(() => {
    setZoomedTable(
      initialZoomTableLabel
        ? (tables.find((t) => t.label === initialZoomTableLabel) ?? null)
        : null,
    );
  }, [initialZoomTableLabel, tables]);
  // No-WebGL devices never see the toggle: the map stays 2D and one
  // line says why (detected eagerly, so the guest never taps into a
  // dead end). A failed 3D load hides it the same way — until the
  // guest taps Retry, which clears the flag and re-offers 3D (the
  // next open re-fetches the chunk; see Hall3DView). The probe is
  // shared with ConfirmStep (src/lib/webgl.ts, DF-77) so both steps
  // agree on whether this device can do 3D.
  const [noWebGL, setNoWebGL] = useState(false);
  const [threeDFailed, setThreeDFailed] = useState(false);
  useEffect(() => {
    if (!threeDEnabled) return;
    if (!hasWebGL()) setNoWebGL(true);
  }, [threeDEnabled]);
  // 3D Option 1: the hero button lives in the parent (HallStep) —
  // report the offer's state so it can show the button, or the
  // reason line, or nothing. The parent's setter is guarded by
  // equality (see HallStep), so this never loops.
  const threeDAvailable = threeDEnabled && !noWebGL && !threeDFailed;
  useEffect(() => {
    if (!threeDEnabled) return;
    onThreeDStatus?.({
      available: threeDAvailable,
      failed: threeDFailed,
      mode,
    });
  }, [threeDEnabled, threeDAvailable, threeDFailed, mode, onThreeDStatus]);
  // 3D Option 1: the parent's open request (hero button, or the
  // hold card's "my table in 3D"). The focus is the requested
  // table, else the table zoomed in 2D, else the whole hall — the
  // same initialFocusLabel mechanism as before, just driven from
  // outside this component. The signal is a counter so two taps
  // on the same table still open (a boolean would not re-fire).
  const [threeDFocus, setThreeDFocus] = useState<string | null>(null);
  const lastOpenSignalRef = useRef(0);
  useEffect(() => {
    if (!threeDEnabled || open3DSignal <= lastOpenSignalRef.current) return;
    lastOpenSignalRef.current = open3DSignal;
    setThreeDFocus(open3DFocusLabel ?? zoomedTable?.label ?? null);
    setMode("3d");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open3DSignal, threeDEnabled]);
  // The map is responsive (full width, max 560px), so the seat dots must
  // size themselves to the rendered width: 18px dots on a 326px phone map
  // would touch, and a fixed 36px tap target would cover the neighbouring
  // seat's centre — a guest's tap would pick the wrong seat. Measure the
  // real width (before paint, so there is no flash) and use the same
  // sizing functions the layout test checks (src/lib/shared/seat-pixels.ts).
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapWidth, setMapWidth] = useState(560);
  useLayoutEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const measure = () => setMapWidth(el.clientWidth || 560);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const {
    dragGhost, suppressClickRef, seatPointerHeldRef,
    clearSeatPointerHeld, beginDrag, moveDrag, endDrag, cancelDrag,
  } = useTableDrag({ draggable, mapRef, planScale, onTableDragEnd });

  const hallStyle = {
    "--theme-bg": theme.bg,
    "--theme-ink": theme.ink,
    "--theme-gold": theme.gold,
  } as React.CSSProperties;

  // Wave 4 A1: ONE feature truth for 2D and 3D — the resolver
  // decides stage/entrance/dance/extras from the venue's own list;
  // neither renderer invents an element the other omits.
  // Memoised: fallback stage/entrance boxes must keep identity
  // across renders or useNightPath's effect loops (React #185).
  const twin = useMemo(
    () => resolveTwinFeatures(tables, features),
    [tables, features],
  );
  const isRowHall = twin.isRowHall;
  const venueFeatures = !isRowHall && features ? features : null;
  const stageBox = twin.stage;
  const entranceBox = twin.entrance;
  const showDanceFloor = twin.danceFloor !== null;
  const extraFeatures = twin.extras;

  const { reducedMotion, pathSeatElRef, pathGeom, tagPlacement } =
    useNightPath({
      tables, pathSeatId: pathSeatId ?? null, zoomedTable, mapWidth,
      mapRef, stageBox, entranceBox, venueFeatures, showDanceFloor,
    });

  const rowTables = tables.filter((t) => t.kind === "row");
  const rowTop = rowTables.length
    ? Math.min(...rowTables.map((t) => t.y)) - 4
    : 0;
  const rowBottom = rowTables.length
    ? Math.max(...rowTables.map((t) => t.y)) + 4
    : 0;

  const myTableLabel =
    mySeatIds && mySeatIds.size > 0
      ? findMyTableLabel(tables, mySeatIds)
      : null;

  const toolbar = (
      <SeatMapToolbar
        dict={dict} theme={theme} chromeInk={chromeInk}
        threeDEnabled={threeDEnabled} mode={mode} viewOnly3D={viewOnly3D} hideThreeDPill={hideThreeDPill}
        noWebGL={noWebGL} threeDFailed={threeDFailed} setMode={setMode}
        setThreeDFailed={setThreeDFailed} zoomedTable={zoomedTable}
        setZoomedTable={setZoomedTable} myTableLabel={myTableLabel}
        tables={tables}
      />
  );
  return (
    <div
      style={canvas ? { ...hallStyle, width: "min(calc(100vw - 32px), 560px)", marginInline: "calc(50% - min(calc(100vw - 32px), 560px) / 2)" } : hallStyle}
      data-hall-presentation={canvas ? "canvas" : "embedded"}
    >
      {!canvas && toolbar}

      {mode === "3d" && threeDEnabled ? (
        <Hall3DView
          tables={tables}
          features={features}
          theme={theme}
          mySeatIds={mySeatIds}
          selectedSeatIds={selectedSeatIds}
          // v2.8: view-only 3D never takes a seat click — a host
          // assigning seats stays in 2D.
          onSeatClick={viewOnly3D ? undefined : onSeatClick}
          // 3D Option 1: the focus is the table the parent asked
          // for (hero: the 2D-zoomed table or the whole hall;
          // hold card: the held table), else the 2D zoom.
          initialFocusLabel={threeDFocus ?? zoomedTable?.label ?? null}
          presentation={canvas ? "canvas" : "embedded"}
          onBackToMap={() => setMode("2d")}
          onLoadFailed={() => {
            setThreeDFailed(true);
            setMode("2d");
          }}
        />
      ) : (
      <div
        ref={mapRef}
        onPointerDown={(e) => {
          if (manualScale <= 1) return;
          if ((e.target as HTMLElement).closest("button")) return;
          panDragRef.current = { x: e.clientX, y: e.clientY, ox: panOffset.x, oy: panOffset.y };
        }}
        onPointerMove={(e) => {
          const d = panDragRef.current; if (!d) return;
          setPanOffset({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y });
        }}
        onPointerUp={() => { panDragRef.current = null; }}
        onPointerCancel={() => { panDragRef.current = null; }}
        data-hall-canvas={canvas ? "2d" : undefined}
        className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-[20px] border"
        style={{
          aspectRatio: canvas ? "100 / 152" : "100 / 128",
          borderColor: `${theme.gold}55`,
          // Step 9 (item 6): the bottom stop is the same 18% wash
          // as an OPAQUE mix, not a translucent ink — the old
          // `${theme.ink}18` let a dark parent (the dashboard's
          // live card) bleed through and darken the map bottom,
          // dimming ENTRANCE and the bottom tables. The vignette
          // reads the same on every surface now.
          background: `radial-gradient(ellipse at 50% 18%, ${theme.surface} 0%, transparent 55%), repeating-linear-gradient(90deg, ${theme.ink}08 0 1px, transparent 1px 44px), linear-gradient(180deg, ${theme.bg} 0%, ${theme.bg} 70%, ${mixHex(theme.bg, theme.ink, 0.18)} 100%)`,
        }}
      >
        {/* The plan itself — translated + scaled when the guest zooms
            to a table (P1-7). The frame above clips it, so a zoomed
            table fills the view; the stage/door labels scale with it
            and stay readable. transform-origin is the frame's top
            left; the translate is computed by zoomTransform2DInset.
            D-C4b: the plan is inset by frameInsetPct on every side,
            so the outer seat dots clear the frame (the % coordinates
            inside are plan-%, the inset mapping is the plan's own
            box — nothing inside changes). */}
        <div
          className="seat-map-plan absolute"
          style={{
            inset: `${frameInsetPct}%`,
            transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${manualScale}) ${zoomedTable ? zoomTransform2DInset(zoomedTable, mapWidth, frameInsetPct, heightRatio) : ""}`,
            transformOrigin: "0 0",
            transition: reducedMotion ? "none" : "transform 0.25s ease",
          }}
        >
        <HallFeatureZones
          dict={dict} theme={theme} mapWidth={mapWidth} stretchY={stretchY}
          stageBox={stageBox} entranceBox={entranceBox}
          isRowHall={isRowHall} showDanceFloor={showDanceFloor} danceBox={twin.danceFloor}
          rowTop={rowTop} rowBottom={rowBottom}
          extraFeatures={extraFeatures}
        />
        <SeatMapTables
          tables={tables} theme={theme} dict={dict} mapWidth={mapWidth} stretchY={stretchY}
          compact={compact} mySeatIds={mySeatIds}
          selectedSeatIds={selectedSeatIds} onSeatClick={onSeatClick}
          pendingSeatId={pendingSeatId} shakenSeatId={shakenSeatId}
          onTableClick={onTableClick} selectedTableLabel={selectedTableLabel}
          zoomEnabled={zoomEnabled} zoomedTable={zoomedTable}
          setZoomedTable={setZoomedTable} draggable={draggable}
          dragGhost={dragGhost} beginDrag={beginDrag} moveDrag={moveDrag}
          endDrag={endDrag} cancelDrag={cancelDrag}
          suppressClickRef={suppressClickRef}
          seatPointerHeldRef={seatPointerHeldRef}
          clearSeatPointerHeld={clearSeatPointerHeld}
          pathSeatId={pathSeatId} pathSeatElRef={pathSeatElRef}
          pulseSeatIds={pulseSeatIds} reducedMotion={reducedMotion}
          onTableResize={onTableResize} onTableResizeEnd={onTableResizeEnd}
        />
        </div>
        {!compact && (
          <div className="absolute end-2 top-2 z-10 flex flex-col gap-1" role="group" aria-label={dict.mapFitHall}>
            <button type="button" data-map-zoom-in aria-label={dict.mapZoomIn}
              onClick={() => setManualScale((v) => Math.min(2.4, +(v + 0.35).toFixed(2)))}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full border text-lg font-bold"
              style={{ background: `${theme.surface}e6`, borderColor: `${theme.gold}88`, color: theme.ink }}>+</button>
            <button type="button" data-map-zoom-out aria-label={dict.mapZoomOut}
              onClick={() => setManualScale((v) => { const n = Math.max(1, +(v - 0.35).toFixed(2)); if (n === 1) setPanOffset({ x: 0, y: 0 }); return n; })}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full border text-lg font-bold"
              style={{ background: `${theme.surface}e6`, borderColor: `${theme.gold}88`, color: theme.ink }}>−</button>
            {(manualScale > 1 || zoomedTable) && (
              <button type="button" data-map-fit onClick={fitHall}
                className="min-h-11 rounded-full border px-2 text-xs font-bold"
                style={{ background: `${theme.surface}e6`, borderColor: `${theme.gold}88`, color: theme.ink }}>{dict.mapFitHall}</button>
            )}
          </div>
        )}
        {/* Orientation chips — only while zoomed, and only for the
            end that is OFF-frame at this zoom: the in-map label
            already says it for the end in view, so showing both
            would double the label (caught by the first screenshots).
            Up is the stage (far end); down is the entrance. */}
        {zoomedTable && stageBox && zoomedTable.y > 40 && (
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full border px-3 py-1 text-xs font-bold leading-none caps uppercase whitespace-nowrap"
            style={{ color: theme.ink, background: `${theme.surface}e6`, borderColor: `${theme.gold}88` }}
          >
            {dict.stage}
          </div>
        )}
        {zoomedTable && entranceBox && zoomedTable.y < 60 && (
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border px-3 py-1 text-xs font-bold leading-none caps uppercase whitespace-nowrap"
            style={{ color: theme.ink, background: `${theme.surface}e6`, borderColor: `${theme.gold}88` }}
          >
            {dict.entrance}
          </div>
        )}
        {/* B-PATH: the golden path overlay — an SVG layer on top of
            the unchanged map. A dashed gold path draws itself from
            the entrance to the chosen seat (~900 ms, once, keyed by
            the seat so a new pick redraws it), the destination seat
            pulses once, and the labels sit CLEAR of the dots: the
            ENTRANCE label rides above the start dot with a gap (the
            mockup's label sat on the dot), the "Your seat" tag rides
            on the OUTWARD side of the end dot — above a top seat,
            below a bottom seat, left/right of a side seat — moving
            around the stage chip and the printed labels first and
            omitted only when no side is clear (TAGFIX D10, see
            nightTagPlacement; the data-night-tag attribute on the
            overlay records the side, or "hidden"). The destination
            stays marked by the gold end-dot, the pulse and the path,
            and the hold card names the seat. Decorative — the seat
            button already
            carries the accessible name — so the whole layer is
            aria-hidden and pointer-events-none, and it never renders
            while zoomed or under reduced motion. */}
        {pathGeom && pathSeatId && !zoomedTable && !reducedMotion && (
          <div
            key={pathSeatId}
            className="pointer-events-none absolute inset-0"
            data-night-tag={tagPlacement}
            aria-hidden
          >
            <svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${pathGeom.w} ${pathGeom.h}`}
              preserveAspectRatio="none"
            >
              <path
                d={goldenPathD(pathGeom.sx, pathGeom.sy, pathGeom.ex, pathGeom.ey)}
                fill="none"
                stroke={theme.gold}
                strokeWidth={2.5}
                strokeDasharray={1}
                strokeDashoffset={1}
                pathLength={1}
                className="night-path-draw"
              />
              <circle
                cx={pathGeom.sx}
                cy={pathGeom.sy}
                r={6}
                style={{ fill: "var(--brand-ivory)" }}
                stroke={theme.gold}
                strokeWidth={2}
              />
              <circle
                cx={pathGeom.ex}
                cy={pathGeom.ey}
                r={8}
                fill={theme.gold}
              />
            </svg>
            <div
              className="caps absolute text-xs font-bold leading-none uppercase"
              style={{
                left: pathGeom.sx,
                top: pathGeom.sy - 22,
                transform: "translate(-50%, -100%)",
                color: mixHex(theme.gold, theme.ink, 0.6),
                whiteSpace: "nowrap",
              }}
            >
              ↑ {dict.entrance}
            </div>
            {tagPlacement !== "hidden" && (
              <div
                className="absolute text-sm font-bold"
                style={{
                  // D10: the tag's anchor follows its side — above /
                  // below centre on the seat, left / right centre on
                  // it vertically, always 16px clear of the dot.
                  ...(tagPlacement === "above"
                    ? { left: pathGeom.ex, top: pathGeom.ey - 16, transform: "translate(-50%, -100%)" }
                    : tagPlacement === "below"
                      ? { left: pathGeom.ex, top: pathGeom.ey + 16, transform: "translate(-50%, 0)" }
                      : tagPlacement === "left"
                        ? { left: pathGeom.ex - 16, top: pathGeom.ey, transform: "translate(-100%, -50%)" }
                        : { left: pathGeom.ex + 16, top: pathGeom.ey, transform: "translate(0, -50%)" }),
                  color: mixHex(theme.gold, theme.ink, 0.6),
                  whiteSpace: "nowrap",
                }}
              >
                ✦ {dict.nightYourSeat}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {canvas && mode !== "3d" && (
        <div data-hall-control-bar className="mx-auto max-w-[560px]">
          {toolbar}
        </div>
      )}
      {(showLegend || canvas) && mode !== "3d" && (
        <SeatMapLegend dict={dict} theme={theme} chromeInk={chromeInk} honesty={canvas} />
      )}
    </div>
  );
});
