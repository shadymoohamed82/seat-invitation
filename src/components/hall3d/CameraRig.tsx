"use client";

/**
 * Hall3D camera rig + seat screen bridge (row 3 (i); moved
 * verbatim from Hall3D.tsx).
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { SEAT_HEIGHT, WORLD_D, WORLD_W, fitZoomForCanvas, planToWorld } from "./geometry";
import type { TableWithSeats } from "@/lib/types";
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

