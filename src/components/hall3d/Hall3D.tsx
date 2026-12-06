"use client";

/**
 * The 3D hall twin (P0-7) — an isometric doll's-house view of the SAME
 * layout the 2D map draws (src/components/hall3d/geometry.ts reuses
 * the layout.ts math, so the 3D scene can never drift from the 2D map).
 *
 * - Default camera is isometric (orthographic), slightly above and in
 *   front of the stage — the guest recognises the room in one glance.
 * - Tap a gold seat to pick it — the same onSeatClick as the 2D map,
 *   so confirming from 3D is the same confirm screen as from 2D.
 * - Tap a table to zoom to it; tap the floor (or "Whole hall") to zoom
 *   back out. Pinch/pan exist but are never required for the task.
 * - `frameloop="demand"`: the scene renders only when something
 *   changes, so it does not burn battery while the guest reads the
 *   invitation. Seats are ONE instanced mesh (300 seats = 1 draw call)
 *   and round tables are one instanced mesh too.
 * - Picking: seat taps resolve through the instanced mesh's instanceId
 *   (native raycast — 300 small cylinders are cheap). Table, floor
 *   and stage meshes raycast through a three-mesh-bvh bounding-volume
 *   hierarchy (see the patch below). The 2D map stays the default and
 *   the fallback — this component only ever loads when the guest asks
 *   for it (explicit dynamic import() in Hall3DView).
 * - v2.28 detail: chair backs on every seat, gold centrepieces on
 *   every table, a screen + podium + curtains on the stage, double
 *   doors + a carpet runner at the entrance, and a hemisphere light
 *   for depth. All of it is decoration that never raycasts — taps
 *   still reach the seat or table behind it. No new imports: the
 *   lazy chunk stays the same shape it was.
 *
 * Seat colours are the locked ones (gold = available, deep burgundy =
 * booked, gold crown = VIP) — the same theme object the 2D map uses.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, OrthographicCamera } from "@react-three/drei";
import {
  MeshBVH,
  acceleratedRaycast,
} from "three-mesh-bvh";
import { DANCE_FLOOR, ENTRANCE, STAGE } from "@/lib/layout";
import { tableOverlapsDanceFloor } from "@/lib/custom-venue";
import {
  CAMERA_POS,
  SEAT_HEIGHT,
  WORLD_D,
  WORLD_W,
  fitZoomForCanvas,
  planToWorld,
  seatWorldPositions,
  tableWorldSize,
} from "./geometry";
import type { SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

// three-mesh-bvh: BVH-accelerated raycasting for the table, floor and
// stage meshes — a tap resolves against a bounding-volume hierarchy
// instead of every triangle. Patched once, here, when this lazy chunk
// loads: 2D users never pay for it. Instanced seat meshes keep three's
// native raycast (300 small cylinders raycast cheaply, and a BVH over
// instances costs more than it saves).
if (
  THREE.Mesh.prototype.raycast !==
  (acceleratedRaycast as unknown as THREE.Mesh["raycast"])
) {
  THREE.Mesh.prototype.raycast = acceleratedRaycast as unknown as THREE.Mesh["raycast"];
}

function buildBVH(geometry: THREE.BufferGeometry): void {
  // Attaching a MeshBVH is what acceleratedRaycast consults; without
  // one the mesh falls back to three's own triangle loop. The cast is
  // nominal only: drei bundles its own copy of three-mesh-bvh, so the
  // `boundsTree` property type names that copy's class while this
  // file's MeshBVH comes from the top-level package — at runtime both
  // are the same BVH structure, and only this file's raycast patch
  // ever reads the tree.
  geometry.boundsTree = new MeshBVH(
    geometry,
  ) as unknown as NonNullable<THREE.BufferGeometry["boundsTree"]>;
}

interface Hall3DProps {
  tables: TableWithSeats[];
  theme: VenueTheme;
  mySeatIds?: Set<string>;
  selectedSeatIds?: Set<string>;
  onSeatClick?: (seat: SeatView) => void;
  /** The table the camera is zoomed to (null = the whole hall). */
  focusedTableLabel: string | null;
  onFocusTable: (label: string | null) => void;
}

interface FlatSeat {
  seat: SeatView;
  x: number;
  z: number;
  tableLabel: string;
}

/** Seat colour, by status — the same rule as SeatMap's seatFill. */
function seatColor(seat: SeatView, mine: boolean, theme: VenueTheme): string {
  if (seat.status === "BOOKED") return theme.burgundy;
  if (seat.status === "HELD") return mine ? theme.gold : "#A08A5A";
  return theme.gold;
}

/**
 * Camera rig: fits the whole hall on mount/resize, and animates to a
 * table (and back) when the focus changes. The animation runs inside
 * useFrame and keeps invalidating until it converges — with
 * frameloop="demand" the loop stops the moment the camera settles,
 * so an idle scene costs nothing. Outside an animation the rig does
 * nothing: the guest's own pan/zoom is never fought.
 */
function CameraRig({
  focus,
  tables,
}: {
  focus: string | null;
  tables: TableWithSeats[];
}) {
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const controls = useThree((s) => s.controls) as unknown as {
    target: THREE.Vector3;
    minZoom: number;
    maxZoom: number;
    update: () => void;
  } | null;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const desired = useRef({ target: new THREE.Vector3(0, 0, 0), zoom: 30 });
  const animating = useRef(false);
  // 3D Option 1: a guest who asked for reduced motion never gets
  // the eased camera flight — the camera jumps straight to its
  // target instead (the 0.18/frame lerp below is skipped). The
  // scene content is identical; only the motion is removed. Read
  // once per mount: the scene only ever mounts on the client, and
  // a mid-session OS setting change is not a case to chase.
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  // The zoom that fits the whole hall in the current canvas —
  // derived from the camera in geometry.ts, not guessed (the first
  // build used height/17.5 and cut the hall off on a phone).
  const fitZoom = useMemo(
    () => fitZoomForCanvas(size.width, size.height),
    [size.width, size.height],
  );
  // A focused table fills the frame: ~3.2× the fit zoom.
  const focusZoom = fitZoom * 3.2;

  useEffect(() => {
    if (controls) {
      controls.minZoom = fitZoom * 0.7;
      controls.maxZoom = fitZoom * 4.5;
    }
    // No focus: settle on the whole hall (mount + resize).
    if (!focus) {
      desired.current.target.set(0, 0, 0);
      desired.current.zoom = fitZoom;
      camera.zoom = fitZoom;
      camera.updateProjectionMatrix();
      if (controls) {
        controls.target.set(0, 0, 0);
        controls.update();
      }
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitZoom, size.width]);

  // A new focus starts an animation toward that table.
  useEffect(() => {
    if (!focus) {
      desired.current.target.set(0, 0, 0);
      desired.current.zoom = fitZoom;
      animating.current = true;
      return;
    }
    const table = tables.find((t) => t.label === focus);
    if (!table) return;
    const w = planToWorld(table.x, table.y);
    desired.current.target.set(w.x, 0, w.z);
    desired.current.zoom = focusZoom;
    animating.current = true;
  }, [focus, tables, fitZoom, focusZoom, size.height]);

  useFrame(() => {
    if (!animating.current || !controls) return;
    const d = desired.current;
    // Reduced motion: jump, don't ease — one frame to the target,
    // then the loop stops (see prefersReducedMotion above).
    if (prefersReducedMotion) {
      controls.target.copy(d.target);
      camera.zoom = d.zoom;
      camera.updateProjectionMatrix();
      controls.update();
      animating.current = false;
      invalidate();
      return;
    }
    controls.target.lerp(d.target, 0.18);
    camera.zoom += (d.zoom - camera.zoom) * 0.18;
    camera.updateProjectionMatrix();
    controls.update();
    const targetDone = controls.target.distanceTo(d.target) < 0.02;
    const zoomDone = Math.abs(camera.zoom - d.zoom) < 0.05;
    if (targetDone && zoomDone) {
      controls.target.copy(d.target);
      camera.zoom = d.zoom;
      camera.updateProjectionMatrix();
      controls.update();
      animating.current = false;
    }
    invalidate();
  });

  return null;
}

/**
 * Test hook for the verify harness (and nothing else): after every
 * rendered frame, the screen position of every seat is published on
 * window.__hall3dSeats — opaque seat ids + CSS pixels relative to the
 * canvas + status. No names, no guest data. The harness uses it to tap
 * a real free seat in 3D and prove the hold works, the way it taps a
 * real button in 2D.
 */
function SeatScreenBridge({ seats }: { seats: FlatSeat[] }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    const rect = gl.domElement.getBoundingClientRect();
    const v = new THREE.Vector3();
    const out = seats.map((s) => {
      // Chairs stand on the floor; project their tops (SEAT_HEIGHT —
      // the top is above the table, so it is the tappable point).
      v.set(s.x, SEAT_HEIGHT, s.z).project(camera);
      return {
        id: s.seat.id,
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
        status: s.seat.status,
      };
    });
    (window as unknown as { __hall3dSeats?: unknown }).__hall3dSeats = out;
  });
  return null;
}

function Scene({
  tables,
  theme,
  mySeatIds,
  selectedSeatIds,
  onSeatClick,
  focusedTableLabel,
  onFocusTable,
}: Hall3DProps) {
  const invalidate = useThree((s) => s.invalidate);

  // Flat seat list, in table order — the instanced mesh's instanceId
  // IS the index into this list, so a tap resolves to a real seat.
  const flatSeats = useMemo<FlatSeat[]>(
    () =>
      tables.flatMap((t) =>
        seatWorldPositions(t).map((p) => ({
          seat: p.seat,
          x: p.x,
          z: p.z,
          tableLabel: t.label,
        })),
      ),
    [tables],
  );
  const cylinderTables = useMemo(
    // v2.28: ovals join the round instanced mesh — an oval IS a
    // cylinder scaled non-uniformly (tableWorldSize gives it the
    // wider w), so no second mesh is needed.
    () => tables.filter((t) => t.kind === "round" || t.kind === "oval"),
    [tables],
  );
  const otherTables = useMemo(
    () => tables.filter((t) => t.kind !== "round" && t.kind !== "oval"),
    [tables],
  );
  const isRowHall = tables.some((t) => t.kind === "row");

  // A signature of every seat's state: when the 3s poll changes a
  // seat, the instance colours (and the frame) refresh. With
  // frameloop="demand" nothing re-renders unless this changes.
  const seatSignature = useMemo(
    () =>
      tables
        .map((t) => t.seats.map((s) => `${s.id}:${s.status}`).join(","))
        .join("|"),
    [tables],
  );
  useEffect(() => {
    invalidate();
  }, [seatSignature, invalidate]);

  // Geometries, built once and BVH-accelerated where they are raycast
  // as plain meshes (tables, floor, stage). Seats keep native raycast.
  // v2.28: chair backs (one thin box per seat) and centrepieces (one
  // gold cylinder per round/square/oval table, two per long table)
  // are pure decoration — they never raycast (raycast={() => null}
  // below), so a tap always reaches the seat or table behind them.
  const geometries = useMemo(() => {
    const table = new THREE.CylinderGeometry(1, 1, 1, 28);
    buildBVH(table);
    const box = new THREE.BoxGeometry(1, 1, 1);
    buildBVH(box);
    const floor = new THREE.BoxGeometry(1, 1, 1);
    buildBVH(floor);
    const seat = new THREE.CylinderGeometry(0.17, 0.2, SEAT_HEIGHT, 12);
    const crown = new THREE.ConeGeometry(0.24, 0.5, 4);
    const chairBack = new THREE.BoxGeometry(0.34, 0.45, 0.06);
    const centrepiece = new THREE.CylinderGeometry(0.09, 0.11, 0.28, 12);
    return { table, box, floor, seat, crown, chairBack, centrepiece };
  }, []);
  useEffect(
    () => () => {
      geometries.table.dispose();
      geometries.box.dispose();
      geometries.floor.dispose();
      geometries.seat.dispose();
      geometries.crown.dispose();
      geometries.chairBack.dispose();
      geometries.centrepiece.dispose();
    },
    [geometries],
  );

  // Round tables: one instanced cylinder, per-instance scale + colour.
  const roundRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = roundRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    cylinderTables.forEach((t, i) => {
      const size = tableWorldSize(t);
      const w = planToWorld(t.x, t.y);
      p.set(w.x, 0.28, w.z);
      s.set(size.w / 2, 0.56, size.d / 2);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(t.vip ? theme.gold : theme.surface));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [cylinderTables, theme, invalidate]);

  // Chair backs — one thin box per seat, just outside the seat away
  // from its table, turned to face the table (yaw from the table
  // centre). The top (0.645) stays below the seat top (0.7), so a
  // back never covers the tappable point, and the mesh never
  // raycasts — taps pass through to the seat behind it.
  const tableCentres = useMemo(() => {
    const map = new Map<string, { x: number; z: number }>();
    for (const t of tables) map.set(t.label, planToWorld(t.x, t.y));
    return map;
  }, [tables]);
  const backsRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = backsRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    flatSeats.forEach((fs, i) => {
      const centre = tableCentres.get(fs.tableLabel) ?? { x: fs.x, z: fs.z };
      const dx = fs.x - centre.x;
      const dz = fs.z - centre.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;
      // 0.17 out from the seat centre: the back stands behind the
      // chair, not under it.
      p.set(fs.x + nx * 0.17, 0.42, fs.z + nz * 0.17);
      e.set(0, Math.atan2(nx, nz), 0);
      q.setFromEuler(e);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [flatSeats, tableCentres, invalidate]);

  // Centrepieces — a gold cylinder on every dressed table: one at
  // the centre of a round/square/oval table, two along a long table
  // (a third of the length in from each end). Rows are bands, not
  // tables, so they get none.
  const centrepieces = useMemo(() => {
    const out: Array<{ x: number; y: number; z: number }> = [];
    for (const t of tables) {
      if (t.kind === "row") continue;
      const size = tableWorldSize(t);
      const w = planToWorld(t.x, t.y);
      const topY = t.kind === "round" || t.kind === "oval" ? 0.56 : 0.46;
      if (t.kind === "long") {
        if (t.orient === "h") {
          out.push({ x: w.x - size.w / 4, y: topY + 0.14, z: w.z });
          out.push({ x: w.x + size.w / 4, y: topY + 0.14, z: w.z });
        } else {
          out.push({ x: w.x, y: topY + 0.14, z: w.z - size.d / 4 });
          out.push({ x: w.x, y: topY + 0.14, z: w.z + size.d / 4 });
        }
      } else {
        out.push({ x: w.x, y: topY + 0.14, z: w.z });
      }
    }
    return out;
  }, [tables]);
  const centrepieceRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = centrepieceRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    centrepieces.forEach((cp, i) => {
      p.set(cp.x, cp.y, cp.z);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [centrepieces, invalidate]);

  // Seats: one instanced mesh, colour by status, my seats slightly bigger.
  const seatsRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = seatsRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    flatSeats.forEach((fs, i) => {
      const mine = mySeatIds?.has(fs.seat.id) ?? false;
      const selected = selectedSeatIds?.has(fs.seat.id) ?? false;
      const scale = mine || selected ? 1.35 : 1;
      // The cylinder is centred on its origin: half its height up.
      p.set(fs.x, SEAT_HEIGHT / 2, fs.z);
      s.set(scale, scale, scale);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(seatColor(fs.seat, mine, theme)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [flatSeats, mySeatIds, selectedSeatIds, theme, invalidate]);

  const stage = planToWorld((STAGE.x0 + STAGE.x1) / 2, (STAGE.y0 + STAGE.y1) / 2);
  const stageW = ((STAGE.x1 - STAGE.x0) / 100) * WORLD_W;
  const stageD = ((STAGE.y1 - STAGE.y0) / 100) * WORLD_D;
  const dance = planToWorld(
    (DANCE_FLOOR.x0 + DANCE_FLOOR.x1) / 2,
    (DANCE_FLOOR.y0 + DANCE_FLOOR.y1) / 2,
  );
  const danceW = ((DANCE_FLOOR.x1 - DANCE_FLOOR.x0) / 100) * WORLD_W;
  const danceD = ((DANCE_FLOOR.y1 - DANCE_FLOOR.y0) / 100) * WORLD_D;
  const entrance = planToWorld(
    (ENTRANCE.x0 + ENTRANCE.x1) / 2,
    (ENTRANCE.y0 + ENTRANCE.y1) / 2,
  );
  const entranceW = ((ENTRANCE.x1 - ENTRANCE.x0) / 100) * WORLD_W;

  // The dance floor is drawn only when no table sits on it — the same
  // rule as the 2D map (a 3–4 column custom hall covers it).
  const showDanceFloor =
    !isRowHall && !tables.some((t) => tableOverlapsDanceFloor(t));

  function tapSeat(e: { instanceId?: number; stopPropagation: () => void }) {
    e.stopPropagation();
    if (e.instanceId == null) return;
    const fs = flatSeats[e.instanceId];
    if (!fs || !onSeatClick) return;
    const mine = mySeatIds?.has(fs.seat.id) ?? false;
    const selected = selectedSeatIds?.has(fs.seat.id) ?? false;
    // A booked seat (or a hold that is not mine) is a disabled button
    // in 2D — in 3D the tap simply does nothing, for the same reason.
    if (fs.seat.status !== "FREE" && !mine && !selected) return;
    onSeatClick(fs.seat);
  }

  return (
    <>
      {/* The scene background is the venue's own cream — with
        alpha:false the WebGL clear colour is opaque black by
        default, and the first screenshots showed a black void. */}
      <color attach="background" args={[theme.bg]} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[6, 12, 5]} intensity={1.6} />
      {/* v2.28: soft top light — the directional alone left the far
          side of the room flat. Sky = the venue's own cream, ground
          a warm dark, so the room reads deep instead of washed. */}
      <hemisphereLight args={[theme.bg, "#241c12", 0.4]} />

      {/* Floor slab — tap it to zoom back out to the whole hall. */}
      <mesh
        geometry={geometries.floor}
        position={[0, -0.16, 0]}
        scale={[WORLD_W + 0.6, 0.32, WORLD_D + 0.6]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onFocusTable(null);
        }}
      >
        <meshStandardMaterial color={theme.surface} roughness={0.95} />
      </mesh>

      {/* Stage — far end, with a gold top plate. */}
      <mesh
        geometry={geometries.box}
        position={[stage.x, 0.3, stage.z]}
        scale={[stageW, 0.6, stageD]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.ink} roughness={0.8} />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[stage.x, 0.62, stage.z]}
        scale={[stageW, 0.05, stageD]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.5} />
      </mesh>

      {/* v2.28 stage dressing: a projection screen standing on the
          stage (gold frame, dark face — the photo hall's big screen),
          a podium to the left of it, and burgundy curtains framing
          the stage. Decoration only — a tap here does nothing. */}
      <mesh
        geometry={geometries.box}
        position={[stage.x, 1.45, stage.z - stageD / 2 - 0.06]}
        scale={[stageW * 0.7, 1.7, 0.05]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.5} />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[stage.x, 1.42, stage.z - stageD / 2 - 0.02]}
        scale={[stageW * 0.7 - 0.12, 1.6, 0.05]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.ink} roughness={0.6} />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[stage.x - stageW / 2 - 0.55, 0.45, stage.z + 0.2]}
        scale={[0.5, 0.9, 0.5]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.ink} roughness={0.8} />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[stage.x - stageW / 2 - 0.55, 0.92, stage.z + 0.2]}
        scale={[0.56, 0.05, 0.56]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.5} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`curtain-${side}`}
          geometry={geometries.box}
          position={[stage.x + side * (stageW / 2 + 0.28), 0.9, stage.z - 0.1]}
          scale={[0.5, 1.8, 0.3]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.burgundy} roughness={0.95} />
        </mesh>
      ))}

      {/* Dance floor — wooden centre, only when no table covers it. */}
      {showDanceFloor && (
        <mesh
          geometry={geometries.box}
          position={[dance.x, 0.03, dance.z]}
          scale={[danceW, 0.06, danceD]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.goldDeep} roughness={0.9} />
        </mesh>
      )}

      {/* Entrance marker — the gold strip at the near end. */}
      <mesh
        geometry={geometries.box}
        position={[entrance.x, 0.03, entrance.z]}
        scale={[entranceW, 0.06, 0.6]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.6} />
      </mesh>

      {/* v2.28 entrance: double doors at the near end with a gold
          lintel, and a burgundy carpet runner from the doors to the
          dance floor — the room now has a way in, not just a strip. */}
      {[-1, 1].map((side) => (
        <mesh
          key={`door-${side}`}
          geometry={geometries.box}
          position={[entrance.x + side * (entranceW / 4), 0.8, entrance.z + 0.35]}
          scale={[entranceW / 2 - 0.12, 1.6, 0.15]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.ink} roughness={0.8} />
        </mesh>
      ))}
      <mesh
        geometry={geometries.box}
        position={[entrance.x, 1.68, entrance.z + 0.35]}
        scale={[entranceW, 0.15, 0.2]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.5} />
      </mesh>
      {showDanceFloor && (
        <mesh
          geometry={geometries.box}
          position={[
            entrance.x,
            0.02,
            (entrance.z + (dance.z + danceD / 2)) / 2,
          ]}
          scale={[1.2, 0.04, entrance.z - (dance.z + danceD / 2)]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.burgundy} roughness={0.95} />
        </mesh>
      )}

      {/* Round tables — one instanced mesh. Tap a table to zoom to it. */}
      <instancedMesh
        key={`round-${cylinderTables.length}`}
        ref={roundRef}
        args={[undefined, undefined, Math.max(1, cylinderTables.length)]}
        geometry={geometries.table}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.instanceId == null) return;
          const t = cylinderTables[e.instanceId];
          if (t) onFocusTable(focusedTableLabel === t.label ? null : t.label);
        }}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.85} />
      </instancedMesh>

      {/* Long tables and row bands — few enough for plain meshes. */}
      {otherTables.map((t) => {
        const size = tableWorldSize(t);
        const w = planToWorld(t.x, t.y);
        const isRow = t.kind === "row";
        return (
          <mesh
            key={t.id}
            geometry={geometries.box}
            position={[w.x, isRow ? 0.09 : 0.23, w.z]}
            scale={[size.w, isRow ? 0.18 : 0.46, size.d]}
            onPointerDown={(e) => {
              e.stopPropagation();
              onFocusTable(focusedTableLabel === t.label ? null : t.label);
            }}
          >
            <meshStandardMaterial
              color={t.vip ? theme.gold : theme.surface}
              roughness={0.85}
            />
          </mesh>
        );
      })}

      {/* VIP crowns — a small gold cone above each VIP table. */}
      {tables
        .filter((t) => t.vip)
        .map((t) => {
          const w = planToWorld(t.x, t.y);
          return (
            <mesh
              key={`crown-${t.id}`}
              geometry={geometries.crown}
              position={[w.x, 0.85, w.z]}
              rotation={[0, Math.PI / 4, 0]}
              onPointerDown={(e) => {
                e.stopPropagation();
                onFocusTable(focusedTableLabel === t.label ? null : t.label);
              }}
            >
              <meshStandardMaterial color={theme.gold} roughness={0.4} />
            </mesh>
          );
        })}

      {/* Seats — one instanced mesh for the whole hall. */}
      <instancedMesh
        key={`seats-${flatSeats.length}`}
        ref={seatsRef}
        args={[undefined, undefined, Math.max(1, flatSeats.length)]}
        geometry={geometries.seat}
        onPointerDown={tapSeat}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.7} />
      </instancedMesh>

      {/* v2.28: chair backs — one thin box per seat, turned to face
          its table. Decoration only (no raycast): a tap passes
          through to the seat behind it. */}
      <instancedMesh
        key={`backs-${flatSeats.length}`}
        ref={backsRef}
        args={[undefined, undefined, Math.max(1, flatSeats.length)]}
        geometry={geometries.chairBack}
        raycast={() => null}
      >
        <meshStandardMaterial color={theme.ink} roughness={0.9} />
      </instancedMesh>

      {/* v2.28: centrepieces — a gold cylinder on every dressed
          table. Decoration only (no raycast). */}
      <instancedMesh
        key={`centrepieces-${centrepieces.length}`}
        ref={centrepieceRef}
        args={[undefined, undefined, Math.max(1, centrepieces.length)]}
        geometry={geometries.centrepiece}
        raycast={() => null}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.4} />
      </instancedMesh>

      <CameraRig focus={focusedTableLabel} tables={tables} />
      <SeatScreenBridge seats={flatSeats} />
      <OrbitControls
        makeDefault
        enableDamping={false}
        enablePan
        maxPolarAngle={Math.PI / 2.15}
        minPolarAngle={0.15}
      />
    </>
  );
}

export default function Hall3D(props: Hall3DProps) {
  const { theme } = props;
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: false }}
      onPointerMissed={(e) => {
        // A tap on empty space zooms back out — same as tapping the floor.
        if (e.type === "click") props.onFocusTable(null);
      }}
      style={{ background: theme.bg, touchAction: "pan-y" }}
    >
      <OrthographicCamera makeDefault position={CAMERA_POS} near={0.1} far={300} />
      <Scene {...props} />
    </Canvas>
  );
}
