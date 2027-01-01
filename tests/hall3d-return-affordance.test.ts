/**
 * Returning from 3D must not lose the "See my table in 3D"
 * affordance (guest walk: 0 found after Back to confirm).
 *
 * Root cause: tapping Back unmounts the 3D view; R3F teardown
 * force-loses the WebGL context, firing `webglcontextlost` after
 * the guest is back on the confirm form. That event travelled
 * Hall3D -> Hall3DView.onLoadFailed -> ConfirmStep/SeatMap, which
 * flipped their failed flag and replaced the "See my table in 3D"
 * button with the load-failed line — a normal return misread as
 * a load failure.
 *
 * Fix: Hall3DView's exit guard marks the intentional exit (Back
 * tap, before the parent unmounts the view; unmount itself too)
 * and only reports failures that arrive while the guest is still
 * in 3D. Hall3D also removes its context-lost listener on
 * unmount so the teardown event has no listener left to fire.
 *
 * WHAT THIS FILE PROVES (node, no DOM):
 * - the guard's state machine, including the exact parent
 *   sequence: open 3D, Back, late context-lost — the failed flag
 *   never flips, so the confirm affordance remains;
 * - a genuine failure while still in 3D still reports (the
 *   load-failed + Retry path is unchanged);
 * - a StrictMode mount replay re-arms the guard;
 * - the wiring: Back goes through the guard before onBackToMap,
 *   every failure path (import timeout/rejection, error boundary,
 *   context lost) goes through the guarded onLoadFailed, and
 *   Hall3D removes its listener on unmount.
 *
 * WHAT IT CANNOT PROVE: the real canvas teardown event in a
 * browser — that is the guest walk in scripts/verify-screens.ts,
 * which already asserts exactly one "See my table in 3D" after
 * returning from 3D.
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";

// Same pattern as tests/df77-confirm-3d.test.ts: Hall3DView reads
// the language context, whose provider calls useRouter.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));
Object.assign(globalThis, { React });

import { createHall3DExitGuard } from "@/components/hall3d/Hall3DView";

const read = (f: string) =>
  fs.readFileSync(path.join(process.cwd(), "src/components/hall3d", f), "utf8");

describe("exit guard — intentional return is not a failure", () => {
  it("guest sequence: open, Back, late context-lost — affordance remains", () => {
    // The parent's (ConfirmStep / SeatMap) failed flag: the button
    // shows while it is false, the load-failed line while true.
    let threeDFailed = false;
    const onLoadFailed = () => {
      threeDFailed = true;
    };
    const guard = createHall3DExitGuard();
    const reportFailure = () => {
      if (guard.shouldReportFailure()) onLoadFailed();
    };

    guard.markMounted();
    // Guest taps Back: leaving is marked before the parent
    // unmounts the view and the canvas teardown begins.
    guard.markLeaving();
    // R3F teardown force-loses the context; the event lands now,
    // after the guest is back on the confirm form.
    reportFailure();
    expect(threeDFailed).toBe(false);
  });

  it("a genuine failure while still in 3D still reports", () => {
    const guard = createHall3DExitGuard();
    guard.markMounted();
    expect(guard.shouldReportFailure()).toBe(true);
  });

  it("unmount without Back (parent-driven exit) also suppresses", () => {
    const guard = createHall3DExitGuard();
    guard.markMounted();
    guard.markLeaving();
    expect(guard.shouldReportFailure()).toBe(false);
  });

  it("StrictMode effect replay re-arms the guard", () => {
    const guard = createHall3DExitGuard();
    guard.markMounted();
    guard.markLeaving(); // simulated unmount cleanup
    guard.markMounted(); // remount setup
    expect(guard.shouldReportFailure()).toBe(true);
  });
});

describe("exit guard — wiring", () => {
  it("Back marks leaving before returning to the parent screen", () => {
    const src = read("Hall3DView.tsx");
    const back = src.slice(src.indexOf("const handleBack"));
    expect(back.indexOf("exitGuard.markLeaving()")).toBeGreaterThan(-1);
    expect(back.indexOf("exitGuard.markLeaving()")).toBeLessThan(
      back.indexOf("onBackToMap()"),
    );
    expect(src).toContain('onMode={(m) => { if (m === "2d") handleBack(); }}'); // Product41 mode switch is the back path
  });

  it("every failure path goes through the guarded onLoadFailed", () => {
    const src = read("Hall3DView.tsx");
    // The guard itself: parent is told only while still in 3D.
    expect(src).toContain(
      "if (exitGuard.shouldReportFailure()) parentOnLoadFailed();",
    );
    // Context lost, error boundary, and the import
    // timeout/rejection (via onLoadFailedRef, assigned the guarded
    // handler each render) all funnel through it — no path calls
    // the parent directly.
    expect(src).toContain("onContextLost={onLoadFailed}");
    expect(src).toContain("<Hall3DErrorBoundary onError={onLoadFailed}>");
    expect(src).toContain("onLoadFailedRef.current = onLoadFailed;");
    expect(src.match(/parentOnLoadFailed\(\)/g)).toHaveLength(1);
  });

  it("unmount marks leaving; mount re-arms (StrictMode-safe)", () => {
    const src = read("Hall3DView.tsx");
    expect(src).toContain("exitGuard.markMounted();");
    expect(src).toContain("return () => exitGuard.markLeaving();");
  });

  it("Hall3D removes its context-lost listener on unmount", () => {
    const src = read("Hall3D.tsx");
    expect(src).toContain(
      'gl.domElement.addEventListener("webglcontextlost", onContextLost',
    );
    expect(src).toContain(
      'gl.domElement.removeEventListener("webglcontextlost", onContextLost)',
    );
    expect(src).toContain("removeContextLostListenerRef.current?.();");
  });
});
