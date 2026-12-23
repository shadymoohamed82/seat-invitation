/**
 * 3D hall geometry — the pure math behind the 3D twin (P0-7).
 *
 * The 3D scene is a rendering of the SAME layout the 2D map draws
 * (src/lib/shared/hall-geometry.ts) — never a second layout that can drift from it.
 * The hall plan is 100 × 128 (stage at the top, entrance at the
 * bottom); the 3D world is 10 × 12.8 units, so 1 x-% = 0.1 world
 * units and 1 y-% = 0.128, both centred, z = 0 at mid-hall. The stage is at
 * the FAR end (negative z) and the entrance at the NEAR end (positive
 * z), so the default isometric camera looks in from the entrance side
 * and the guest recognises the room in one glance.
 *
 * Seat positions reuse the 2D placement exactly: round-table seats sit
 * on the same orbit (SEAT_ORBIT) at the same angles, long-table seats
 * run down the same two sides, row seats use rowSeatMapPos.
 * A seat's 3D position and its 2D dot are the same seat in the same
 * place — proven by tests/hall3d.test.ts.
 *
 * This file imports no three.js and touches no DOM, so the tests run
 * in plain node. The scene itself lives in Hall3D.tsx.
 */
import {
  ROW_BOX_H_PCT,
  HALL_ASPECT,
  LONG_TABLE_OVERHANG,
  LONG_TABLE_W_PCT,
  OVAL_TABLE_W_PCT,
  ROUND_TABLE_H_PCT,
  ROUND_TABLE_W_PCT,
  SEAT_ORBIT,
  SQUARE_TABLE_H_PCT,
  SQUARE_TABLE_W_PCT,
  rowSeatMapPos,
  squareSeatPos,
} from "@/lib/shared/hall-geometry";
import { longTableRenderSize } from "@/lib/shared/layout-check";
import type { SeatView, TableWithSeats } from "@/lib/types";

/** World units across the hall (plan 100%) and along it (plan 128%). */
export const WORLD_W = 10;
export const WORLD_D = 12.8;
/** Plan-% → world units. */
export const PLAN_TO_WORLD = 0.1;

/** How far the 2D zoom-to-table magnifies the map (P1-7). */
export const ZOOM_2D_SCALE = 2.2;

/** The 3D camera — fixed isometric, in from the entrance side
 * (south-east, above the hall). Hall3D.tsx's OrthographicCamera
 * uses exactly this position; the fit math below is derived from it,
 * so the two can never drift apart. */
export const CAMERA_POS: readonly [number, number, number] = [42, 48, 42];

/** Seat height in world units — chairs, not floor dots. A seat's top
 * (0.7) stands ABOVE the round-table top (0.56): from the isometric
 * camera the sightline to a far-side seat clears the table rim, so
 * every seat — not just the near side — is tappable. The first
 * screenshots proved the old 0.3-high seats were not: the ray to a
 * far-side seat hit the table (0.3 + 0.1125·tan(39°) = 0.39 < 0.56).
 * Hall3D.tsx builds the seat cylinder from this constant. */
export const SEAT_HEIGHT = 0.7;
/** Top of a round table (cylinder centre 0.28 + height 0.56). */
export const ROUND_TABLE_TOP_Y = 0.56;

/**
 * Aisle breathing room (Shady 2026-12-16: "الطرابيزات لازقة في
 * بعض" — the tables look stuck together). The plan positions are
 * the truth and never move; what shrinks is only the RENDERED
 * cloth and chair bulk inside each table's own box, so a real
 * aisle of floor shows between neighbours:
 * - cloth renders at 86% of the plan box (a dressed table's top
 *   is smaller than the space its chairs claim);
 * - chairs slim from r 0.17/0.21 to 0.15/0.18 and their backs
 *   tuck from 0.17 to 0.14 behind the seat.
 * Measured on the standard 4-column hall (centres 2.5 world
 * units apart, table box 1.5): cloth-to-cloth gap grows
 * 1.00 → 1.21 (+21%) and chair-back to chair-back 0.39 → 0.46.
 * Seat CENTRES are untouched, so 2D/3D seat identity (the pin
 * in tests/hall3d.test.ts) still holds exactly.
 */
export const TABLE_CLOTH_INSET = 0.86;
export const SEAT_RADIUS_TOP = 0.15;
export const SEAT_RADIUS_BOTTOM = 0.18;
export const CHAIR_BACK_OFFSET = 0.14;
export const CHAIR_BACK_WIDTH = 0.26;

/** A table's rendered cloth size — plan box × the inset above.
 * Row bands keep their full span (they ARE the seating); only
 * their depth insets, so rows stop touching front-to-back. */
export function tableRenderSize(table: TableWithSeats): { w: number; d: number } {
  const size = tableWorldSize(table);
  if (table.kind === "row") return { w: size.w, d: size.d * TABLE_CLOTH_INSET };
  return { w: size.w * TABLE_CLOTH_INSET, d: size.d * TABLE_CLOTH_INSET };
}

/** One non-round table as an instance of the unit box: centre +
 * scale, the exact position/scale its old per-table mesh used
 * (row bands are low slabs, dressed tables stand 0.46 tall).
 * Long/square/row tables instance like round ones — a conference
 * hall of long tables is one draw call, not one mesh + material
 * per table. Same geometric model, no second layout. */
export function boxTableInstance(table: TableWithSeats): {
  x: number; y: number; z: number; w: number; h: number; d: number;
} {
  const size = tableRenderSize(table);
  const w = planToWorld(table.x, table.y);
  const isRow = table.kind === "row";
  return {
    x: w.x, y: isRow ? 0.09 : 0.23, z: w.z,
    w: size.w, h: isRow ? 0.18 : 0.46, d: size.d,
  };
}

/** One hero seat (own/just-picked) as ring + beam instances:
 * the exact position/rotation the old per-seat meshes used —
 * floor ring flat at y 0.02, still light beam centred y 1.6.
 * Instanced like seats/tables: a party of 12 is 2 draw calls
 * with one shared geometry + material each, not 24 meshes. */
export function heroSeatInstance(
  seat: { x: number; z: number },
  part: "ring" | "beam",
): { x: number; y: number; z: number; rotX: number } {
  return part === "ring"
    ? { x: seat.x, y: 0.02, z: seat.z, rotX: -Math.PI / 2 }
    : { x: seat.x, y: 1.6, z: seat.z, rotX: 0 };
}

/** Floor gap between two neighbouring tables' cloth edges, in
 * world units, given their centre distance along one axis. */
export function clothGapWorld(centreDistance: number, table: TableWithSeats): number {
  return centreDistance - tableRenderSize(table).w;
}

/**
 * The orthographic zoom that fits the whole hall in a canvas of the
 * given CSS size — derived from the camera, not guessed.
 *
 * Camera at (42, 48, 42) looking at the origin: right vector
 * (1,0,-1)/√2, up vector (-48, 84, -48)/(√2·76.37). A world point
 * (x, y, z) projects to screenX = (x − z)/√2 and
 * screenY = (−48x + 84y − 48z)/108.0. The hall's bounding box is the
 * floor slab (x ±5.3, y −0.32…1.1 for crowns, z ±6.7), whose
 * projected half-extents are 8.49 wide and 5.89 tall. The zoom is
 * the smaller of the two fits, with a 0.92 margin so the hall never
 * touches the canvas edge.
 */
export function fitZoomForCanvas(widthPx: number, heightPx: number): number {
  const halfW = 8.49;
  const halfH = 5.89;
  const margin = 0.92;
  return margin * Math.min(widthPx / (2 * halfW), heightPx / (2 * halfH));
}

/** Vertical field of view of the perspective camera (degrees).
 * 46° is a calm, photo-like lens: the door/seat views gain real
 * foreshortening (near tables larger, stage far) without the
 * wide-angle stretch that makes a hall look like a funhouse. */
export const HALL3D_FOV = 46;

/**
 * Perspective twin of fitZoomForCanvas: the camera distance at
 * which the whole hall (same projected half-extents, 8.49 × 5.89)
 * fits a canvas of the given CSS size. The binding axis is
 * whichever of width/height needs the longer distance, with a
 * 1.04 margin so the slab never touches the canvas edge.
 */
export function fitDistanceForCanvas(widthPx: number, heightPx: number): number {
  if (widthPx <= 0 || heightPx <= 0) return 0;
  const tanHalfV = Math.tan(((HALL3D_FOV / 2) * Math.PI) / 180);
  const tanHalfH = tanHalfV * (widthPx / heightPx);
  return 1.04 * Math.max(8.49 / tanHalfH, 5.89 / tanHalfV);
}

/** Plan position (x %, y %) → world position (x, z).
 *
 * x is % of hall width, y is % of hall HEIGHT (the 100×128 plan's
 * container: entrance y≈96.5 sits near the bottom, not at 96.5/128).
 * So z scales by WORLD_D/100 = 0.128 per y-%, exactly as table and
 * feature depths already did ((hPct/100)·WORLD_D). The old
 * (y−64)·0.1 treated y as % of 128: every centre compressed
 * 0.78× along z while depths stayed true, so the 3D dance floor
 * (true depth, compressed centre) overlapped rows it clears in
 * 2D, rows sat closer than their tables' depth allows, and ~3
 * world units of empty floor trailed behind the entrance. Now a
 * seat's 3D position is its 2D dot's position, in world units —
 * pinned for every kind in tests/arch-venue-geometry.test.ts. */
export function planToWorld(xPct: number, yPct: number): { x: number; z: number } {
  return {
    x: (xPct - 50) * PLAN_TO_WORLD,
    z: ((yPct - 50) / 100) * WORLD_D,
  };
}

/** A table's top surface in world units: width (x) × depth (z). */
export function tableWorldSize(table: TableWithSeats): { w: number; d: number } {
  if (table.kind === "row") {
    // A row band spans the hall; its depth is the row box height.
    return { w: WORLD_W * 0.92, d: (ROW_BOX_H_PCT / 100) * WORLD_D };
  }
  if (table.kind === "long") {
    const size = longTableRenderSize(table);
    return { w: (size.wPct / 100) * WORLD_W, d: (size.hPct / 100) * WORLD_D };
  }
  const scale = table.scale && table.scale > 0 && table.scale <= 1 ? table.scale : 1;
  // v2.28: a square has the round box (1.5 × 1.5); an oval is the
  // same height but wider (2.0 × 1.5) — its 3D mesh is the round
  // cylinder scaled non-uniformly (see Hall3D.tsx).
  if (table.kind === "square") {
    return {
      w: (SQUARE_TABLE_W_PCT / 100) * WORLD_W * scale,
      d: (SQUARE_TABLE_H_PCT / 100) * WORLD_D * scale,
    };
  }
  if (table.kind === "oval") {
    return {
      w: (OVAL_TABLE_W_PCT / 100) * WORLD_W * scale,
      d: (ROUND_TABLE_H_PCT / 100) * WORLD_D * scale,
    };
  }
  const diameter = (ROUND_TABLE_W_PCT / 100) * WORLD_W * scale;
  return { w: diameter, d: (ROUND_TABLE_H_PCT / 100) * WORLD_D * scale };
}

/** Every seat of a table, in world coordinates (y = 0 is the floor). */
export function seatWorldPositions(
  table: TableWithSeats,
): Array<{ seat: SeatView; x: number; z: number }> {
  const centre = planToWorld(table.x, table.y);
  const seats = table.seats;
  if (table.kind === "row") {
    return seats.map((seat, i) => {
      const pos = rowSeatMapPos(table.y, i, seats.length, table.straight);
      const w = planToWorld(pos.x, pos.y);
      return { seat, x: w.x, z: w.z };
    });
  }
  if (table.kind === "long") {
    const size = tableWorldSize(table);
    const half = Math.ceil(seats.length / 2);
    return seats.map((seat, i) => {
      if (table.orient === "h") {
        // Horizontal long table: seats run along the top and bottom edges.
        const side = i < half ? 0 : 1;
        const idx = side === 0 ? i : i - half;
        const count = side === 0 ? half : seats.length - half;
        const x = centre.x - size.w / 2 + ((idx + 0.5) / count) * size.w;
        const z =
          centre.z +
          (side === 0 ? -1 : 1) * (size.d / 2 + LONG_TABLE_OVERHANG * LONG_TABLE_W_PCT * PLAN_TO_WORLD);
        return { seat, x, z };
      }
      // Vertical long table: seats run down both long sides.
      const side = i < half ? 0 : 1;
      const idx = side === 0 ? i : i - half;
      const count = side === 0 ? half : seats.length - half;
      const x =
        centre.x +
        (side === 0 ? -1 : 1) * (size.w / 2 + LONG_TABLE_OVERHANG * LONG_TABLE_W_PCT * PLAN_TO_WORLD);
      const z = centre.z - size.d / 2 + ((idx + 0.5) / count) * size.d;
      return { seat, x, z };
    });
  }
  // v2.28: square seats sit around the four sides (layout.ts
  // squareSeatPos, box-%) — converted to world the same way the 2D
  // map converts them to dots, so a square's 3D chairs and its 2D
  // dots are the same seats in the same places.
  if (table.kind === "square") {
    const size = tableWorldSize(table);
    return seats.map((seat, i) => {
      const pos = squareSeatPos(i, seats.length);
      return {
        seat,
        x: centre.x + ((pos.px - 50) / 100) * size.w,
        z: centre.z + ((pos.py - 50) / 100) * size.d,
      };
    });
  }
  // Round table: seats on the ring, same angles as the 2D map
  // (angle 0 is the top of the table, going clockwise). An oval
  // (v2.28) uses the same angles on an ELLIPTICAL orbit — its box
  // is wider than it is tall, so the x orbit is the wider one.
  const scale = table.scale && table.scale > 0 && table.scale <= 1 ? table.scale : 1;
  const size = tableWorldSize(table);
  const orbitX = (size.w * SEAT_ORBIT) / 2;
  const orbitZ = (size.d * SEAT_ORBIT) / 2;
  return seats.map((seat, i) => {
    const angle = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
    return {
      seat,
      x: centre.x + orbitX * Math.cos(angle),
      z: centre.z + orbitZ * Math.sin(angle),
    };
  });
}

/**
 * The table that holds one of the guest's seats (P1-7 "find my table").
 * Returns the table label, or null when the guest holds nothing yet.
 */
export function findMyTableLabel(
  tables: TableWithSeats[],
  mySeatIds: Set<string>,
): string | null {
  for (const table of tables) {
    if (table.seats.some((s) => mySeatIds.has(s.id))) return table.label;
  }
  return null;
}

/**
 * The CSS transform that zooms the 2D map onto one table (P1-7).
 * The table's centre lands exactly in the middle of the frame at
 * ZOOM_2D_SCALE magnification; transform-origin is the frame's top
 * left so the translate is in plain frame pixels. With no table the
 * map is untransformed (the identity).
 */
export function zoomTransform2D(
  table: TableWithSeats | null,
  mapWidthPx: number,
): string {
  if (!table) return "none";
  const mapHeightPx = mapWidthPx / HALL_ASPECT;
  const cx = (table.x / 100) * mapWidthPx;
  const cy = (table.y / 100) * mapHeightPx;
  const s = ZOOM_2D_SCALE;
  const tx = mapWidthPx / 2 - s * cx;
  const ty = mapHeightPx / 2 - s * cy;
  return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s})`;
}

/** How many of a table's seats are still free (for the 3D readout). */
export function freeSeatCount(table: TableWithSeats): number {
  return table.seats.filter((s) => s.status === "FREE").length;
}

/** A camera pose: where the eye stands, what it looks at. */
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

/** Whole hall from above — the isometric overview. Kept one tap
 * away; D-HT3 (first frame) stays reversible for Shady's end review. */
export function wholeHallPose(): CameraPose {
  return { position: [...CAMERA_POS], target: [0, 0, 0] };
}

/**
 * Enter with your eyes (Wave 4, D-HT3 recommended option): the
 * first 3D frame stands at the hall's own entrance, eye-level,
 * looking down the room to the stage — the photo's viewpoint, not
 * a doll's house. Entrance/stage come from the resolved twin
 * features, so a side entrance really is where the guest stands.
 */
export function doorViewPose(
  entrance: { x0: number; x1: number; y0: number; y1: number } | null,
  stage: { x0: number; x1: number; y0: number; y1: number } | null,
): CameraPose {
  const door = entrance
    ? planToWorld((entrance.x0 + entrance.x1) / 2, entrance.y1)
    : { x: 0, z: WORLD_D / 2 };
  const far = stage
    ? planToWorld((stage.x0 + stage.x1) / 2, (stage.y0 + stage.y1) / 2)
    : { x: 0, z: -WORLD_D / 2 };
  // An eye at the threshold, a step above standing height: the
  // lintel top is 1.375 and the table top 0.56, so 2.9 clears
  // the doors (they frame the bottom of the shot) while the
  // aisle, tables and stage read in depth. The eye stands
  // just INSIDE the threshold: screenshot-read, an eye behind
  // the closed door panels sees their backs as a brown slab
  // blocking a quarter of the canvas. The arrival pull-back
  // starts outside, so the push still passes through the
  // doorway and the doors sweep clear — doors, then hall. The old pose stood
  // at y=4.2, z=door+5.2 — and CameraRig then re-scaled it to
  // the whole-hall fit distance, landing the eye at y≈4.4,
  // 5.7 units behind the entrance wall on a portrait phone: a
  // doll's-house overview, not entering. This pose is authored
  // and final (CameraRig must not fit-scale it, exactly like
  // the seat pose): a real door does not move with canvas size.
  // Three-quarter from the door corner, offset toward the hall
  // centre so a side entrance never puts the eye out through
  // the side wall; straight-on is a flat elevation (rows hide
  // behind rows — screenshot-proven).
  const cornerX = Math.max(-4.2, Math.min(4.2, door.x + (door.x > 0.5 ? -2.4 : 2.4)));
  return {
    position: [cornerX, 2.9, door.z - 0.6],
    target: [far.x * 0.3, 0.15, far.z * 0.05],
  };
}

/**
 * See it from your seat (the twin headline): the eye sits at the
 * guest's own seat, seated eye height, looking toward the stage.
 * The guest judges their real view — stage, aisle, neighbours —
 * before the night, from the exact chair they picked.
 */
export function seatViewPose(
  seat: { x: number; z: number },
  stage: { x0: number; x1: number; y0: number; y1: number } | null,
): CameraPose {
  const far = stage
    ? planToWorld((stage.x0 + stage.x1) / 2, (stage.y0 + stage.y1) / 2)
    : { x: 0, z: -WORLD_D / 2 };
  return {
    position: [seat.x, 1.25, seat.z + 1.3],
    target: [far.x, 1.0, far.z],
  };
}

/**
 * Arrival push (commercial demo coherence round): entering 3D is a
 * short camera push — the eye starts pulled back along the SAME
 * view direction (doors behind you, hall opening ahead) and eases
 * to the pose. The pull-back is a capped DISTANCE behind the
 * pose, never a multiple of the distance to the target: the old
 * 1.35×-of-target rule pulled the door eye 5.33 units up and out
 * (start y≈5.9, behind the entrance wall), so arrival read as a
 * fly-in over the roof, not through the doors. 2.4 units is one
 * threshold step at every viewpoint. Reduced-motion and the Skip
 * control jump straight to the pose (CameraRig); the final frame
 * is identical either way.
 */
export const ARRIVAL_PULLBACK_MAX = 2.4;

export function arrivalStartPose(pose: CameraPose): CameraPose {
  const [px, py, pz] = pose.position;
  const [tx, ty, tz] = pose.target;
  const dx = px - tx;
  const dy = py - ty;
  const dz = pz - tz;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const pull = Math.min(ARRIVAL_PULLBACK_MAX, dist * 0.35);
  return {
    position: [
      px + (dx / dist) * pull,
      py + (dy / dist) * pull,
      pz + (dz / dist) * pull,
    ],
    target: pose.target,
  };
}

/**
 * Sparse dust in the hall light — ONE static Points draw, no
 * animation loop (frameloop="demand" stays: an idle scene costs
 * nothing and reduced-motion guests see the same still air).
 * Deterministic (seeded LCG) so every guest and every screenshot
 * sees the same hall; the budget is the cap, not a target.
 */
export const HALL_PARTICLE_BUDGET = 140;

export function hallParticlePositions(): number[] {
  let seed = 20261221;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const out: number[] = [];
  for (let i = 0; i < HALL_PARTICLE_BUDGET; i++) {
    out.push((rand() * 2 - 1) * 4.8, 0.4 + rand() * 2.9, (rand() * 2 - 1) * 6.2);
  }
  return out;
}
