"use client";
/** Door camera scan loop (jsQR lazy-loaded). Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import { useEffect } from "react";
import type { DoorCtx } from "./door-ctx";

export function useDoorCamera(ctx: DoorCtx) {
  const { dict, code, result, cameraOn, setCameraOn, setCameraError, setCameraOpening,
    pending, jsqrRef, videoRef, canvasRef, streamRef, scanningRef, scanTimerRef,
    startingCameraRef, lastScanRef, submitCode } = ctx;
function cancelScanLoop() {
  if (scanTimerRef.current !== null) {
    window.clearTimeout(scanTimerRef.current);
    scanTimerRef.current = null;
  }
}

function scheduleScan(delayMs: number) {
  cancelScanLoop();
  scanTimerRef.current = window.setTimeout(scanLoop, delayMs);
}

function stopCamera() {
  scanningRef.current = false;
  // v2.22 (camera): cancelling the pending setTimeout is what
  // actually stops the loop — the flag alone only stops the NEXT
  // iteration's body, the already-queued callback still fired.
  cancelScanLoop();
  if (streamRef.current) {
    streamRef.current.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }
  setCameraOn(false);
  setCameraOpening(false);
}

async function startCamera() {
  // A second tap while the first getUserMedia is still pending
  // resolves a second stream nobody attaches — ignore it.
  if (startingCameraRef.current) return;
  setCameraError(null);
  setCameraOpening(true);
  if (!navigator.mediaDevices?.getUserMedia) {
    setCameraOpening(false);
    setCameraError(`${dict.noCameraTitle} — ${dict.noCameraWhy}`);
    return;
  }
  startingCameraRef.current = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    streamRef.current = stream;
    // v2.22 (camera): the stream is ONLY stored here. The <video>
    // renders only once cameraOn is true, so attaching here would
    // find videoRef.current still null — the stream was obtained
    // and never attached, the video stayed black and scanLoop never
    // saw a frame. The effect below attaches after the video mounts.
    setCameraOn(true);
  } catch (err) {
    const name = err instanceof DOMException ? err.name : "";
    if (name === "NotFoundError" || name === "OverconstrainedError") {
      setCameraError(`${dict.noCameraTitle} — ${dict.noCameraWhy}`);
    } else if (name === "NotAllowedError" || name === "SecurityError") {
      setCameraError(`${dict.cameraDeniedTitle} — ${dict.cameraDeniedWhy}`);
    } else {
      setCameraError(`${dict.cameraErrorTitle} — ${dict.cameraErrorWhy}`);
    }
  } finally {
    startingCameraRef.current = false;
    setCameraOpening(false);
  }
}

// v2.22 (camera): attach AFTER the <video> mounts. This effect
// runs on the commit that renders the video, so videoRef.current
// is set here — unlike startCamera, which ran before that render.
// Scanning starts only once play() resolves, so scanLoop never
// runs against a paused/black video.
useEffect(() => {
  if (!cameraOn) return;
  const video = videoRef.current;
  const stream = streamRef.current;
  if (!video || !stream) return;
  video.srcObject = stream;
  let cancelled = false;
  const startScanning = () => {
    if (cancelled) return;
    if (!scanningRef.current) {
      scanningRef.current = true;
      scanLoop();
    }
  };
  // jsdom (and some browsers) return undefined from play() — only
  // chain when a real promise comes back.
  const played = video.play() as unknown as Promise<void> | undefined;
  if (played && typeof played.then === "function") {
    played.then(startScanning).catch(() => {
      if (!cancelled) {
        setCameraError(`${dict.cameraErrorTitle} — ${dict.cameraErrorWhy}`);
      }
    });
  } else {
    startScanning();
  }
  return () => {
    cancelled = true;
  };
  // scanLoop is re-created every render; the effect must run on
  // cameraOn only, like the mount effect above.
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [cameraOn]);

async function scanLoop() {
  if (!scanningRef.current) return;
  const video = videoRef.current;
  const canvas = canvasRef.current;
  if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (!jsqrRef.current) {
        try {
          jsqrRef.current = (await import("jsqr")).default;
        } catch {
          scheduleScan(1000);
          return;
        }
      }
      const decoded = jsqrRef.current(image.data, image.width, image.height, {
        inversionAttempts: "attemptBoth",
      });
      if (decoded?.data) {
        const now = Date.now();
        if (
          decoded.data !== lastScanRef.current.code ||
          now - lastScanRef.current.at > 3000
        ) {
          lastScanRef.current = { code: decoded.data, at: now };
          void submitCode(decoded.data, "qr");
        }
      }
    }
  }
  scheduleScan(250);
}

/** Guest detail for a scan result: the check-in answer carries
 * name + table + seat + entry time only — meal, VIP, access flag
 * and party size come from the PIN-gated guest lookup. */
  return { stopCamera, startCamera };
}
