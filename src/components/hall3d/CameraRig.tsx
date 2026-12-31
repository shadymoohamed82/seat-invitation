"use client";

/**
 * Hall3D camera rig + seat screen bridge (row 3 (i); moved
 * verbatim from Hall3D.tsx).
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  SEAT_HEIGHT, arrivalStartPose, doorViewPose, fitDistanceForCanvas,
  planToWorld, seatViewPose, wholeHallPose, type CameraPose,
} from "./geometry";
import type { HallFeature, TableWithSeats } from "@/lib/types";
import {
  seatBridgeMatricesChanged,
  seatBridgeSnapshotMatrices,
  updateSeatScreenPoints,
  type FlatSeat,
  type HallViewMode,
  type SeatScreenPoint,
} from "./scene-shared";

/**
 * Camera rig: fits the whole hall on mount/resize, and animates to a
 * table (and back) when the focus changes. The animation runs inside
 * useFrame and keeps invalidating until it converges — with
 * frameloop="demand" the loop stops the moment the camera settles,
 * so an idle scene costs nothing. Outside an animation the rig does
 * nothing: the guest's own pan/zoom is never fought.
 */
export function CameraRig({
  focus,
  tables,
  viewMode,
  entrance,
  stage,
  mySeatPos,
  skipEntrySignal = 0,
  viewResetSignal = 0,
  onEntryPushChange,
}: {
  focus: string | null;
  tables: TableWithSeats[];
  viewMode: HallViewMode;
  entrance: HallFeature | null;
  stage: HallFeature | null;
  mySeatPos: { x: number; z: number } | null;
  /** Incremented by the Skip control: jump the entry push to its pose. */
  skipEntrySignal?: number;
  /** Re-tapping the active view re-applies its pose (guest orbited away). */
  viewResetSignal?: number;
  /** True only while the entry push runs — the wrapper shows Skip. */
  onEntryPushChange?: (pushing: boolean) => void;
}) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as {
    target: THREE.Vector3;
    minDistance: number;
    maxDistance: number;
    update: () => void;
  } | null;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const desired = useRef({
    position: new THREE.Vector3(0, 1.7, 8.2),
    target: new THREE.Vector3(0, 0.9, -6),
  });
  const placed = useRef(false);
  const animating = useRef(false);
  const entryPushing = useRef(false);
  const entryViewKey = useRef("");
  const onEntryPushChangeRef = useRef(onEntryPushChange);
  onEntryPushChangeRef.current = onEntryPushChange;
  const setEntryPushing = (v: boolean) => {
    if (entryPushing.current === v) return;
    entryPushing.current = v;
    onEntryPushChangeRef.current?.(v);
  };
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

  // The distance at which the whole hall fits the current canvas
  // — derived from the lens in geometry.ts, not guessed.
  const fitDistance = useMemo(
    () => fitDistanceForCanvas(size.width, size.height),
    [size.width, size.height],
  );

  // The pose for the current viewpoint. Poses in geometry.ts name
  // a direction + target; the rig scales the eye along that
  // direction to the distance the canvas needs (perspective:
  // distance IS the zoom). Table focus keeps the isometric
  // overview direction (seat picking stays readable); door/seat
  // are eye-level poses. The seat pose is NOT scaled — the eye
  // really sits at the guest's chair, or it is not their view.
  const pose: CameraPose = (() => {
    const scaleTo = (p: CameraPose, distance: number): CameraPose => {
      const dir = new THREE.Vector3(
        p.position[0] - p.target[0],
        p.position[1] - p.target[1],
        p.position[2] - p.target[2],
      ).normalize();
      return {
        position: [
          p.target[0] + dir.x * distance,
          p.target[1] + dir.y * distance,
          p.target[2] + dir.z * distance,
        ],
        target: p.target,
      };
    };
    if (viewMode === "seat" && mySeatPos) {
      return seatViewPose(mySeatPos, stage);
    }
    // Portrait canvas is width-bound (fitDistance grows), so the
    // same factor leaves the hall small between empty bands —
    // screenshot-proven. Portrait pushes closer: entering and
    // table views crop the edges like a held phone photo; the
    // whole-hall view stays readable, only slightly tighter.
    const portraitScale = size.width < size.height ? 0.72 : 1;
    if (viewMode === "door") {
      // Authored eye at the threshold — never fit-scaled. The
      // old fit-derived distance (portrait width-bound, so
      // inflated) put the eye 5.7 units behind the entrance
      // wall at y≈4.4: entering read as an overview. Like the
      // seat pose, the door eye stands where the door is; the
      // lens crops, the guest orbits or taps Whole hall.
      return doorViewPose(entrance, stage);
    }
    if (viewMode === "table" && focus) {
      const table = tables.find((t) => t.label === focus);
      if (table) {
        const w = planToWorld(table.x, table.y);
        const whole = wholeHallPose();
        return scaleTo(
          {
            position: [w.x + whole.position[0], whole.position[1], w.z + whole.position[2]],
            target: [w.x, 0, w.z],
          },
          fitDistance * 0.36 * portraitScale,
        );
      }
    }
    return scaleTo(wholeHallPose(), fitDistance * 0.92 * (portraitScale < 1 ? 0.88 : 1));
  })();
  const poseKey = `${viewMode}|${focus ?? ""}|${pose.position.join(",")}|${pose.target.join(",")}`;

  useEffect(() => {
    // Canvas not measured yet: fitDistance would be 0 and placing
    // the camera now would strand it inside the hall (empty first
    // frame). Same for the R3F default camera / unmounted
    // controls: the first effect can run before PerspectiveCamera
    // + OrbitControls register, and placing THAT camera leaves
    // the real one at the origin.
    if (size.width === 0 || size.height === 0) return;
    if (!controls || !camera.isPerspectiveCamera) return;
    controls.minDistance = Math.max(2.2, fitDistance * 0.18);
    controls.maxDistance = fitDistance * 1.6;
    desired.current.position.set(...pose.position);
    desired.current.target.set(...pose.target);
    if (!placed.current) {
      placed.current = true;
      if (prefersReducedMotion) {
        // Reduced motion: first frame IS the pose, no push, no Skip.
        camera.position.copy(desired.current.position);
        controls.target.copy(desired.current.target);
        controls.update();
        invalidate();
        return;
      }
      // Arrival push: start pulled back along the view direction
      // (doors behind, hall opening ahead) and ease to the pose.
      // Essential info never waits for it — the wrapper's readout,
      // legend and toolbar are DOM, visible from the first frame,
      // and Skip jumps straight here.
      const start = arrivalStartPose(pose);
      camera.position.set(...start.position);
      controls.target.copy(desired.current.target);
      controls.update();
      animating.current = true;
      entryViewKey.current = `${viewMode}|${focus ?? ""}`;
      setEntryPushing(true);
      invalidate();
      return;
    }
    // A viewpoint change mid-push ends the entrance: the guest has
    // taken over, Skip leaves with it. A mere resize (pose geometry
    // changed, same viewpoint) keeps the push and its Skip.
    if (entryViewKey.current !== `${viewMode}|${focus ?? ""}`) setEntryPushing(false);
    animating.current = true;
    invalidate();
    // viewResetSignal in deps: re-tapping the active view button
    // changes nothing else, and without this the guest who orbited
    // away has no way back to the named viewpoint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poseKey, controls, camera, viewResetSignal]);

  useEffect(() => {
    if (skipEntrySignal === 0 || !entryPushing.current || !controls) return;
    camera.position.copy(desired.current.position);
    controls.target.copy(desired.current.target);
    controls.update();
    animating.current = false;
    setEntryPushing(false);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipEntrySignal]);

  useFrame((_, delta) => {
    if (!controls) return;
    if (!animating.current) {
      // The guest's own pan can never lose the hall: the orbit
      // target stays over the floor slab. Clamping only (no
      // invalidate) — OrbitControls drives its own frames.
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -5.5, 5.5);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0, 2.2);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -7, 7);
      return;
    }
    const d = desired.current;
    // Reduced motion: jump, don't ease — one frame to the target,
    // then the loop stops (see prefersReducedMotion above).
    if (prefersReducedMotion) {
      camera.position.copy(d.position);
      controls.target.copy(d.target);
      controls.update();
      animating.current = false;
      invalidate();
      return;
    }
    // Frame-rate independent easing (the old fixed 0.18/frame
    // flew twice as fast on a 120 Hz phone as on a 60 Hz one).
    // The entry push eases slower (~1.5s) so arrival reads and
    // Skip is a real choice; viewpoint flights stay snappy.
    const k = 1 - Math.exp(-(entryPushing.current ? 2.4 : 6) * Math.min(delta, 0.05));
    camera.position.lerp(d.position, k);
    controls.target.lerp(d.target, k);
    controls.update();
    const done =
      controls.target.distanceTo(d.target) < 0.02 &&
      camera.position.distanceTo(d.position) < 0.05;
    if (done) {
      camera.position.copy(d.position);
      controls.target.copy(d.target);
      controls.update();
      animating.current = false;
      setEntryPushing(false);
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
export function SeatScreenBridge({ seats }: { seats: FlatSeat[] }) {
  const camera = useThree((s) => s.camera);
  // Canvas CSS size from R3F state — already tracked on resize.
  // The old bridge read the canvas bounding rect (a layout read)
  // and allocated a fresh array + object per seat on EVERY
  // rendered frame; on a 600-seat hall during the arrival push
  // that is 601 objects/frame of GC pressure on the low-end
  // phones the render budget exists to protect. Same published
  // shape and coordinates, zero steady-state allocation.
  const size = useThree((s) => s.size);
  const v = useMemo(() => new THREE.Vector3(), []);
  const out = useRef<SeatScreenPoint[]>([]);
  // The projection closure is memoised once, not rebuilt inside
  // useFrame: the old inline `(x, z) => ...` allocated a fresh
  // closure on every rendered frame (arrival push, orbit) — the
  // last per-frame allocation in the bridge. The camera is read
  // through a ref (the rig's existing pattern) so a default-
  // camera swap cannot strand a stale camera in the closure.
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const project = useMemo(
    () => (x: number, z: number) =>
      // Chairs stand on the floor; project their tops (SEAT_HEIGHT —
      // the top is above the table, so it is the tappable point).
      v.set(x, SEAT_HEIGHT, z).project(cameraRef.current),
    [v],
  );
  // FlatSeat nests id/status under .seat; flatten once per seat
  // list (poll identity), never per frame.
  const flat = useMemo(
    () =>
      seats.map((s) => ({
        id: s.seat.id,
        x: s.x,
        z: s.z,
        status: s.seat.status,
      })),
    [seats],
  );
  // Frame gate (scene-shared): the published points are a pure
  // function of the two camera matrices, the seat list and the
  // canvas size. A rendered frame where none changed (poll /
  // selection invalidate on a settled camera) would republish
  // identical numbers, so it does zero seat work — the harness
  // reads the same exact points, and the guest's phone never
  // pays a whole-hall projection for a frame that moved nothing.
  // flat identity covers seat adds/status flips (the memo above
  // rebuilds on any seat-list change); size covers resize.
  const publishedMatrices = useRef(new Float64Array(32));
  const publishedFlat = useRef<typeof flat | null>(null);
  const publishedSize = useRef({ width: 0, height: 0 });
  useFrame(() => {
    if (document.hidden) return;
    const cam = cameraRef.current;
    const matricesChanged = seatBridgeMatricesChanged(
      publishedMatrices.current,
      cam.matrixWorldInverse.elements,
      cam.projectionMatrix.elements,
    );
    if (
      !matricesChanged &&
      publishedFlat.current === flat &&
      publishedSize.current.width === size.width &&
      publishedSize.current.height === size.height
    ) {
      return;
    }
    updateSeatScreenPoints(out.current, flat, size.width, size.height, project);
    seatBridgeSnapshotMatrices(
      publishedMatrices.current,
      cam.matrixWorldInverse.elements,
      cam.projectionMatrix.elements,
    );
    publishedFlat.current = flat;
    publishedSize.current.width = size.width;
    publishedSize.current.height = size.height;
    (window as unknown as { __hall3dSeats?: unknown }).__hall3dSeats =
      out.current;
  });
  return null;
}

