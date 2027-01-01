"use client";

/**
 * The 3D view wrapper (P0-7) — the only place the 3D code is loaded.
 *
 * The scene itself (Hall3D.tsx, three + R3F + drei ≈ 271 kB gzip,
 * manifest-measured) is loaded with an explicit dynamic import() in
 * an effect, and this wrapper is rendered ONLY while the guest is in
 * 3D mode — so the chunk never touches the first load of any page,
 * and a guest who never opens 3D never downloads it. While it loads,
 * a skeleton shaped like the hall shows (never a blank frame, never
 * a bare spinner). If the chunk fails to load, or the scene throws,
 * the guest is sent back to the 2D map with a reason — never stuck
 * in a loading 3D scene with no way back.
 *
 * 3D Option 1 (full-team round, Phase 2): the load has a 15 s
 * timeout (loading-report L-11 — every wait gets timeout + error +
 * retry). The import runs fresh on every mount, so a retry after a
 * failure really re-fetches the chunk instead of replaying a cached
 * rejection — that is why this is an explicit import() and not
 * next/dynamic (whose lazy payload would keep throwing the same
 * cached failure). The parent (SeatMap) owns the failed flag and
 * offers the Retry that clears it.
 *
 * The toolbar under the canvas is HTML, always visible: the focused
 * table (label + free seats), "Find my table", "Whole hall", and
 * "Back to map". The hold timer and confirm button live outside this
 * component (HallStep renders them under the map), so they stay
 * visible in 3D exactly as in 2D.
 */
import {
  Component,
  type ComponentType,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLang } from "@/components/LanguageProvider";
import { findMyTableLabel, freeSeatCount } from "./geometry";
import { resolveTwinFeatures } from "@/lib/shared/twin-features";
import type { HallFeature, SeatView, TableWithSeats, VenueTheme } from "@/lib/types";
import type { HallViewMode } from "./scene-shared";
import { SeatMapLegend } from "@/components/seat-map/SeatMapChrome";

/** 3D load timeout (ms) — loading-report L-11: a stalled chunk
 *  never sits on the skeleton indefinitely. */
export const THREE_D_LOAD_TIMEOUT_MS = 15_000;

/**
 * Leaving 3D on purpose is not a 3D failure.
 *
 * When the guest taps Back, the parent unmounts this view and the
 * scene canvas is torn down — and R3F's teardown force-loses the
 * WebGL context, which fires `webglcontextlost` on the canvas
 * AFTER the guest is already back on the confirm form / 2D map.
 * Reporting that as a load failure flipped the parent's failed
 * flag, so the "See my table in 3D" button the guest had just
 * used was replaced by the load-failed line (guest walk: 0 found
 * after returning from 3D). The guard records the intentional
 * exit — Back tap, or unmount — and only a failure that arrives
 * while the guest is still in 3D is reported. `markMounted`
 * re-arms it so a StrictMode effect replay is not read as an exit.
 */
export interface Hall3DExitGuard {
  markLeaving: () => void;
  markMounted: () => void;
  shouldReportFailure: () => boolean;
}

export function createHall3DExitGuard(): Hall3DExitGuard {
  let leaving = false;
  return {
    markLeaving: () => {
      leaving = true;
    },
    markMounted: () => {
      leaving = false;
    },
    shouldReportFailure: () => !leaving,
  };
}

function Hall3DSkeleton({
  tables,
  features,
  theme,
}: {
  tables: TableWithSeats[];
  features?: HallFeature[] | null;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  const twin = resolveTwinFeatures(tables, features);
  // Close-round (f): the loading poster is THIS hall — real table
  // positions (x 0-100, y 0-130) in the venue theme — never an
  // invented six-table silhouette on a fixed night palette.
  return (
    <div
      role="status"
      aria-busy="true"
      className="absolute inset-0 flex items-center justify-center"
      style={{ background: theme.bg }}
    >
      <div aria-hidden className="absolute inset-0 animate-pulse motion-reduce:animate-none">
        {twin.stage && (
          <div className="absolute rounded-md" style={{
            left: `${twin.stage.x0}%`, width: `${twin.stage.x1 - twin.stage.x0}%`,
            top: `${(twin.stage.y0 / 130) * 100}%`,
            height: `${((twin.stage.y1 - twin.stage.y0) / 130) * 100}%`,
            background: `${theme.ink}33`,
          }} />
        )}
        {twin.entrance && (
          <div className="absolute rounded-full" style={{
            left: `${twin.entrance.x0}%`, width: `${twin.entrance.x1 - twin.entrance.x0}%`,
            top: `${(twin.entrance.y0 / 130) * 100}%`, height: "2%",
            background: `${theme.gold}99`,
          }} />
        )}
        {tables.map((t) => {
          const w = t.kind === "row" ? 84 : t.kind === "long" ? 22 : t.kind === "oval" ? 19 : 15;
          const h = t.kind === "row" ? 4 : t.kind === "long" ? 7 : 11;
          return (
            <div
              key={t.id}
              className={`absolute border ${t.kind === "round" || t.kind === "oval" ? "rounded-full" : "rounded-md"}`}
              style={{
                left: `${t.x - w / 2}%`,
                top: `${(t.y / 130) * 100 - h / 2}%`,
                width: `${w}%`,
                height: `${h}%`,
                borderColor: `${theme.gold}88`,
                background: `${theme.surface}99`,
              }}
            />
          );
        })}
      </div>
      <p
        className="relative rounded-full px-4 py-2 text-sm font-semibold"
        style={{ color: theme.ink, background: `${theme.surface}cc` }}
      >
        {dict.threeDLoading}
      </p>
    </div>
  );
}

/** If the scene throws, the guest goes back to the 2D map with a reason. */
class Hall3DErrorBoundary extends Component<{
  onError: () => void;
  children: ReactNode;
}> {
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.props.children;
  }
}

export default function Hall3DView({
  tables,
  features,
  theme,
  mySeatIds,
  selectedSeatIds,
  onSeatClick,
  initialFocusLabel,
  backLabel,
  presentation = "embedded",
  onBackToMap,
  onLoadFailed: parentOnLoadFailed,
}: {
  tables: TableWithSeats[];
  /** The venue's feature list — same truth as the 2D map (A1). */
  features?: HallFeature[] | null;
  theme: VenueTheme;
  mySeatIds?: Set<string>;
  selectedSeatIds?: Set<string>;
  onSeatClick?: (seat: SeatView) => void;
  /** The table the guest had zoomed in 2D — 3D opens on it. */
  initialFocusLabel?: string | null;
  /** DF-77: the confirm step opens 3D too — its back button returns
   *  to the confirm form, not the map, so it carries its own label
   *  (dict.backToConfirm). Defaults to "Back to the map". */
  backLabel?: string;
  /** Design40 canvas: >=62dvh viewport (camera fit adapts to canvas size). */
  presentation?: "embedded" | "canvas";
  onBackToMap: () => void;
  onLoadFailed: () => void;
}) {
  const { dict, lang } = useLang();
  // Intentional exit vs failure (see createHall3DExitGuard): Back
  // marks leaving BEFORE the parent unmounts this view, so the
  // teardown's context-lost event can never flip the parent's
  // failed flag and take the "See my table in 3D" affordance away
  // from the screen the guest just returned to. Unmount marks it
  // too, for parent-driven exits; a genuine failure while the
  // guest is still looking at 3D reports exactly as before.
  const exitGuardRef = useRef<Hall3DExitGuard | null>(null);
  if (exitGuardRef.current === null) {
    exitGuardRef.current = createHall3DExitGuard();
  }
  const exitGuard = exitGuardRef.current;
  useEffect(() => {
    exitGuard.markMounted();
    return () => exitGuard.markLeaving();
  }, [exitGuard]);
  const onLoadFailed = () => {
    if (exitGuard.shouldReportFailure()) parentOnLoadFailed();
  };
  const handleBack = () => {
    exitGuard.markLeaving();
    onBackToMap();
  };
  const [focusedLabel, setFocusedLabel] = useState<string | null>(
    initialFocusLabel ?? null,
  );
  // Wave 4: enter with your eyes — the first frame stands at the
  // door (D-HT3 recommended, reversible). A guest who arrived via
  // "see my table" lands in their seat's view instead; a focused
  // table without a seat lands on that table. Explicit tap only:
  // this component only mounts after the guest asked for 3D.
  const [viewMode, setViewMode] = useState<HallViewMode>(() => {
    if (initialFocusLabel) {
      const mine = findMyTableLabel(tables, mySeatIds ?? new Set());
      return mine === initialFocusLabel ? "seat" : "table";
    }
    return "door";
  });
  function focusTable(label: string | null) {
    setFocusedLabel(label);
    setViewMode(label ? "table" : "hall");
  }
  // 3D Option 1: the chunk loads with an explicit import() and a
  // 15 s timeout. onLoadFailed is an inline arrow in SeatMap, so it
  // is read through a ref — the effect runs once per mount, not once
  // per parent render, or a re-render would restart the timer. A
  // fresh mount (the guest taps the hero / retry again) re-runs the
  // import, so a retry really re-fetches the chunk.
  const onLoadFailedRef = useRef(onLoadFailed);
  onLoadFailedRef.current = onLoadFailed;
  const [Scene, setScene] =
    useState<typeof import("./Hall3D").default | null>(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (live) onLoadFailedRef.current();
    }, THREE_D_LOAD_TIMEOUT_MS);
    import("./Hall3D")
      .then((m) => {
        if (!live) return;
        clearTimeout(timer);
        setScene(() => m.default);
      })
      .catch(() => {
        if (!live) return;
        clearTimeout(timer);
        onLoadFailedRef.current();
      });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  // Arrival push: Skip shows only while the entry camera moves;
  // reduced-motion guests never see it (the rig jumps, no push).
  const [entryPushing, setEntryPushing] = useState(false);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const [skipEntrySignal, setSkipEntrySignal] = useState(0);
  const [viewResetSignal, setViewResetSignal] = useState(0);
  const focusedTable =
    tables.find((t) => t.label === focusedLabel) ?? null;
  // Efficiency37 (gate §7): a tap in 3D never holds raw — it opens
  // a confirmation sheet naming table + seat; Hold is the second
  // tap, Cancel returns to looking. Picker stays ≤3 taps total.
  const [pendingSeat, setPendingSeat] = useState<SeatView | null>(null);
  const pendingTable = pendingSeat
    ? tables.find((t) => t.seats.some((x) => x.id === pendingSeat.id)) ?? null
    : null;
  // The sheet must judge the seat as it is NOW: the poll can flip
  // it FREE -> BOOKED while the guest reads the sheet, and a Hold
  // button for a taken seat is a false promise on a phone.
  const pendingSeatNow = pendingSeat
    ? pendingTable?.seats.find((x) => x.id === pendingSeat.id) ?? null
    : null;
  const pendingTaken = !!pendingSeatNow
    && pendingSeatNow.status !== "FREE"
    && !(mySeatIds?.has(pendingSeatNow.id) ?? false);
  const closePendingSeat = () => {
    setPendingSeat(null);
    // The sheet unmounts with focus inside it — return focus to a
    // stable control instead of dropping it on <body>.
    backRef.current?.focus({ preventScroll: true });
  };
  const pendingCancelRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    // Hold unmounts the moment the seat flips taken; if it held
    // focus, move focus to the remaining action, never to body.
    if (pendingTaken) pendingCancelRef.current?.focus({ preventScroll: true });
  }, [pendingTaken]);
  useEffect(() => {
    if (!pendingSeat) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePendingSeat();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // closePendingSeat only touches state + a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSeat]);
  const handleSceneSeatClick = onSeatClick
    ? (seat: SeatView) => setPendingSeat(seat)
    : undefined;
  const myTableLabel = findMyTableLabel(tables, mySeatIds ?? new Set());
  const twin = resolveTwinFeatures(tables, features);

  return (
    <div style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
      <div
        data-hall-canvas={presentation === "canvas" ? "3d" : undefined}
        className={presentation === "canvas" ? "relative mx-auto h-[62dvh] w-full max-w-[560px] overflow-hidden rounded-[20px] border sm:h-[68dvh]" : "relative mx-auto aspect-[3/4] w-full max-w-[560px] overflow-hidden rounded-2xl border sm:aspect-[100/98]"}
        style={{
          borderColor: `${theme.gold}55`,
          background: theme.bg,
        }}
      >
        <Hall3DErrorBoundary onError={onLoadFailed}>
          {Scene ? (
            <Scene
              tables={tables}
              features={features}
              viewMode={viewMode}
              theme={theme}
              mySeatIds={mySeatIds}
              selectedSeatIds={selectedSeatIds}
              onSeatClick={handleSceneSeatClick}
              focusedTableLabel={focusedLabel}
              onFocusTable={focusTable}
              onContextLost={onLoadFailed}
              skipEntrySignal={skipEntrySignal}
              viewResetSignal={viewResetSignal}
              onEntryPushChange={setEntryPushing}
            />
          ) : (
            <Hall3DSkeleton tables={tables} features={features} theme={theme} />
          )}
        </Hall3DErrorBoundary>
        {entryPushing && (
          <button
            type="button"
            onClick={() => {
              setSkipEntrySignal((n) => n + 1);
              // Skip unmounts when the push ends — never drop
              // keyboard focus on <body> mid-journey.
              backRef.current?.focus({ preventScroll: true });
            }}
            className="absolute bottom-3 end-3 min-h-[44px] rounded-full border px-4 py-2 text-sm font-bold"
            style={{
              borderColor: `${theme.gold}aa`,
              background: `${theme.surface}e6`,
              color: theme.ink,
            }}
          >
            {dict.hallArrivalSkip}
          </button>
        )}
        {/* Orientation labels — DOM, not scene text, so they stay
            readable at every zoom and in both languages. Only the
            label that is TRUE from this viewpoint shows: from the
            door/seat the entrance is behind the guest, and from
            their seat the stage needs no caption. Letter-spacing
            is English-only — tracking Arabic disconnects its
            joined letters (before-shot finding). */}
        {/* Gated on the twin truth: a hall with no stage (or a
            feature occupying its band) gets no stage label, and
            the entrance label sits over the entrance's real
            centre — a left/right door is not bottom-centre. */}
        {twin.stage && viewMode !== "seat" && (
          <div
            aria-hidden
            className={`pointer-events-none absolute top-2 -translate-x-1/2 rounded-full border px-3 py-1 text-xs font-bold leading-none whitespace-nowrap ${lang === "ar" ? "" : "tracking-[0.25em] uppercase"}`}
            style={{ left: `${Math.min(88, Math.max(12, (twin.stage.x0 + twin.stage.x1) / 2))}%`, color: theme.ink, background: `${theme.surface}e6`, borderColor: `${theme.gold}88` }}
          >
            {dict.stage}
          </div>
        )}
        {twin.entrance && (viewMode === "hall" || viewMode === "table") && (
          <div
            aria-hidden
            className={`pointer-events-none absolute bottom-2 -translate-x-1/2 rounded-full border px-3 py-1 text-xs font-bold leading-none whitespace-nowrap ${lang === "ar" ? "" : "tracking-[0.25em] uppercase"}`}
            style={{ left: `${Math.min(88, Math.max(12, (twin.entrance.x0 + twin.entrance.x1) / 2))}%`, color: theme.ink, background: `${theme.surface}e6`, borderColor: `${theme.gold}88` }}
          >
            {dict.entrance}
          </div>
        )}
      </div>

      {/* Focused table readout — the 3D scene carries no text, so the
          table's name and free seats live here, under the canvas. */}
      {focusedTable && (
        <p className="mt-3 text-center text-sm font-semibold" style={{ color: theme.ink }}>
          {focusedTable.displayName
            ? `${focusedTable.displayName} · ${focusedTable.label}`
            : focusedTable.label}
          {" · "}
          {/* Free count first: "Available: 3 seats" — the number is
              free seats only, never the table's size. */}
          {dict.free}
          {": "}
          {dict.capacitySeats.replace("{seats}", String(freeSeatCount(focusedTable)))}
        </p>
      )}

      {/* Essential info is immediate DOM, never waiting on the
          camera: whose seat, and what each seat state means in
          shape + words (the same legend as the 2D map — one
          product, state never colour-only). */}
      {myTableLabel && (
        <p data-hall-my-seat className="mt-3 text-center text-sm font-bold" style={{ color: theme.ink }}>
          <span aria-hidden style={{ color: theme.goldDeep }}>◆ </span>
          {dict.hallYourSeat.replace("{table}", myTableLabel)}
        </p>
      )}
      <SeatMapLegend dict={dict} theme={theme} chromeInk={theme.ink} honesty={presentation === "canvas"} />

      {/* View choices — a calm segmented set, every option always
          present with its pressed state (the old toolbar hid the
          current view, so buttons jumped and the guest could not
          tell where they stood). One gold next step: back. */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2" role="group">
        {([
          { mode: "door" as HallViewMode, label: dict.viewEnter, show: true,
            go: () => { setViewMode("door"); setViewResetSignal((n) => n + 1); } },
          { mode: "seat" as HallViewMode, label: dict.viewMyTable, show: !!myTableLabel,
            go: () => { setFocusedLabel(myTableLabel); setViewMode("seat"); setViewResetSignal((n) => n + 1); } },
          { mode: "hall" as HallViewMode, label: dict.viewWholeHall, show: true,
            go: () => { setFocusedLabel(null); setViewMode("hall"); setViewResetSignal((n) => n + 1); } },
        ]).filter((b) => b.show).map((b) => {
          const active = viewMode === b.mode;
          return (
            <button
              key={b.mode}
              type="button"
              aria-pressed={active}
              onClick={b.go}
              className="min-h-[44px] rounded-full border px-4 py-2 text-sm font-bold"
              style={active
                ? { borderColor: theme.ink, background: theme.ink, color: theme.surface }
                : { borderColor: `${theme.gold}88`, color: theme.ink }}
            >
              {b.label}
            </button>
          );
        })}
        <button
          ref={backRef}
          type="button"
          onClick={handleBack}
          className="min-h-[44px] rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: `${theme.gold}88`, color: theme.ink }}
        >
          {backLabel ?? dict.backToMap}
        </button>
      </div>
      {pendingSeatNow && pendingTable && (
        <div data-seat-confirm-sheet role="dialog" aria-label={pendingTaken ? dict.seatTakenTitle : dict.seatConfirmNear.replace("{table}", pendingTable.label).replace("{seat}", pendingSeatNow.label)}
          className="mx-auto mt-3 flex max-w-[560px] flex-wrap items-center justify-center gap-2 rounded-2xl border px-4 py-3"
          style={{ borderColor: `${theme.gold}88`, background: theme.surface, color: theme.ink }}>
          <p className="w-full text-center text-base font-bold" role={pendingTaken ? "alert" : undefined}>
            {pendingTaken
              ? `${dict.seatTakenTitle} — ${dict.seatTakenNext}`
              : <>{dict.seatConfirmNear.replace("{table}", pendingTable.displayName ? `${pendingTable.displayName} · ${pendingTable.label}` : pendingTable.label).replace("{seat}", pendingSeatNow.label)}
                {" · "}{dict.free}{": "}{dict.capacitySeats.replace("{seats}", String(freeSeatCount(pendingTable)))}</>}
          </p>
          {!pendingTaken && (
            <button type="button" autoFocus
              onClick={() => { const seat = pendingSeatNow; setPendingSeat(null); onSeatClick?.(seat); }}
              className="btn-primary min-h-[44px] flex-1 rounded-full px-5 py-2 text-sm font-bold sm:flex-none">
              {dict.seatConfirmHold}
            </button>
          )}
          <button type="button" ref={pendingCancelRef} autoFocus={pendingTaken} onClick={closePendingSeat}
            className="min-h-[44px] flex-1 rounded-full border px-4 py-2 text-sm font-bold sm:flex-none"
            style={{ borderColor: `${theme.gold}88`, color: theme.ink }}>
            {pendingTaken ? dict.dismiss : dict.seatConfirmCancel}
          </button>
        </div>
      )}
      <p className="mt-2 text-center text-sm" style={{ color: theme.muted }}>
        {onSeatClick ? dict.hall3dHint : dict.hall3dLookHint}
      </p>
    </div>
  );
}
