"use client";

/**
 * The 3D view wrapper (P0-7) — the only place the 3D code is loaded.
 *
 * The scene itself (Hall3D.tsx, three + R3F + drei ≈ 320 KB gzip) is
 * loaded with next/dynamic + ssr:false, and this wrapper is rendered
 * ONLY while the guest is in 3D mode — so the chunk never touches the
 * first load of any page, and a guest who never opens 3D never
 * downloads it. While it loads, a skeleton shaped like the hall shows
 * (never a blank frame, never a bare spinner). If the chunk fails to
 * load, or the scene throws, the error boundary reports it and the
 * guest is sent back to the 2D map with a reason — never stuck in a
 * loading 3D scene with no way back.
 *
 * The toolbar under the canvas is HTML, always visible: the focused
 * table (label + free seats), "Find my table", "Whole hall", and
 * "Back to map". The hold timer and confirm button live outside this
 * component (HallStep renders them under the map), so they stay
 * visible in 3D exactly as in 2D.
 */
import { Component, type ReactNode, useState } from "react";
import dynamic from "next/dynamic";
import { useLang } from "@/components/LanguageProvider";
import { findMyTableLabel, freeSeatCount } from "./geometry";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

const Hall3DScene = dynamic(() => import("./Hall3D"), {
  ssr: false,
  loading: () => <Hall3DSkeleton />,
});

function Hall3DSkeleton() {
  const { dict } = useLang();
  return (
    <div
      role="status"
      aria-busy="true"
      className="relative mx-auto flex w-full max-w-[560px] items-center justify-center overflow-hidden rounded-2xl border"
      style={{
        aspectRatio: "100 / 128",
        borderColor: "#C9A22755",
        background:
          "linear-gradient(180deg, #2A1D13 0%, #3B2A1E 55%, #171310 100%)",
      }}
    >
      {/* Poster: the hall's silhouette — stage bar, tables, entrance —
          so the loading frame already looks like the room, not a void. */}
      <div aria-hidden className="absolute inset-0 opacity-40">
        <div
          className="absolute rounded-md border"
          style={{ left: "22%", top: "2%", width: "56%", height: "7%", borderColor: "#C9A22788" }}
        />
        <div
          className="absolute rounded-full border"
          style={{ left: "29%", top: "14%", width: "15%", height: "12%", borderColor: "#C9A22755" }}
        />
        <div
          className="absolute rounded-full border"
          style={{ left: "56%", top: "14%", width: "15%", height: "12%", borderColor: "#C9A22755" }}
        />
        <div
          className="absolute rounded-full border"
          style={{ left: "16%", top: "36%", width: "15%", height: "12%", borderColor: "#C9A22755" }}
        />
        <div
          className="absolute rounded-full border"
          style={{ left: "69%", top: "36%", width: "15%", height: "12%", borderColor: "#C9A22755" }}
        />
        <div
          className="absolute rounded-full border"
          style={{ left: "16%", top: "55%", width: "15%", height: "12%", borderColor: "#C9A22755" }}
        />
        <div
          className="absolute rounded-full border"
          style={{ left: "69%", top: "55%", width: "15%", height: "12%", borderColor: "#C9A22755" }}
        />
      </div>
      <p className="relative px-6 text-center text-sm font-semibold" style={{ color: "#F5EEDD" }}>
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
  theme,
  mySeatIds,
  selectedSeatIds,
  onSeatClick,
  initialFocusLabel,
  onBackToMap,
  onLoadFailed,
}: {
  tables: TableWithSeats[];
  theme: VenueTheme;
  mySeatIds?: Set<string>;
  selectedSeatIds?: Set<string>;
  onSeatClick?: (seat: SeatView) => void;
  /** The table the guest had zoomed in 2D — 3D opens on it. */
  initialFocusLabel?: string | null;
  onBackToMap: () => void;
  onLoadFailed: () => void;
}) {
  const { dict } = useLang();
  const [focusedLabel, setFocusedLabel] = useState<string | null>(
    initialFocusLabel ?? null,
  );
  const focusedTable =
    tables.find((t) => t.label === focusedLabel) ?? null;
  const myTableLabel = findMyTableLabel(tables, mySeatIds ?? new Set());

  return (
    <div>
      <div
        className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-2xl border"
        style={{
          aspectRatio: "100 / 128",
          borderColor: `${theme.gold}55`,
          background: theme.bg,
        }}
      >
        <Hall3DErrorBoundary onError={onLoadFailed}>
          <Hall3DScene
            tables={tables}
            theme={theme}
            mySeatIds={mySeatIds}
            selectedSeatIds={selectedSeatIds}
            onSeatClick={onSeatClick}
            focusedTableLabel={focusedLabel}
            onFocusTable={setFocusedLabel}
          />
        </Hall3DErrorBoundary>
        {/* Orientation labels — DOM, not scene text, so they stay
            readable at every zoom and in both languages. Up is the
            stage (far end); down is the entrance, where the guest
            came in. */}
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full px-3 py-1 text-[10px] font-bold tracking-[0.25em] uppercase"
          style={{ color: theme.gold, background: `${theme.ink}22` }}
        >
          {dict.stage}
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-[10px] font-bold tracking-[0.25em] uppercase"
          style={{ color: theme.ink, background: `${theme.gold}33` }}
        >
          {dict.entrance}
        </div>
      </div>

      {/* Focused table readout — the 3D scene carries no text, so the
          table's name and free seats live here, under the canvas. */}
      {focusedTable && (
        <p className="mt-3 text-center text-sm font-semibold" style={{ color: theme.ink }}>
          {focusedTable.displayName
            ? `${focusedTable.displayName} · ${focusedTable.label}`
            : focusedTable.label}
          {" · "}
          {dict.capacitySeats.replace("{seats}", String(freeSeatCount(focusedTable)))}
          {" · "}
          {dict.free}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {myTableLabel && focusedLabel !== myTableLabel && (
          <button
            type="button"
            onClick={() => setFocusedLabel(myTableLabel)}
            className="rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: `${theme.gold}88`, color: theme.ink }}
          >
            {dict.findMyTable}
          </button>
        )}
        {focusedLabel && (
          <button
            type="button"
            onClick={() => setFocusedLabel(null)}
            className="rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: `${theme.gold}88`, color: theme.ink }}
          >
            {dict.showWholeHall}
          </button>
        )}
        <button
          type="button"
          onClick={onBackToMap}
          className="btn-gold rounded-full px-4 py-2 text-sm font-bold"
        >
          {dict.backToMap}
        </button>
      </div>
      <p className="mt-2 text-center text-sm opacity-70">{dict.mapHint}</p>
    </div>
  );
}
