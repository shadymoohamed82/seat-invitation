"use client";

/**
 * Hall3D camera rig + seat screen bridge (row 3 (i); moved
 * verbatim from Hall3D.tsx).
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  SEAT_HEIGHT, doorViewPose, fitZoomForCanvas, planToWorld,
  seatViewPose, wholeHallPose, type CameraPose,
} from "./geometry";
import type { HallFeature, TableWithSeats } from "@/lib/types";
import type { HallViewMode } from "./scene-shared";
import type { FlatSeat } from "./scene-shared";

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
}: {
  focus: string | null;
  tables: TableWithSeats[];
  viewMode: HallViewMode;
  entrance: HallFeature | null;
  stage: HallFeature | null;
  mySeatPos: { x: number; z: number } | null;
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
  const desired = useRef({
    position: new THREE.Vector3(0, 1.7, 8.2),
    target: new THREE.Vector3(0, 0.9, -6),
    zoom: 30,
  });
  const placed = useRef(false);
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

  // The pose for the current viewpoint. Table focus keeps the
  // isometric overview direction (seat picking stays readable);
  // door/seat are eye-level poses from geometry.ts.
  const pose: CameraPose & { zoom: number } = (() => {
    if (viewMode === "seat" && mySeatPos) {
      return { ...seatViewPose(mySeatPos, stage), zoom: fitZoom * 2.1 };
    }
    if (viewMode === "door") {
      return { ...doorViewPose(entrance, stage), zoom: fitZoom * 1.35 };
    }
    if (viewMode === "table" && focus) {
      const table = tables.find((t) => t.label === focus);
      if (table) {
        const w = planToWorld(table.x, table.y);
        const whole = wholeHallPose();
        return {
          position: [w.x + whole.position[0], whole.position[1], w.z + whole.position[2]],
          target: [w.x, 0, w.z],
          zoom: focusZoom,
        };
      }
    }
    return { ...wholeHallPose(), zoom: fitZoom };
  })();
  const poseKey = `${viewMode}|${focus ?? ""}|${pose.position.join(",")}|${pose.target.join(",")}|${pose.zoom.toFixed(2)}`;

  useEffect(() => {
    // Canvas not measured yet: fitZoom would be 0 and placing the
    // camera now would strand it at zoom 0 (empty first frame).
    // Same for the R3F default camera / unmounted controls: the
    // first effect can run before OrthographicCamera + OrbitControls
    // register, and placing THAT camera leaves the real one at
    // zoom 1 — an empty cream frame (caught in screenshots).
    if (size.width === 0 || size.height === 0) return;
    if (!controls || !(camera as THREE.OrthographicCamera).isOrthographicCamera) return;
    if (controls) {
      controls.minZoom = fitZoom * 0.7;
      controls.maxZoom = fitZoom * 4.5;
    }
    desired.current.position.set(...pose.position);
    desired.current.target.set(...pose.target);
    desired.current.zoom = pose.zoom;
    if (!placed.current) {
      // First frame IS the pose (door eye-level) — no flight from
      // a doll's-house frame the guest never asked for.
      placed.current = true;
      camera.position.copy(desired.current.position);
      camera.zoom = pose.zoom;
      camera.updateProjectionMatrix();
      if (controls) {
        controls.target.copy(desired.current.target);
        controls.update();
      }
      invalidate();
      return;
    }
    animating.current = true;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poseKey, controls, camera]);

  useFrame(() => {
    if (!animating.current || !controls) return;
    const d = desired.current;
    // Reduced motion: jump, don't ease — one frame to the target,
    // then the loop stops (see prefersReducedMotion above).
    if (prefersReducedMotion) {
      camera.position.copy(d.position);
      controls.target.copy(d.target);
      camera.zoom = d.zoom;
      camera.updateProjectionMatrix();
      controls.update();
      animating.current = false;
      invalidate();
      return;
    }
    camera.position.lerp(d.position, 0.18);
    controls.target.lerp(d.target, 0.18);
    camera.zoom += (d.zoom - camera.zoom) * 0.18;
    camera.updateProjectionMatrix();
    controls.update();
    const targetDone =
      controls.target.distanceTo(d.target) < 0.02 &&
      camera.position.distanceTo(d.position) < 0.05;
    const zoomDone = Math.abs(camera.zoom - d.zoom) < 0.05;
    if (targetDone && zoomDone) {
      camera.position.copy(d.position);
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
export function SeatScreenBridge({ seats }: { seats: FlatSeat[] }) {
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

