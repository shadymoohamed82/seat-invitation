"use client";

/**
 * The 3D hall twin (P0-7) — a perspective view of the SAME
 * layout the 2D map draws (src/components/hall3d/geometry.ts reuses
 * the layout.ts math, so the 3D scene can never drift from the 2D map).
 *
 * - First frame stands at the door, eye-level (Wave 4 D-HT3
 *   recommended option, reversible): enter with your eyes, then
 *   one tap to the whole hall or to your own seat's view.
 * - Tap a gold seat to pick it — the same onSeatClick as the 2D map,
 *   so confirming from 3D is the same confirm screen as from 2D.
 * - Tap a table to zoom to it; tap the floor (or "Whole hall") to zoom
 *   back out. Pinch/pan exist but are never required for the task.
 * - `frameloop="demand"`: the scene renders only when something
 *   changes, so it does not burn battery while the guest reads the
 *   invitation. Seats are ONE instanced mesh (300 seats = 1 draw call)
 *   and every table kind is one instanced mesh too.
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
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import {
  MeshBVH,
  acceleratedRaycast,
} from "three-mesh-bvh";
import { resolveTwinFeatures } from "@/lib/shared/twin-features";
import {
  CHAIR_BACK_OFFSET,
  CHAIR_BACK_WIDTH,
  HALL3D_FOV,
  SEAT_HEIGHT,
  SEAT_RADIUS_BOTTOM,
  SEAT_RADIUS_TOP,
  WORLD_D,
  WORLD_W,
  hallParticlePositions,
  planToWorld,
  seatWorldPositions,
  tableRenderSize,
  tableWorldSize,
} from "./geometry";
import type { TableWithSeats } from "@/lib/types";
import { CameraRig, SeatScreenBridge } from "./CameraRig";
import { FloorAndStage, HeroSeats, TablesAndSeats, useTableInstances } from "./SceneBuilders";
import { hall3dRenderBudget, hall3dSeatIdsSignature, hall3dShadowCasterSignature, hall3dTablesSignature, seatColor, type FlatSeat, type Hall3DProps } from "./scene-shared";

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

/**
 * Identity stabiliser: return the previous value while its content
 * signature is unchanged. The poll (and the parent's per-render
 * seat-id Sets) churn identities every few seconds; without this,
 * every memo/effect below re-ran per unchanged poll — rewriting
 * all instance matrices/colours, re-uploading the GPU buffers and
 * invalidating a demand frame while the guest just reads. A
 * discarded concurrent render can only cache a content-equal
 * value, so the render-phase ref write cannot go stale.
 */
function useStableBySignature<T>(value: T, signature: string): T {
  const ref = useRef<{ signature: string; value: T } | null>(null);
  if (ref.current === null || ref.current.signature !== signature) {
    ref.current = { signature, value };
  }
  return ref.current.value;
}

function Scene({
  tables: tablesProp,
  theme,
  mySeatIds: mySeatIdsProp,
  selectedSeatIds: selectedSeatIdsProp,
  onSeatClick,
  focusedTableLabel,
  onFocusTable,
  features,
  viewMode,
  skipEntrySignal,
  viewResetSignal,
  onEntryPushChange,
}: Hall3DProps) {
  const invalidate = useThree((s) => s.invalidate);
  // Content-stable inputs (see useStableBySignature): an unchanged
  // poll keeps these identities, so no derived memo or instance
  // effect below runs and the demand loop stays asleep.
  const tables = useStableBySignature(
    tablesProp, hall3dTablesSignature(tablesProp));
  const mySeatIds = useStableBySignature(
    mySeatIdsProp, hall3dSeatIdsSignature(mySeatIdsProp));
  const selectedSeatIds = useStableBySignature(
    selectedSeatIdsProp, hall3dSeatIdsSignature(selectedSeatIdsProp));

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
  const vipTables = useMemo(() => tables.filter((t) => t.vip), [tables]);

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

  // Shadow map: baked, not per-frame. The casters (seats, backs,
  // round tables) never move — only the camera does — so
  // autoUpdate=false (set on the Canvas below) stops three.js
  // re-rendering the 1024x1024 depth pass on every arrival-push
  // and orbit frame. This effect re-bakes only when a caster
  // really changes; it is a passive effect, so it runs after the
  // layout effects below have written the instance matrices it
  // bakes. A status poll recolours seats and does not rebake.
  const gl = useThree((s) => s.gl);
  const shadowCasterSignature = useMemo(
    () =>
      hall3dShadowCasterSignature(
        flatSeats.map((fs) => ({ id: fs.seat.id, x: fs.x, z: fs.z })),
        mySeatIds,
        selectedSeatIds,
        cylinderTables.map((t) => ({ id: t.id, ...planToWorld(t.x, t.y) })),
      ),
    [flatSeats, mySeatIds, selectedSeatIds, cylinderTables],
  );
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, shadowCasterSignature, invalidate]);

  // Geometries, built once and BVH-accelerated where they are raycast
  // as plain meshes (tables, floor, stage). Seats keep native raycast.
  // v2.28: chair backs (one thin box per seat) and centrepieces (one
  // gold cylinder per round/square/oval table, two per long table)
  // are pure decoration — they never raycast (raycast={() => null}
  // below), so a tap always reaches the seat or table behind them.
  const geometries = useMemo(() => {
    // Draped cloth: wider at the top, falling in — a dressed
    // table, not a drum. 24 segments keeps the rim smooth.
    const table = new THREE.CylinderGeometry(1, 0.82, 1, 24);
    buildBVH(table);
    const box = new THREE.BoxGeometry(1, 1, 1);
    buildBVH(box);
    const floor = new THREE.BoxGeometry(1, 1, 1);
    buildBVH(floor);
    const seat = new THREE.CylinderGeometry(SEAT_RADIUS_TOP, SEAT_RADIUS_BOTTOM, SEAT_HEIGHT, 14);
    const crown = new THREE.ConeGeometry(0.16, 0.32, 4);
    const chairBack = new THREE.BoxGeometry(CHAIR_BACK_WIDTH, 0.54, 0.045);
    // Floral mound, not a gold can: a low sphere catches the
    // accent light like a centrepiece arrangement.
    const centrepiece = new THREE.SphereGeometry(0.16, 12, 10);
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
      const size = tableRenderSize(t);
      const w = planToWorld(t.x, t.y);
      p.set(w.x, 0.28, w.z);
      s.set(size.w / 2, 0.56, size.d / 2);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(theme.surface));
    });
    mesh.count = cylinderTables.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [cylinderTables, theme, invalidate]);

  const { otherRef, crownRef } = useTableInstances(
    otherTables, vipTables, invalidate,
  );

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
      // Just out from the seat centre: the back stands behind the
      // chair, not under it (tucked in for aisle room, geometry.ts).
      p.set(fs.x + nx * CHAIR_BACK_OFFSET, 0.52, fs.z + nz * CHAIR_BACK_OFFSET);
      e.set(0, Math.atan2(nx, nz), 0);
      q.setFromEuler(e);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = flatSeats.length;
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
          out.push({ x: w.x - size.w / 4, y: topY + 0.1, z: w.z });
          out.push({ x: w.x + size.w / 4, y: topY + 0.1, z: w.z });
        } else {
          out.push({ x: w.x, y: topY + 0.1, z: w.z - size.d / 4 });
          out.push({ x: w.x, y: topY + 0.1, z: w.z + size.d / 4 });
        }
      } else {
        out.push({ x: w.x, y: topY + 0.1, z: w.z });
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
    mesh.count = centrepieces.length;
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
    mesh.count = flatSeats.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [flatSeats, mySeatIds, selectedSeatIds, theme, invalidate]);

  // Wave 4 A1: the SAME feature truth the 2D map draws. An element
  // the venue does not list does not exist here either.
  const twin = resolveTwinFeatures(tables, features);
  const toBox = (f: typeof twin.stage) =>
    f
      ? {
          label: f.label,
          box: planToWorld((f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2),
          w: ((f.x1 - f.x0) / 100) * WORLD_W,
          d: ((f.y1 - f.y0) / 100) * WORLD_D,
        }
      : null;
  const mySeatPos = flatSeats.find((fs) => mySeatIds?.has(fs.seat.id)) ?? null;
  // Hero seat spotlight: the guest's own (or just-picked) seats get
  // a floor ring + a still beam of light — shape and light, never
  // colour alone, and never raycast (taps pass through). Capped:
  // a party, not a second seat layer.
  const heroSeats = useMemo(
    () =>
      flatSeats
        .filter((fs) => mySeatIds?.has(fs.seat.id) || selectedSeatIds?.has(fs.seat.id))
        .slice(0, 12),
    [flatSeats, mySeatIds, selectedSeatIds],
  );
  // Sparse dust in the hall light: one static Points draw inside
  // the geometry budget; no loop, so demand rendering still idles.
  const particleGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(hallParticlePositions(), 3),
    );
    return g;
  }, []);
  useEffect(() => () => particleGeometry.dispose(), [particleGeometry]);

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
      {/* Depth haze: the far end softens like a real hall's air,
          never a black void. Fog colour = the room's own cream. */}
      <fog attach="fog" args={[theme.bg, 20, 38]} />
      {/* Calm evening light, measured 60-30-10: the cream room is
          the 60, ink/burgundy the 30, gold (free seats, small
          centrepieces, the stage edge) the 10. The old
          ambient+directional stack washed the floor grey and
          flattened every table into the slab. */}
      {/* Layered light (venue research: ambient base + warm key +
          cool fill + focal accent, banquet-warm 2700-3000K feel).
          ONE shadow-casting light only — point/spot shadows draw
          the scene again per face and kill mid phones. */}
      <ambientLight intensity={0.32} />
      <directionalLight
        position={[6, 12, 5]}
        intensity={1.6}
        color="#ffe3b3"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-near={4}
        shadow-camera-far={30}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-7, 6, -4]} intensity={0.35} color="#dfe8ff" />
      {/* v2.28: soft top light — the directional alone left the far
          side of the room flat. Sky = the venue's own cream, ground
          a warm dark, so the room reads deep instead of washed. */}
      <hemisphereLight args={[theme.bg, "#241c12", 0.5]} />
      {/* Focal accent on the stage when the hall lists one — the
          eye lands where the night happens. No shadow. */}
      {twin.stage && (
        <pointLight
          position={[
            planToWorld((twin.stage.x0 + twin.stage.x1) / 2, (twin.stage.y0 + twin.stage.y1) / 2).x,
            3.2,
            planToWorld((twin.stage.x0 + twin.stage.x1) / 2, (twin.stage.y0 + twin.stage.y1) / 2).z + 1.2,
          ]}
          intensity={14}
          distance={9}
          decay={2}
          color="#ffd9a0"
        />
      )}


      {/* Warm practical over the room's heart — evening, not noon.
          No shadow (one shadow light only, budget rule). */}
      <pointLight position={[0, 3.4, 0.6]} intensity={16} distance={13} decay={2} color="#ffcf96" />
      <FloorAndStage
        theme={theme} geometries={geometries} onFocusTable={onFocusTable}
        stage={toBox(twin.stage)} dance={toBox(twin.danceFloor)}
        entrance={toBox(twin.entrance)}
        extras={twin.extras.map((f) => toBox(f)!)}
      />
      <TablesAndSeats
        theme={theme} geometries={geometries}
        cylinderTables={cylinderTables} otherTables={otherTables}
        vipTables={vipTables} flatSeats={flatSeats} centrepieces={centrepieces}
        focusedTableLabel={focusedTableLabel} onFocusTable={onFocusTable}
        tapSeat={tapSeat} roundRef={roundRef} otherRef={otherRef}
        crownRef={crownRef} seatsRef={seatsRef}
        backsRef={backsRef} centrepieceRef={centrepieceRef}
      />
      {/* data-hero-seat rings + beams, instanced (SceneBuilders). */}
      <HeroSeats theme={theme} heroSeats={heroSeats} invalidate={invalidate} />
      <points geometry={particleGeometry} raycast={() => null}>
        <pointsMaterial
          color={theme.gold}
          size={0.045}
          sizeAttenuation
          transparent
          opacity={0.45}
          depthWrite={false}
        />
      </points>
      <CameraRig
        focus={focusedTableLabel} tables={tables} viewMode={viewMode}
        entrance={twin.entrance} stage={twin.stage} mySeatPos={mySeatPos}
        skipEntrySignal={skipEntrySignal}
        viewResetSignal={viewResetSignal}
        onEntryPushChange={onEntryPushChange}
      />
      <SeatScreenBridge seats={flatSeats} />
      <OrbitControls
        makeDefault
        enableDamping={false}
        enablePan
        maxPolarAngle={1.45}
        minPolarAngle={0.12}
      />
    </>
  );
}

export default function Hall3D(props: Hall3DProps) {
  const { theme } = props;
  // FPS budget: quality follows the device + hall size (see
  // hall3dRenderBudget) — computed once per mount, never mid-flight.
  const budget = useMemo(
    () =>
      hall3dRenderBudget({
        seatCount: props.tables.reduce((n, t) => n + t.seats.length, 0),
        deviceMemory: (navigator as { deviceMemory?: number }).deviceMemory,
        hardwareConcurrency: navigator.hardwareConcurrency,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // The context-lost listener must not outlive this scene: R3F
  // force-loses the context while tearing the canvas down, and a
  // listener left behind reports that intentional teardown as a
  // failure after the guest is already back on the confirm form
  // (which then loses its "See my table in 3D" button). Removed
  // on unmount; Hall3DView's exit guard covers the ordering race.
  const removeContextLostListenerRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      removeContextLostListenerRef.current?.();
      removeContextLostListenerRef.current = null;
    },
    [],
  );
  return (
    <Canvas
      frameloop="demand"
      shadows={budget.shadows}
      dpr={budget.dpr}
      gl={{ antialias: budget.antialias, alpha: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.14 }}
      onCreated={({ gl }) => {
        // Static casters, moving camera: bake the shadow map
        // once and re-bake on caster change (Scene effect), never
        // per frame. Harmless when the budget disabled shadows.
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
        // A lost WebGL context (GPU reset, too many contexts,
        // backgrounded tab on a low-memory phone) must send the
        // guest back to the 2D map with the reason — never leave
        // a frozen or black canvas with no way back.
        removeContextLostListenerRef.current?.();
        const onContextLost = (e: Event) => {
          e.preventDefault();
          props.onContextLost?.();
        };
        gl.domElement.addEventListener("webglcontextlost", onContextLost, {
          once: true,
        });
        removeContextLostListenerRef.current = () =>
          gl.domElement.removeEventListener("webglcontextlost", onContextLost);
      }}
      onPointerMissed={(e) => {
        // A tap on empty space zooms back out — same as tapping the floor.
        if (e.type === "click") props.onFocusTable(null);
      }}
      style={{ background: theme.bg, touchAction: "pan-y" }}
    >
      <PerspectiveCamera makeDefault fov={HALL3D_FOV} position={[0, 1.7, 8.2]} near={0.1} far={120} />
      <Scene {...props} />
    </Canvas>
  );
}
