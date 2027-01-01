"use client";

/**
 * SeatMap chrome — toolbar, hall feature zones, legend (row 3 (h);
 * moved verbatim from SeatMap.tsx). Client components in
 * src/components, never behind the seating server barrel.
 */
import {
  DANCE_FLOOR,
  ROW_AISLE_X0_PCT,
  ROW_AISLE_X1_PCT,
} from "@/lib/shared/hall-geometry";
import { featureLabelFits } from "@/lib/shared/seat-pixels";
import { featureLabel } from "@/lib/i18n-client";
import type { HallFeature, TableWithSeats, VenueTheme } from "@/lib/types";
import { mixHex } from "@/lib/types";
import { CrownIcon } from "@/components/icons";
import { HELD_TONE, deepGold } from "./seat-dot";
import type { useLang } from "../LanguageProvider";

type Dict = ReturnType<typeof useLang>["dict"];

/** One segmented 2D/3D switch for map + 3D view (replaces the
 *  lone pill / back button pair): both states always visible,
 *  pressed = fill + weight + aria-pressed, never colour-only.
 *  The 3D chunk is fetched on intent or tap, never on load. */
export function HallModeSwitch({ dict, theme, ink, mode, onMode, backLabel, backRef }: {
  dict: Dict; theme: VenueTheme; ink: string; mode: "2d" | "3d";
  onMode: (m: "2d" | "3d") => void; backLabel?: string;
  backRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const btn = (m: "2d" | "3d") => ({
    type: "button" as const, "aria-pressed": mode === m,
    className: `min-h-11 rounded-full px-[18px] text-sm ${mode === m ? "font-extrabold" : "font-bold"}`,
    style: mode === m ? { background: theme.ink, color: theme.surface } : undefined,
    onClick: () => onMode(m),
  });
  return (
    <span data-hall-mode-switch role="group" aria-label={dict.view3D}
      className="inline-flex gap-1 rounded-full border p-1"
      style={{ borderColor: `${theme.gold}88`, color: ink }}>
      <button {...btn("2d")} ref={backRef} aria-label={`2D · ${backLabel ?? dict.backToMap}`}>2D</button>
      <button {...btn("3d")} aria-label={`3D · ${dict.view3D}`}
        onPointerEnter={() => { void import("../hall3d/Hall3D"); }}
        onFocus={() => { void import("../hall3d/Hall3D"); }}>3D</button>
    </span>
  );
}
type Box = { x0: number; x1: number; y0: number; y1: number };

export function SeatMapToolbar(props: {
  dict: Dict; theme: VenueTheme; chromeInk: string;
  threeDEnabled: boolean; mode: "2d" | "3d"; viewOnly3D: boolean; hideThreeDPill?: boolean;
  noWebGL: boolean; threeDFailed: boolean;
  setMode: (m: "2d" | "3d") => void;
  setThreeDFailed: (v: boolean) => void;
  zoomedTable: TableWithSeats | null;
  setZoomedTable: (t: TableWithSeats | null) => void;
  myTableLabel: string | null;
  tables: TableWithSeats[];
}) {
  const { dict, theme, chromeInk, threeDEnabled, mode, viewOnly3D, hideThreeDPill,
    noWebGL, threeDFailed, setMode, setThreeDFailed, zoomedTable,
    setZoomedTable, myTableLabel, tables } = props;
  return (<>
      {threeDEnabled && mode === "2d" && (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
          {viewOnly3D && !hideThreeDPill && !noWebGL && !threeDFailed && (
            <HallModeSwitch dict={dict} theme={theme} ink={chromeInk} mode="2d" onMode={setMode} />
          )}
          {myTableLabel && (
            <button
              type="button"
              onClick={() => {
                const t = tables.find((tb) => tb.label === myTableLabel);
                if (t) setZoomedTable(t);
              }}
              className="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: `${theme.gold}88`, color: chromeInk }}
            >
              {dict.findMyTable}
            </button>
          )}
          {zoomedTable && (
            <button
              type="button"
              onClick={() => setZoomedTable(null)}
              className="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: `${theme.gold}88`, color: chromeInk }}
            >
              {dict.showWholeHall}
            </button>
          )}
        </div>
      )}
      {threeDEnabled && mode === "2d" && zoomedTable && (
        <p className="mb-3 text-center text-sm font-semibold" style={{ color: chromeInk }}>
          {zoomedTable.displayName
            ? `${zoomedTable.displayName} · ${zoomedTable.label}`
            : zoomedTable.label}
          {" · "}
          {dict.free}
          {": "}
          {dict.capacitySeats.replace(
            "{seats}",
            String(zoomedTable.seats.filter((s) => s.status === "FREE").length),
          )}
        </p>
      )}
      {(noWebGL || threeDFailed) && threeDEnabled && mode === "2d" && (
        <p className="mb-3 text-center text-sm opacity-70">
          {noWebGL ? dict.threeDUnavailable : dict.threeDLoadFailed}
          {/* 3D Option 1: a failed load hides 3D for the session no
              longer — Retry clears the flag and re-offers it. The
              next open re-fetches the chunk (see Hall3DView), so a
              retry is a real retry, not a replay of the failure. */}
          {threeDFailed && (
            <>
              {" "}
              {/* D-C4: the retry link wears the chrome ink like
                  the pills — an explicit theme.ink went
                  dark-on-dark on the dashboard's dark live card. */}
              <button
                type="button"
                onClick={() => setThreeDFailed(false)}
                className="inline-flex min-h-11 items-center px-2 font-bold underline"
                style={{ color: chromeInk }}
              >
                {dict.tryAgain}
              </button>
            </>
          )}
        </p>
      )}

  </>);
}

export function HallFeatureZones(props: {
  dict: Dict; theme: VenueTheme; mapWidth: number; stretchY?: number;
  stageBox: Box | null; entranceBox: Box | null;
  isRowHall: boolean; showDanceFloor: boolean; danceBox?: Box | null;
  rowTop: number; rowBottom: number;
  extraFeatures: HallFeature[];
}) {
  const { dict, theme, mapWidth, stretchY = 1, stageBox, entranceBox, isRowHall,
    showDanceFloor, danceBox, rowTop, rowBottom, extraFeatures } = props;
  return (<>
        {/* Stage — top (position from hall-geometry.ts, the single source of truth).
            In a row hall the stage carries the main screen too. A
            venue whose own feature occupies the stage band has no
            stage chip at all (see stageBox above). */}
        {stageBox && (
        <div
          className={`absolute rounded-md border px-1 text-center font-semibold uppercase flex items-center justify-center ${isRowHall ? "text-xs leading-tight caps" : "text-xs leading-none caps-wide whitespace-nowrap"}`}
          style={{
            left: `${(stageBox.x0 + stageBox.x1) / 2}%`,
            top: `${(stageBox.y0 + stageBox.y1) / 2}%`,
            width: `${stageBox.x1 - stageBox.x0}%`,
            height: `${(stageBox.y1 - stageBox.y0) / stretchY}%`,
            transform: "translate(-50%, -50%)",
            borderColor: `${theme.gold}88`,
            // Gold label ink (Design46): raw theme.gold as 12px
            // text is ~2.25:1 on a light hall; mixed 60% toward
            // the theme ink it stays gold-hued and clears AA
            // 4.5:1 on bg+surface for every venue, light+dark
            // (pinned in tests/design46-labels-tokens.test.ts).
            color: mixHex(theme.gold, theme.ink, 0.6),
            background: `${theme.ink}14`,
          }}
        >
          <span data-stage-arch aria-hidden className="pointer-events-none absolute inset-x-[6%] top-[8%] bottom-[18%] rounded-t-full border-2 border-b-0"
            style={{ borderColor: `${theme.gold}99`, background: `repeating-linear-gradient(90deg, ${theme.burgundy}26 0 6px, transparent 6px 12px)` }} />
          <span aria-hidden className="pointer-events-none absolute inset-x-[2%] bottom-[6%] h-[10%] rounded-sm"
            style={{ background: `linear-gradient(180deg, ${theme.gold}55, ${theme.ink}33)` }} />
          <span className="relative">{isRowHall ? `${dict.stage} · ${dict.mainScreen}` : dict.stage}</span>
        </div>
        )}

        {/* Dance floor — the wooden floor in the middle of the hall.
            A row hall has no dance floor; it has a centre aisle.
            A custom hall whose tables cover the floor has none either
            (see showDanceFloor above). */}
        {showDanceFloor && (
          <div
            data-dance-inlay
            className="absolute rounded-lg border flex items-center justify-center px-1 text-center text-xs font-semibold leading-tight caps uppercase"
            style={{
              left: `${((danceBox ?? DANCE_FLOOR).x0 + (danceBox ?? DANCE_FLOOR).x1) / 2}%`,
              top: `${((danceBox ?? DANCE_FLOOR).y0 + (danceBox ?? DANCE_FLOOR).y1) / 2}%`,
              width: `${(danceBox ?? DANCE_FLOOR).x1 - (danceBox ?? DANCE_FLOOR).x0}%`,
              height: `${((danceBox ?? DANCE_FLOOR).y1 - (danceBox ?? DANCE_FLOOR).y0) / stretchY}%`,
              transform: "translate(-50%, -50%)",
              borderColor: `${theme.gold}99`,
              color: theme.ink,
              background: `radial-gradient(circle at 50% 50%, transparent 0 34%, ${theme.gold}2e 35% 38%, transparent 39%), repeating-conic-gradient(${theme.ink}14 0% 25%, ${theme.surface}66 0% 50%) 0 0 / 22px 22px, linear-gradient(135deg, ${theme.surface}, ${theme.ink}14)`,
              boxShadow: `inset 0 0 0 3px ${theme.surface}99, inset 0 0 18px ${theme.gold}33`,
            }}
          >
            <span className="rounded-full px-2 py-0.5" style={{ background: `${theme.surface}cc` }}>{dict.danceFloor}</span>
          </div>
        )}

        {!isRowHall && entranceBox && (
          <div data-centre-aisle aria-hidden className="absolute -translate-x-1/2 rounded-full"
            style={{
              left: `${(entranceBox.x0 + entranceBox.x1) / 2}%`,
              top: `${showDanceFloor && danceBox ? danceBox.y1 : 30}%`,
              width: "7%",
              height: `${entranceBox.y0 - (showDanceFloor && danceBox ? danceBox.y1 : 30)}%`,
              background: `repeating-linear-gradient(180deg, ${theme.burgundy}30 0 10px, ${theme.burgundy}1c 10px 20px)`,
              borderLeft: `1px dashed ${theme.gold}88`, borderRight: `1px dashed ${theme.gold}88`,
            }} />
        )}
        {/* Centre aisle — row halls only, between the stage and the entrance. */}
        {isRowHall && (
          <div
            className="absolute border-x border-dashed"
            style={{
              left: `${ROW_AISLE_X0_PCT}%`,
              top: `${rowTop}%`,
              width: `${ROW_AISLE_X1_PCT - ROW_AISLE_X0_PCT}%`,
              height: `${rowBottom - rowTop}%`,
              borderColor: `${theme.gold}55`,
            }}
            aria-hidden
          />
        )}

        {/* Entrance — bottom centre. A venue whose own feature
            occupies the entrance band has no entrance chip (see
            entranceBox above). */}
        {entranceBox && (
        <div
          className="absolute rounded-t-md border-b-0 px-1 text-center text-xs font-semibold leading-none caps uppercase flex items-end justify-center pb-1 whitespace-nowrap"
          style={{
            left: `${(entranceBox.x0 + entranceBox.x1) / 2}%`,
            top: `${(entranceBox.y0 + entranceBox.y1) / 2}%`,
            width: `${entranceBox.x1 - entranceBox.x0}%`,
            height: `${(entranceBox.y1 - entranceBox.y0) / stretchY}%`,
            transform: "translate(-50%, -50%)",
            borderColor: `${theme.gold}88`,
            color: theme.ink,
          }}
        >
          <span data-entrance-doors aria-hidden className="pointer-events-none absolute inset-0 flex items-stretch justify-center gap-[6%] px-[8%] pt-[6%]">
            <span className="flex-1 rounded-t-md border" style={{ borderColor: `${theme.gold}99`, background: `linear-gradient(180deg, ${theme.surface}, ${theme.ink}22)` }} />
            <span className="flex-1 rounded-t-md border" style={{ borderColor: `${theme.gold}99`, background: `linear-gradient(180deg, ${theme.surface}, ${theme.ink}22)` }} />
          </span>
          <span className="relative rounded-full px-2" style={{ background: `${theme.surface}d9` }}>{dict.entrance}</span>
        </div>
        )}

        {/* v2.23 Scope 3: the venue's extra features as dashed zones
            (AUCTION, SCREEN, PERFORMANCE FLOOR, TREES, PATH, COVERED
            AREA) — this is what makes a hall read as its own place.
            The visible label renders through featureLabel() in the
            current language (v2.24, F-A follow-up: the EN-only gate
            left the AUCTION zone an empty dashed box in AR).
            NIT-1 (§2c): the label renders only when it FITS its zone
            at the rendered width (featureLabelFits, src/lib/shared/seat-pixels.ts
            — measured mapWidth, not the viewport). The old gate
            (zone >= 10% wide) let AUCTION through: its zone is 12%
            wide, but at 390px the zone is ~43px and the label ~58px,
            so it overflowed left onto the STAGE chip. A label that
            cannot fit is hidden — the dashed zone itself stays, and
            title/aria-label keep the meaning for hover + screen
            readers in both languages. Narrow zones (TREES, 8% wide)
            carry no text at any width — the zone itself is the
            marker. */}
        {extraFeatures.map((f) => (
          <div
            key={`${f.label}-${f.x0}-${f.y0}`}
            data-feature={f.label}
            className="absolute rounded-lg border border-dashed flex items-center justify-center px-0.5 text-center text-xs font-semibold leading-tight caps uppercase"
            style={{
              left: `${(f.x0 + f.x1) / 2}%`,
              top: `${(f.y0 + f.y1) / 2}%`,
              width: `${f.x1 - f.x0}%`,
              height: `${(f.y1 - f.y0) / stretchY}%`,
              transform: "translate(-50%, -50%)",
              borderColor: `${theme.gold}66`,
              color: theme.ink,
              background: `linear-gradient(135deg, ${theme.ink}14, ${theme.ink}08)`,
            }}
            title={featureLabel(f.label, dict)}
            role="img"
            aria-label={featureLabel(f.label, dict)}
          >
            {featureLabelFits(featureLabel(f.label, dict), f.x1 - f.x0, mapWidth, 12)
              ? featureLabel(f.label, dict)
              : null}
          </div>
        ))}


  </>);
}

export function SeatMapLegend(props: {
  dict: Dict; theme: VenueTheme; chromeInk: string; honesty?: boolean;
}) {
  const { dict, theme, chromeInk, honesty } = props;
  return (
      <div data-hall-legend>
        <div
          className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm font-semibold"
          // D-C4: the legend wears the chrome ink — the surface's
          // ink, not the venue theme's. On the dashboard's dark
          // live card theme.ink went dark-on-dark.
          style={{ color: chromeInk }}
        >
          <span className="flex items-center gap-1.5">
            <svg data-legend-shape="free" viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M4.5 9 A8.5 8.5 0 0 1 19.5 9" fill="none" stroke={deepGold(theme)} strokeWidth="3.2" strokeLinecap="round" /><circle cx="12" cy="14" r="6.4" fill={theme.gold} stroke={deepGold(theme)} strokeWidth="1.8" /><circle cx="12" cy="14" r="2" fill={theme.surface} /></svg>
            {dict.free}
          </span>
          <span className="flex items-center gap-1.5">
            <svg data-legend-shape="booked" viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M4.5 9 A8.5 8.5 0 0 1 19.5 9" fill="none" stroke={theme.burgundy} strokeWidth="3.2" strokeLinecap="round" /><circle cx="12" cy="14" r="6.4" fill={theme.burgundy} stroke={theme.burgundy} strokeWidth="1.8" /><path d="M8.2 14 H15.8" stroke={theme.surface} strokeWidth="2.2" strokeLinecap="round" /></svg>
            {dict.booked}
          </span>
          {/* Transform2: HELD was a colour with no legend entry —
              state must never be colour-only. Same held tone as
              seatDotColors, ringed like the pulsing held dot. */}
          <span className="flex items-center gap-1.5">
            <svg data-legend-shape="held" viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M4.5 9 A8.5 8.5 0 0 1 19.5 9" fill="none" stroke={mixHex(HELD_TONE, theme.ink, 0.2)} strokeWidth="3.2" strokeLinecap="round" /><circle cx="12" cy="14" r="6.4" fill="none" stroke={mixHex(HELD_TONE, theme.ink, 0.2)} strokeWidth="1.8" strokeDasharray="3 2.2" /></svg>
            {dict.seatStateHeld}
          </span>
          <span className="flex items-center gap-1.5">
            <CrownIcon className="h-3.5 w-3.5" />
            {dict.vipReserved}
          </span>
        </div>
        {honesty && (
          <p data-hall-honesty className="mx-auto mt-2 max-w-[560px] text-center text-sm leading-relaxed" style={{ color: chromeInk }}>
            {dict.hallCanvasHonesty}
          </p>
        )}
      </div>
  );
}
