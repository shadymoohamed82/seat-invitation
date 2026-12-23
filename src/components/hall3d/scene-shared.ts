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
 * or a very large hall, drops to dpr 1, no shadow pass and no
 * MSAA — antialias was hard-coded on in the Canvas, so the
 * multisample framebuffer (the fill-rate cost this budget exists
 * to cut) survived every degradation. The scene stays readable
 * (same geometry, same seat colours, same one gold next step)
 * and the 2D map remains the static fallback underneath.
 * Unknown device signals (Safari hides deviceMemory) keep full
 * quality: degrade on evidence, never on a guess.
 */
/**
 * Shadow-caster signature: the only castShadow casters are the
 * instanced seats, chair backs and round tables, and none of
 * them ever move — only the camera does. So the shadow map is
 * baked once (Hall3D sets shadowMap.autoUpdate=false) and
 * re-baked only when this signature changes: a seat moved/added,
 * or a my/selected seat scaled up 1.35x. Seat status is absent
 * on purpose — a poll that recolours a seat casts the same
 * shadow, and rebaking for it would waste the saving. Round
 * tables are signed separately: an empty table casts a shadow
 * with no seat to announce it.
 */
export function hall3dShadowCasterSignature(
  seats: ReadonlyArray<{ id: string; x: number; z: number }>,
  mySeatIds?: Set<string>,
  selectedSeatIds?: Set<string>,
  roundTables?: ReadonlyArray<{ id: string; x: number; z: number }>,
): string {
  const scaled = seats
    .filter((s) => mySeatIds?.has(s.id) || selectedSeatIds?.has(s.id))
    .map((s) => s.id)
    .join(",");
  const tables = (roundTables ?? [])
    .map((t) => `${t.id}:${t.x}:${t.z}`)
    .join("|");
  return `${seats.map((s) => `${s.id}:${s.x}:${s.z}`).join("|")}#${scaled}#${tables}`;
}

/**
 * Content signature of everything the scene reads from the tables:
 * geometry (kind/position/scale/orientation/straight/VIP), identity
 * (table id+label, seat id+label) and seat status. The 3 s poll
 * hands back new arrays/objects with the same truth; keying Scene's
 * derived memos on identity re-ran every instance-writing layout
 * effect per unchanged poll — full instance-buffer re-uploads and
 * a demand frame every 3 s while the guest reads. Stabilising by
 * this signature (Hall3D) makes an unchanged poll a no-op, while
 * any field above changing re-derives exactly as before. Fields
 * the scene never reads (displayName, hold owner/expiry) are
 * absent on purpose: they cannot change a pixel or a tap target,
 * and the DOM readout reads the fresh prop, not the stable copy.
 */
export function hall3dTablesSignature(tables: TableWithSeats[]): string {
  return tables
    .map(
      (t) =>
        `${t.id}:${t.label}:${t.kind}:${t.x}:${t.y}:${t.vip ? 1 : 0}:` +
        `${t.scale ?? ""}:${t.hPct ?? ""}:${t.orient ?? ""}:${t.straight ? 1 : 0}` +
        `[${t.seats.map((s) => `${s.id}:${s.label}:${s.status}`).join(",")}]`,
    )
    .join("|");
}

/** Membership signature for a seat-id set: the parent rebuilds the
 *  Set per render, so identity churn alone rewrote seat/hero
 *  instances. Order-insensitive; undefined and empty are the same
 *  truth to the scene (no seat is mine/selected). */
export function hall3dSeatIdsSignature(ids?: Set<string>): string {
  return ids ? [...ids].sort().join(",") : "";
}

/** One seat's screen position, as published for the verify harness. */
export interface SeatScreenPoint {
  id: string;
  x: number;
  y: number;
  status: string;
}

/**
 * Project every seat to CSS pixels INTO a reused output array.
 * The bridge runs per rendered frame (arrival push, orbit); the
 * old seats.map(...) allocated a fresh array + one object per
 * seat every frame — 601 objects/frame on a 600-seat hall, GC
 * pressure on the low-end phones the render budget protects.
 * Steady state here allocates nothing: `out` and its points are
 * updated in place, resizing only when the seat count changes.
 * Coordinates are the old formula exactly; `project` returns NDC
 * for a seat's world x/z (the caller owns the camera/vector).
 */
export function updateSeatScreenPoints(
  out: SeatScreenPoint[],
  seats: ReadonlyArray<{ id: string; x: number; z: number; status: string }>,
  widthPx: number,
  heightPx: number,
  project: (x: number, z: number) => { x: number; y: number },
): SeatScreenPoint[] {
  out.length = seats.length;
  for (let i = 0; i < seats.length; i++) {
    const s = seats[i];
    const ndc = project(s.x, s.z);
    const p = out[i] ?? (out[i] = { id: s.id, x: 0, y: 0, status: s.status });
    p.id = s.id;
    p.x = (ndc.x * 0.5 + 0.5) * widthPx;
    p.y = (-ndc.y * 0.5 + 0.5) * heightPx;
    p.status = s.status;
  }
  return out;
}

export function hall3dRenderBudget(input: {
  seatCount: number;
  deviceMemory?: number;
  hardwareConcurrency?: number;
}): { dpr: [number, number]; shadows: boolean; antialias: boolean } {
  const lowEnd =
    (input.deviceMemory !== undefined && input.deviceMemory <= 2) ||
    (input.hardwareConcurrency !== undefined &&
      input.hardwareConcurrency <= 2);
  const largeHall = input.seatCount > 600;
  if (lowEnd || largeHall) return { dpr: [1, 1], shadows: false, antialias: false };
  return { dpr: [1, 1.5], shadows: true, antialias: true };
}
