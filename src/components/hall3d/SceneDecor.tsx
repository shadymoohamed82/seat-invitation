"use client";

/** Hall3D decor builders — walls, arches, inlay, string lights,
 * furniture details, hero seats (Efficiency37 extract; decoration
 * only: no raycast, no shadow casting). */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { WORLD_D, WORLD_W, heroSeatInstance, planToWorld } from "./geometry";
import type { TableWithSeats, VenueTheme } from "@/lib/types";
import type { FlatSeat, SceneGeometries } from "./scene-shared";
import type { FeatureBox } from "./SceneBuilders";

const noRaycast = () => null;

/**
 * Efficiency37 authored room (gate §5/§6 REJECT fix): the hall is a
 * room, not a slab — panelled walls (dollhouse cut at the sides so
 * the whole-hall view still reads), a stage arch with drape, an
 * entrance arch, a dance-floor inlay ring, and warm string lights.
 * All decoration: no raycast, no shadow casting (the baked shadow
 * signature is untouched), plain meshes + one Points draw.
 */
export function WallPanels(props: { theme: VenueTheme; geometries: SceneGeometries }) {
  const { theme, geometries } = props;
  const panels = [-4, -2, 0, 2, 4];
  return (<>
    {/* Back wall behind the stage */}
    <mesh geometry={geometries.box} position={[0, 1.15, -WORLD_D / 2 - 0.32]} scale={[WORLD_W + 0.7, 2.3, 0.16]} raycast={noRaycast} receiveShadow>
      <meshStandardMaterial color={theme.surface} roughness={0.92} />
    </mesh>
    {panels.map((x) => (
      <mesh key={`panel-${x}`} geometry={geometries.box} position={[x, 1.15, -WORLD_D / 2 - 0.22]} scale={[0.07, 2.0, 0.05]} raycast={noRaycast}>
        <meshStandardMaterial color={theme.gold} roughness={0.4} metalness={0.7} />
      </mesh>
    ))}
    {/* Side walls — low dollhouse cut, panelled */}
    {[-1, 1].map((side) => (<>
      <mesh key={`wall-${side}`} geometry={geometries.box} position={[side * (WORLD_W / 2 + 0.32), 0.65, 0]} scale={[0.16, 1.3, WORLD_D + 0.7]} raycast={noRaycast} receiveShadow>
        <meshStandardMaterial color={theme.surface} roughness={0.92} />
      </mesh>
      <mesh key={`rail-${side}`} geometry={geometries.box} position={[side * (WORLD_W / 2 + 0.32), 1.33, 0]} scale={[0.2, 0.06, WORLD_D + 0.74]} raycast={noRaycast}>
        <meshStandardMaterial color={theme.gold} roughness={0.35} metalness={0.8} />
      </mesh>
    </>))}
  </>);
}

export function StageArch(props: { theme: VenueTheme; geometries: SceneGeometries; stage: FeatureBox }) {
  const { theme, geometries, stage } = props;
  const z = stage.box.z - stage.d / 2 + 0.12;
  const stripes = Array.from({ length: 9 }, (_, i) => -0.8 + i * 0.2);
  return (<>
    {/* drape backdrop — alternating burgundy folds */}
    {stripes.map((f, i) => (
      <mesh key={`drape-${i}`} geometry={geometries.box}
        position={[stage.box.x + f * (stage.w / 2), 1.35, z]} scale={[stage.w / 10, 2.1, 0.06]} raycast={noRaycast}>
        <meshStandardMaterial color={i % 2 ? theme.burgundy : theme.ink} roughness={0.95} />
      </mesh>
    ))}
    {/* arch pillars + lintel */}
    {[-1, 1].map((side) => (
      <mesh key={`pillar-${side}`} geometry={geometries.box}
        position={[stage.box.x + side * (stage.w / 2 - 0.09), 1.25, z + 0.14]} scale={[0.18, 2.5, 0.18]} raycast={noRaycast}>
        <meshStandardMaterial color={theme.gold} roughness={0.32} metalness={0.85} />
      </mesh>
    ))}
    <mesh geometry={geometries.box} position={[stage.box.x, 2.52, z + 0.14]} scale={[stage.w, 0.2, 0.18]} raycast={noRaycast}>
      <meshStandardMaterial color={theme.gold} roughness={0.32} metalness={0.85} emissive={theme.gold} emissiveIntensity={0.08} />
    </mesh>
    {/* steps up to the stage */}
    {[0, 1].map((i) => (
      <mesh key={`step-${i}`} geometry={geometries.box}
        position={[stage.box.x, 0.1 + i * 0.18, stage.box.z + stage.d / 2 + 0.22 - i * 0.16]}
        scale={[stage.w * 0.5, 0.2 + i * 0.16, 0.34]} raycast={noRaycast} receiveShadow>
        <meshStandardMaterial color={theme.surface} roughness={0.8} />
      </mesh>
    ))}
  </>);
}

export function EntranceArch(props: { theme: VenueTheme; geometries: SceneGeometries; entrance: FeatureBox }) {
  const { theme, geometries, entrance } = props;
  return (<>
    {[-1, 1].map((side) => (
      <mesh key={`epillar-${side}`} geometry={geometries.box}
        position={[entrance.box.x + side * (entrance.w / 2), 0.85, entrance.box.z + 0.35]} scale={[0.16, 1.7, 0.16]} raycast={noRaycast}>
        <meshStandardMaterial color={theme.gold} roughness={0.32} metalness={0.85} />
      </mesh>
    ))}
    <mesh geometry={geometries.box} position={[entrance.box.x, 1.74, entrance.box.z + 0.35]} scale={[entrance.w + 0.3, 0.16, 0.16]} raycast={noRaycast}>
      <meshStandardMaterial color={theme.gold} roughness={0.32} metalness={0.85} emissive={theme.gold} emissiveIntensity={0.1} />
    </mesh>
  </>);
}

export function DanceInlay(props: { theme: VenueTheme; dance: FeatureBox }) {
  const { theme, dance } = props;
  const ring = useMemo(() => new THREE.RingGeometry(0.62, 0.72, 48), []);
  useEffect(() => () => ring.dispose(), [ring]);
  const r = Math.min(dance.w, dance.d) / 2;
  return (
    <mesh geometry={ring} position={[dance.box.x, 0.085, dance.box.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[r / 0.72, r / 0.72, 1]} raycast={noRaycast}>
      <meshStandardMaterial color={theme.gold} roughness={0.3} metalness={0.85} emissive={theme.gold} emissiveIntensity={0.14} />
    </mesh>
  );
}

/** Warm string lights — two sagging rows over the hall, one Points
 * draw, static (demand loop still idles). data-string-lights. */
export function StringLights(props: { theme: VenueTheme }) {
  const geometry = useMemo(() => {
    const pts: number[] = [];
    for (const zRow of [-3.2, 0.4, 3.6]) {
      for (let i = 0; i <= 24; i++) {
        const x = -WORLD_W / 2 + (i / 24) * WORLD_W;
        const sag = Math.sin((i / 24) * Math.PI * 3) * 0.22;
        pts.push(x, 2.75 - Math.abs(sag), zRow);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <points name="data-string-lights" geometry={geometry} raycast={noRaycast}>
      <pointsMaterial color="#ffd9a0" size={0.11} sizeAttenuation transparent opacity={0.95} depthWrite={false} />
    </points>
  );
}

/**
 * ChairLegs + CentrepieceStems in ONE instanced mesh (instance
 * colours): four slim legs under every chair cushion and a gold
 * stem under every centrepiece bloom — chairs read as chairs, the
 * centrepiece as an arrangement, for one extra draw call total.
 */
export function FurnitureDetails(props: {
  theme: VenueTheme; geometries: SceneGeometries;
  flatSeats: FlatSeat[]; centrepieces: Array<{ x: number; y: number; z: number }>;
}) {
  const { theme, geometries, flatSeats, centrepieces } = props;
  const invalidate = useThree((s) => s.invalidate);
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = flatSeats.length * 4 + centrepieces.length;
  useLayoutEffect(() => {
    const mesh = ref.current; if (!mesh) return;
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion();
    const s = new THREE.Vector3(); const p = new THREE.Vector3(); const c = new THREE.Color();
    let i = 0;
    for (const fs of flatSeats) {
      for (const [dx, dz] of [[-0.11,-0.11],[0.11,-0.11],[-0.11,0.11],[0.11,0.11]] as const) {
        p.set(fs.x + dx, 0.17, fs.z + dz); s.set(0.035, 0.34, 0.035);
        m.compose(p, q, s); mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c.set(theme.ink)); i++;
      }
    }
    for (const cp of centrepieces) {
      p.set(cp.x, cp.y - 0.16, cp.z); s.set(0.045, 0.34, 0.045);
      m.compose(p, q, s); mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(theme.gold)); i++;
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [flatSeats, centrepieces, theme, invalidate]);
  if (count === 0) return null;
  return (
    <instancedMesh key={`furniture-${count}`} ref={ref}
      args={[undefined, undefined, Math.max(1, count)]}
      geometry={geometries.box} raycast={noRaycast} frustumCulled={false}>
      <meshStandardMaterial color="#ffffff" roughness={0.55} metalness={0.35} />
    </instancedMesh>
  );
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
