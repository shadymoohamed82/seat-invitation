"use client";

/**
 * Hall3D scene builders — floor/stage/entrance and tables/seats
 * (row 3 (i); JSX moved verbatim from Hall3D's Scene). Scene stays
 * the orchestrator (state, instancing effects, tap handling);
 * these builders only draw what Scene hands them.
 */
import type { RefObject } from "react";
import type * as THREE from "three";
import { WORLD_D, WORLD_W, planToWorld, tableWorldSize } from "./geometry";
import type { TableWithSeats, VenueTheme } from "@/lib/types";
import type { FlatSeat, SceneGeometries } from "./scene-shared";

type Box = { x: number; z: number };

export function FloorAndStage(props: {
  theme: VenueTheme;
  geometries: SceneGeometries;
  onFocusTable: (label: string | null) => void;
  stage: Box; stageW: number; stageD: number;
  dance: Box; danceW: number; danceD: number;
  entrance: Box; entranceW: number;
  showDanceFloor: boolean;
  isRowHall: boolean;
}) {
  const { theme, geometries, onFocusTable, stage, stageW, stageD,
    dance, danceW, danceD, entrance, entranceW, showDanceFloor,
    isRowHall } = props;
  return (<>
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

  </>);
}

export function TablesAndSeats(props: {
  theme: VenueTheme;
  geometries: SceneGeometries;
  cylinderTables: TableWithSeats[];
  otherTables: TableWithSeats[];
  tables: TableWithSeats[];
  flatSeats: FlatSeat[];
  centrepieces: Array<{ x: number; y: number; z: number }>;
  focusedTableLabel: string | null;
  onFocusTable: (label: string | null) => void;
  tapSeat: (e: { instanceId?: number; stopPropagation: () => void }) => void;
  roundRef: RefObject<THREE.InstancedMesh | null>;
  seatsRef: RefObject<THREE.InstancedMesh | null>;
  backsRef: RefObject<THREE.InstancedMesh | null>;
  centrepieceRef: RefObject<THREE.InstancedMesh | null>;
}) {
  const { theme, geometries, cylinderTables, otherTables, tables,
    flatSeats, centrepieces, focusedTableLabel, onFocusTable, tapSeat,
    roundRef, seatsRef, backsRef, centrepieceRef } = props;
  return (<>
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

  </>);
}
