"use client";
/**
 * Door camera scan loop (Transform3 hardening).
 *
 * Decoder: the browser's native BarcodeDetector first (zero bytes,
 * hardware-accelerated where present); jsQR — already a bundled
 * dependency, lazy-loaded, no CDN — is the one fallback, decided by
 * evidence: iOS Safari still ships no BarcodeDetector, so the
 * fallback is load-bearing, not decoration.
 *
 * Races closed here, each was real:
 * - start/stop: stop while getUserMedia is pending used to
 *   resurrect the camera when the stream resolved. A generation
 *   token invalidates every in-flight start/stop/scan.
 * - submit after stop: a decode resolving after stop no longer
 *   submits (generation re-checked after every await).
 * - silent death: any throw inside a scan tick (getImageData,
 *   decoder) used to kill the loop with the camera still "on".
 *   The tick is guarded and always reschedules while scanning.
 * - hide-screen: visibilitychange to hidden stops tracks at once;
 *   the door phone in a pocket must not keep filming.
 */
import { useEffect, useRef } from "react";
import type { DoorCtx } from "./door-ctx";

interface NativeDetector {
  detect(source: CanvasImageSource): Promise<{ rawValue?: string }[]>;
}
type NativeDetectorCtor = new (opts: { formats: string[] }) => NativeDetector;

/**
 * D1 (Transform4): cap the scan canvas at ~960px on its longest
 * side. A cousin's Android happily delivers 1920×1080+ frames and
 * jsQR over 2M pixels every 250ms is what made door scanning crawl
 * in the zaffa rush; a QR fills enough of the frame that 960px
 * decodes just as reliably at a quarter of the pixels. Aspect is
 * kept, small frames are never upscaled.
 */
export const SCAN_CANVAS_MAX_SIDE = 960;
export function scanCanvasSize(
  videoWidth: number,
  videoHeight: number,
): { width: number; height: number } {
  const longest = Math.max(videoWidth, videoHeight);
  if (!longest || longest <= SCAN_CANVAS_MAX_SIDE) {
    return { width: videoWidth, height: videoHeight };
  }
  const scale = SCAN_CANVAS_MAX_SIDE / longest;
  return {
    width: Math.max(1, Math.round(videoWidth * scale)),
    height: Math.max(1, Math.round(videoHeight * scale)),
  };
}

function nativeDetector(): NativeDetector | null {
  const ctor = (globalThis as { BarcodeDetector?: NativeDetectorCtor })
    .BarcodeDetector;
  if (!ctor) return null;
  try {
    return new ctor({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

export function useDoorCamera(ctx: DoorCtx) {
  const { dict, cameraOn, setCameraOn, setCameraError, setCameraOpening,
    jsqrRef, videoRef, canvasRef, streamRef, scanningRef, scanTimerRef,
    startingCameraRef, lastScanRef, submitCode } = ctx;
  const generationRef = useRef(0);
  const detectorRef = useRef<NativeDetector | null | undefined>(undefined);

  function cancelScanLoop() {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  }

  function scheduleScan(delayMs: number, generation: number) {
    cancelScanLoop();
    scanTimerRef.current = window.setTimeout(() => void scanLoop(generation), delayMs);
  }

  function stopCamera() {
    generationRef.current += 1;
    scanningRef.current = false;
    cancelScanLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    setCameraOpening(false);
  }

  // Hide-screen stop: pocketed/locked door phone stops filming.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && (scanningRef.current || streamRef.current)) {
        stopCamera();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
    // stopCamera is stable enough: it only touches refs + setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startCamera() {
    if (startingCameraRef.current) return;
    const generation = ++generationRef.current;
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
        // Portrait ideals: door phone is upright; decoder reads full frame.
        video: {
          facingMode: "environment",
          width: { ideal: 960 },
          height: { ideal: 1280 },
          aspectRatio: { ideal: 0.75 },
        },
        audio: false,
      });
      if (generation !== generationRef.current) {
        // Stopped (or hidden) while opening: kill the late stream,
        // never resurrect the camera the operator closed.
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraOn(true);
    } catch (err) {
      if (generation !== generationRef.current) return;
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
      if (generation === generationRef.current) setCameraOpening(false);
    }
  }

  // Attach AFTER the <video> mounts; scan only once play() resolves.
  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    const generation = generationRef.current;
    video.srcObject = stream;
    let cancelled = false;
    const startScanning = () => {
      if (cancelled || generation !== generationRef.current) return;
      if (!scanningRef.current) {
        scanningRef.current = true;
        void scanLoop(generation);
      }
    };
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn]);

  async function decodeFrame(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    generation: number,
  ): Promise<string | null> {
    if (detectorRef.current === undefined) detectorRef.current = nativeDetector();
    if (detectorRef.current) {
      try {
        // Native path decodes the video element directly — no
        // canvas draw/copy per frame on the phones that have it.
        const found = await detectorRef.current.detect(video);
        return found[0]?.rawValue ?? null;
      } catch {
        detectorRef.current = null; // native failed once: jsQR from now on
      }
    }
    // jsQR fallback only: size + draw the capped frame here.
    const frame = scanCanvasSize(video.videoWidth, video.videoHeight);
    if (canvas.width !== frame.width) canvas.width = frame.width;
    if (canvas.height !== frame.height) canvas.height = frame.height;
    const ctx2d = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx2d) return null;
    ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
    if (!jsqrRef.current) {
      jsqrRef.current = (await import("jsqr")).default;
      if (generation !== generationRef.current) return null;
    }
    const decoded = jsqrRef.current(image.data, image.width, image.height, {
      inversionAttempts: "attemptBoth",
    });
    return decoded?.data ?? null;
  }

  async function scanLoop(generation: number) {
    if (!scanningRef.current || generation !== generationRef.current) return;
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        // Canvas work only for the jsQR fallback; the native
        // detector reads the video itself (decodeFrame decides,
        // and draws only when it must).
        const data = await decodeFrame(video, canvas, generation);
        // Stopped while decoding: the scan dies with the camera.
        if (data && scanningRef.current && generation === generationRef.current) {
          const now = Date.now();
          if (
            data !== lastScanRef.current.code ||
            now - lastScanRef.current.at > 3000
          ) {
            lastScanRef.current = { code: data, at: now };
            void submitCode(data, "qr");
          }
        }
      }
    } catch {
      // One bad frame/decoder hiccup must not kill the loop
      // silently — fall through and reschedule below.
    }
    if (scanningRef.current && generation === generationRef.current) {
      scheduleScan(250, generation);
    }
  }

  return { stopCamera, startCamera };
}
