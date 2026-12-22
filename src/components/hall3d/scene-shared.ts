/**
 * Hall3D shared scene types + seat colour rule (row 3 (i); moved
 * verbatim from Hall3D.tsx). Client-only 3D code stays in
 * src/components/hall3d — never behind the seating server barrel
 * (D-3B1-2/3); geometry.ts remains the 3D<->2D bridge.
 */
import type * as THREE from "three";
import type { HallFeature, SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

/** Camera viewpoint: door (enter with your eyes), seat (see it
 * from your seat), hall (overview), table (focused table). */
export type HallViewMode = "door" | "seat" | "hall" | "table";

export interface Hall3DProps {
  tables: TableWithSeats[];
  theme: VenueTheme;
  mySeatIds?: Set<string>;
  selectedSeatIds?: Set<string>;
  onSeatClick?: (seat: SeatView) => void;
  /** The table the camera is zoomed to (null = the whole hall). */
  focusedTableLabel: string | null;
  onFocusTable: (label: string | null) => void;
  /** The venue's own feature list — the same truth the 2D map draws. */
  features?: HallFeature[] | null;
  viewMode: HallViewMode;
  /** WebGL context lost mid-scene — the wrapper falls back to 2D. */
  onContextLost?: () => void;
  /** Arrival push controls (CameraRig): Skip signal + running state. */
  skipEntrySignal?: number;
  onEntryPushChange?: (pushing: boolean) => void;
}

export interface FlatSeat {
  seat: SeatView;
  x: number;
  z: number;
  tableLabel: string;
}

export interface SceneGeometries {
  table: THREE.BufferGeometry;
  box: THREE.BufferGeometry;
  floor: THREE.BufferGeometry;
  seat: THREE.BufferGeometry;
  crown: THREE.BufferGeometry;
  chairBack: THREE.BufferGeometry;
  centrepiece: THREE.BufferGeometry;
}

/** Seat colour, by status — the same rule as SeatMap's seatFill. */
export function seatColor(seat: SeatView, mine: boolean, theme: VenueTheme): string {
  if (seat.status === "BOOKED") return theme.burgundy;
  if (seat.status === "HELD") return mine ? theme.gold : "#A08A5A";
  return theme.gold;
}

/**
 * FPS budget (Cohesion22): the arrival must glide on the cousin's
 * phone, not only on a flagship. A low-memory / few-core device,
 * or a very large hall, drops to dpr 1 and no shadow pass — the
 * scene stays readable (same geometry, same seat colours) and
 * the 2D map remains the static fallback underneath. Unknown
 * device signals (Safari hides deviceMemory) keep full quality:
 * degrade on evidence, never on a guess.
 */
export function hall3dRenderBudget(input: {
  seatCount: number;
  deviceMemory?: number;
  hardwareConcurrency?: number;
}): { dpr: [number, number]; shadows: boolean } {
  const lowEnd =
    (input.deviceMemory !== undefined && input.deviceMemory <= 2) ||
    (input.hardwareConcurrency !== undefined &&
      input.hardwareConcurrency <= 2);
  const largeHall = input.seatCount > 600;
  if (lowEnd || largeHall) return { dpr: [1, 1], shadows: false };
  return { dpr: [1, 1.5], shadows: true };
}
