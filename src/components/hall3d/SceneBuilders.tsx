"use client";

/**
 * Hall3D scene builders — floor/stage/entrance and tables/seats
 * (row 3 (i); JSX moved verbatim from Hall3D's Scene). Scene stays
 * the orchestrator (state, tap handling); these builders draw
 * what Scene hands them and own the non-round/crown instancing.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { WORLD_D, WORLD_W, boxTableInstance, heroSeatInstance, planToWorld } from "./geometry";
import type { TableWithSeats, VenueTheme } from "@/lib/types";
import type { FlatSeat, SceneGeometries } from "./scene-shared";

type Box = { x: number; z: number };

export interface FeatureBox { box: Box; w: number; d: number; label: string }

/** Instance matrices for non-round tables + VIP crowns (the old
 * per-table meshes, now one draw call each; neither casts shadow,
 * exactly as before, so the baked shadow signature is untouched).
 * count=n: args allocate Math.max(1,n), and an empty kind must
 * not draw a phantom identity instance at the origin. */
export function useTableInstances(
  otherTables: TableWithSeats[],
  vipTables: TableWithSeats[],
  invalidate: () => void,
) {
  const otherRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = otherRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    otherTables.forEach((t, i) => {
      const b = boxTableInstance(t);
      p.set(b.x, b.y, b.z);
      s.set(b.w, b.h, b.d);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = otherTables.length;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [otherTables, invalidate]);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = crownRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, Math.PI / 4, 0),
    );
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    vipTables.forEach((t, i) => {
      const w = planToWorld(t.x, t.y);
      p.set(w.x, 0.76, w.z);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = vipTables.length;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [vipTables, invalidate]);
  return { otherRef, crownRef };
}

/** Room skirting boxes: a low perimeter wall framing the plan
 * as a room instead of a raft. It claims no venue feature (no
 * columns, chandeliers or curtains are invented). Positions /
 * scales are the old per-side meshes' exact values. */
export const SKIRTING_BOXES = [
  { p: [0, 0.14, -WORLD_D / 2 - 0.18], s: [WORLD_W + 0.7, 0.28, 0.14] },
  { p: [0, 0.14, WORLD_D / 2 + 0.18], s: [WORLD_W + 0.7, 0.28, 0.14] },
  { p: [-WORLD_W / 2 - 0.18, 0.14, 0], s: [0.14, 0.28, WORLD_D + 0.7] },
  { p: [WORLD_W / 2 + 0.18, 0.14, 0], s: [0.14, 0.28, WORLD_D + 0.7] },
] as const;

/** Foil trim boxes capping the skirting — same exact values as
 * the old per-side meshes. */
export const TRIM_BOXES = [
  { p: [0, 0.3, -WORLD_D / 2 - 0.18], s: [WORLD_W + 0.74, 0.035, 0.18] },
  { p: [0, 0.3, WORLD_D / 2 + 0.18], s: [WORLD_W + 0.74, 0.035, 0.18] },
  { p: [-WORLD_W / 2 - 0.18, 0.3, 0], s: [0.18, 0.035, WORLD_D + 0.74] },
  { p: [WORLD_W / 2 + 0.18, 0.3, 0], s: [0.18, 0.035, WORLD_D + 0.74] },
] as const;

/**
 * Skirting + trim as two instanced draws instead of eight
 * meshes: same shared box geometry, same two materials, same
 * transforms, skirting still receiveShadow and trim still not,
 * raycast still null on both. frustumCulled is off so an
 * instance is never culled where its old per-side mesh would
 * have drawn (the perimeter is always partly in frame; culling
 * it could only ever save clipped vertices). Zero visual
 * change by construction; the transforms are characterised in
 * tests/hall3d-perimeter-bridge-perf.test.ts.
 */
function PerimeterShell(props: {
  theme: VenueTheme;
  geometries: SceneGeometries;
}) {
  const { theme, geometries } = props;
  const invalidate = useThree((s) => s.invalidate);
  const skirtRef = useRef<THREE.InstancedMesh>(null);
  const trimRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const write = (
      mesh: THREE.InstancedMesh | null,
      boxes: typeof SKIRTING_BOXES | typeof TRIM_BOXES,
    ) => {
      if (!mesh) return;
      boxes.forEach((b, i) => {
        p.set(b.p[0], b.p[1], b.p[2]);
        s.set(b.s[0], b.s[1], b.s[2]);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      });
      mesh.count = boxes.length;
      mesh.instanceMatrix.needsUpdate = true;
    };
    write(skirtRef.current, SKIRTING_BOXES);
    write(trimRef.current, TRIM_BOXES);
    invalidate();
  }, [invalidate]);
  return (<>
    <instancedMesh
      ref={skirtRef}
      args={[undefined, undefined, SKIRTING_BOXES.length]}
      geometry={geometries.box}
      raycast={() => null}
      receiveShadow
      frustumCulled={false}
    >
      <meshStandardMaterial color={theme.surface} roughness={0.8} />
    </instancedMesh>
    <instancedMesh
      ref={trimRef}
      args={[undefined, undefined, TRIM_BOXES.length]}
      geometry={geometries.box}
      raycast={() => null}
      frustumCulled={false}
    >
      <meshStandardMaterial color={theme.gold} roughness={0.35} metalness={0.85} />
    </instancedMesh>
  </>);
}

export function FloorAndStage(props: {
  theme: VenueTheme;
  geometries: SceneGeometries;
  onFocusTable: (label: string | null) => void;
  /** Resolved twin features (Wave 4 A1): null = the hall has no
   * such element — nothing is invented to fill the space. */
  stage: FeatureBox | null;
  dance: FeatureBox | null;
  entrance: FeatureBox | null;
  extras: FeatureBox[];
}) {
  const { theme, geometries, onFocusTable, stage, dance, entrance,
    extras } = props;
  const screen = extras.find((f) => f.label === "SCREEN") ?? null;
  return (<>
      {/* Floor slab — tap it to zoom back out to the whole hall. */}
      <mesh
        receiveShadow
        geometry={geometries.floor}
        position={[0, -0.16, 0]}
        scale={[WORLD_W + 0.6, 0.32, WORLD_D + 0.6]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onFocusTable(null);
        }}
      >
        <meshStandardMaterial color={theme.bg} roughness={0.55} metalness={0.05} />
      </mesh>
      {/* Grounding plate — a soft ink shadow the slab sits in, so
          the hall reads as a room on the page, not a grey raft
          floating in the void (before-shot finding). */}
      <mesh
        geometry={geometries.floor}
        position={[0, -0.36, 0]}
        scale={[WORLD_W + 1.1, 0.08, WORLD_D + 1.1]}
        raycast={() => null}
      >
        <meshStandardMaterial color={theme.ink} roughness={1} transparent opacity={0.16} />
      </mesh>

      <PerimeterShell theme={theme} geometries={geometries} />

      {/* Stage — far end, with a gold top plate. Only when the
          hall lists one (A1: never invented). */}
      {stage && (<>
      <mesh
        geometry={geometries.box}
        position={[stage.box.x, 0.3, stage.box.z]}
        scale={[stage.w, 0.6, stage.d]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.ink} roughness={0.65} />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[stage.box.x, 0.62, stage.box.z]}
        scale={[stage.w, 0.05, stage.d]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.goldDeep} roughness={0.35} metalness={0.8} />
      </mesh>

      </>)}
      {/* Screen — only when the venue lists one (A1). The old
          scene dressed every stage with a screen, podium and
          curtains whether the hall had them or not. */}
      {screen && (<>
      <mesh
        geometry={geometries.box}
        position={[screen.box.x, 1.45, screen.box.z]}
        scale={[screen.w, 1.7, 0.05]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.32} metalness={0.85} />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[screen.box.x, 1.42, screen.box.z + 0.04]}
        scale={[Math.max(0.1, screen.w - 0.12), 1.6, 0.05]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.ink} roughness={0.6} />
      </mesh>
      </>)}
      {/* Extra zones (auction, trees, path, covered area…) — flat
          gold-edged zones at their listed geometry, same as 2D. */}
      {extras.filter((f) => f.label !== "SCREEN").map((f, i) => (
        <mesh
          key={`extra-${f.label}-${i}`}
          geometry={geometries.box}
          position={[f.box.x, 0.025, f.box.z]}
          scale={[f.w, 0.05, f.d]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.muted} roughness={0.95} />
        </mesh>
      ))}

      {/* Dance floor — only when the venue lists one (A1). */}
      {dance && (<>
        <mesh
          geometry={geometries.box}
          position={[dance.box.x, 0.02, dance.box.z]}
          scale={[dance.w + 0.14, 0.04, dance.d + 0.14]}
          raycast={() => null}
        >
          <meshStandardMaterial color={theme.goldDeep} roughness={0.4} metalness={0.75} />
        </mesh>
        <mesh
          geometry={geometries.box}
          position={[dance.box.x, 0.045, dance.box.z]}
          scale={[dance.w, 0.05, dance.d]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.surface} roughness={0.22} metalness={0.12} />
        </mesh>
      </>)}

      {entrance && (<>
      {/* Entrance marker — the gold strip at the near end. */}
      <mesh
        geometry={geometries.box}
        position={[entrance.box.x, 0.03, entrance.box.z]}
        scale={[entrance.w, 0.06, 0.6]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.35} metalness={0.85} />
      </mesh>

      {/* Double doors at the listed entrance with a gold lintel.
          No carpet runner: a PATH zone draws only when listed. */}
      {[-1, 1].map((side) => (
        <mesh
          key={`door-${side}`}
          geometry={geometries.box}
          position={[entrance.box.x + side * (entrance.w / 4), 0.62, entrance.box.z + 0.35]}
          scale={[entrance.w / 2 - 0.12, 1.24, 0.15]}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <meshStandardMaterial color={theme.muted} roughness={0.8} />
        </mesh>
      ))}
      <mesh
        geometry={geometries.box}
        position={[entrance.box.x, 1.3, entrance.box.z + 0.35]}
        scale={[entrance.w, 0.15, 0.2]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial color={theme.gold} roughness={0.32} metalness={0.85} />
      </mesh>
      </>)}

  </>);
}

export function TablesAndSeats(props: {
  theme: VenueTheme;
  geometries: SceneGeometries;
  cylinderTables: TableWithSeats[];
  otherTables: TableWithSeats[];
  vipTables: TableWithSeats[];
  flatSeats: FlatSeat[];
  centrepieces: Array<{ x: number; y: number; z: number }>;
  focusedTableLabel: string | null;
  onFocusTable: (label: string | null) => void;
  tapSeat: (e: { instanceId?: number; stopPropagation: () => void }) => void;
  roundRef: RefObject<THREE.InstancedMesh | null>;
  otherRef: RefObject<THREE.InstancedMesh | null>;
  crownRef: RefObject<THREE.InstancedMesh | null>;
  seatsRef: RefObject<THREE.InstancedMesh | null>;
  backsRef: RefObject<THREE.InstancedMesh | null>;
  centrepieceRef: RefObject<THREE.InstancedMesh | null>;
}) {
  const { theme, geometries, cylinderTables, otherTables, vipTables,
    flatSeats, centrepieces, focusedTableLabel, onFocusTable, tapSeat,
    roundRef, otherRef, crownRef, seatsRef, backsRef, centrepieceRef } = props;
  // Empty kinds do not mount: a count-0 InstancedMesh still pays
  // setProgram + uniform upload + attribute setup every rendered
  // frame in three (only the GL draw early-returns), and compiles
  // its material program for nothing. Count 0 drew no pixels and
  // had no instance to tap, so guarding on length > 0 changes
  // neither. The layout effects depend on these same arrays, so
  // 0 -> n mounts then writes matrices in the same commit, and
  // n -> 0 unmounts (R3F removeChild invalidates the demand
  // loop and disposes the instance buffers + material).
  return (<>
      {/* Round tables — one instanced mesh. Tap a table to zoom to it. */}
      {cylinderTables.length > 0 && (
        <instancedMesh
          castShadow
          receiveShadow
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
          <meshStandardMaterial color="#ffffff" roughness={0.95} />
        </instancedMesh>
      )}

      {/* Long/square tables and row bands — one instanced unit
          box, per-instance scale (boxTableInstance). No shadow
          casting, exactly as the old per-table meshes: the baked
          shadow signature never signed them. Tap zooms to it. */}
      {otherTables.length > 0 && (
        <instancedMesh
          key={`other-${otherTables.length}`}
          ref={otherRef}
          args={[undefined, undefined, Math.max(1, otherTables.length)]}
          geometry={geometries.box}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.instanceId == null) return;
            const t = otherTables[e.instanceId];
            if (t) onFocusTable(focusedTableLabel === t.label ? null : t.label);
          }}
        >
          <meshStandardMaterial color={theme.surface} roughness={0.85} />
        </instancedMesh>
      )}

      {/* VIP crowns — one instanced gold cone per VIP table. */}
      {vipTables.length > 0 && (
        <instancedMesh
          key={`crowns-${vipTables.length}`}
          ref={crownRef}
          args={[undefined, undefined, Math.max(1, vipTables.length)]}
          geometry={geometries.crown}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.instanceId == null) return;
            const t = vipTables[e.instanceId];
            if (t) onFocusTable(focusedTableLabel === t.label ? null : t.label);
          }}
        >
          <meshStandardMaterial color={theme.gold} roughness={0.3} metalness={0.9} emissive={theme.gold} emissiveIntensity={0.12} />
        </instancedMesh>
      )}

      {flatSeats.length > 0 && (<>
          {/* Seats — one instanced mesh for the whole hall. */}
          <instancedMesh
            castShadow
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
            castShadow
            key={`backs-${flatSeats.length}`}
            ref={backsRef}
            args={[undefined, undefined, Math.max(1, flatSeats.length)]}
            geometry={geometries.chairBack}
            raycast={() => null}
          >
            <meshStandardMaterial color={theme.muted} roughness={0.9} />
          </instancedMesh>
      </>)}

      {/* v2.28: centrepieces — a gold cylinder on every dressed
          table. Decoration only (no raycast). */}
      {centrepieces.length > 0 && (
        <instancedMesh
          key={`centrepieces-${centrepieces.length}`}
          ref={centrepieceRef}
          args={[undefined, undefined, Math.max(1, centrepieces.length)]}
          geometry={geometries.centrepiece}
          raycast={() => null}
        >
          <meshStandardMaterial color={theme.gold} roughness={0.3} metalness={0.9} emissive={theme.gold} emissiveIntensity={0.12} />
        </instancedMesh>
      )}

  </>);
}

/** Hero seats — the guest's own (or just-picked) seats lit:
 * floor ring + still beam, shape and light never colour alone,
 * never raycast (taps pass through). Was up to 12 seats x 2
 * meshes, each with its own geometry + material (24 draw
 * calls); now two instanced meshes sharing one geometry +
 * material each, same transforms (heroSeatInstance). */
export function HeroSeats(props: {
  theme: VenueTheme;
  heroSeats: FlatSeat[];
  invalidate: () => void;
}) {
  const { theme, heroSeats, invalidate } = props;
  const geometries = useMemo(
    () => ({
      ring: new THREE.RingGeometry(0.3, 0.42, 32),
      beam: new THREE.ConeGeometry(0.42, 3.2, 24, 1, true),
    }),
    [],
  );
  useEffect(
    () => () => {
      geometries.ring.dispose();
      geometries.beam.dispose();
    },
    [geometries],
  );
  const heroRingRef = useRef<THREE.InstancedMesh>(null);
  const heroBeamRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    for (const [mesh, part] of [
      [heroRingRef.current, "ring"],
      [heroBeamRef.current, "beam"],
    ] as const) {
      if (!mesh) continue;
      heroSeats.forEach((fs, i) => {
        const t = heroSeatInstance(fs, part);
        p.set(t.x, t.y, t.z);
        e.set(t.rotX, 0, 0);
        q.setFromEuler(e);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      });
      mesh.count = heroSeats.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    invalidate();
  }, [heroSeats, invalidate]);
  return (<>
    {heroSeats.length > 0 && (<>
      {/* data-hero-seat: named for the journey test + harness. */}
      <instancedMesh
        name="data-hero-seat"
        key={`hero-rings-${heroSeats.length}`}
        ref={heroRingRef}
        args={[undefined, undefined, Math.max(1, heroSeats.length)]}
        geometry={geometries.ring}
        raycast={() => null}
      >
        <meshBasicMaterial color={theme.gold} transparent opacity={0.9} />
      </instancedMesh>
      <instancedMesh
        key={`hero-beams-${heroSeats.length}`}
        ref={heroBeamRef}
        args={[undefined, undefined, Math.max(1, heroSeats.length)]}
        geometry={geometries.beam}
        raycast={() => null}
      >
        <meshBasicMaterial
          color={theme.gold}
          transparent
          opacity={0.14}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </>)}
  </>);
}
