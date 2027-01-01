/**
 * Wave 6 (camera) — DoorView camera regression test.
 *
 * THE BUG (fixed in src/components/DoorView.tsx, v2.22): startCamera()
 * called getUserMedia and attached the stream only `if
 * (videoRef.current)` — but the <video> renders only inside the
 * cameraOn branch, so at attach time videoRef.current was still
 * null. The stream was obtained and never attached: black video,
 * scanLoop starved of frames. Manual code entry still worked. This
 * is the IDENTICAL bug v2.18 fixed in CheckInPage — the fix never
 * landed here, so the real door flow (/door) was still broken while
 * /checkin was fixed.
 *
 * WHAT THIS FILE PROVES (jsdom, mocked getUserMedia):
 * - after "Scan with camera" (D-C2 unified the /door label with
 *   /checkin — the button used to read "Scan QR"), the rendered
 *   <video> gets the granted stream
 *   as srcObject and play() is called. This FAILS on the old code
 *   (srcObject stays unset, play never called) and PASSES after the
 *   fix, where the stream is attached by an effect that runs after
 *   the video mounts;
 * - Stop camera stops every track exactly once and cancels the
 *   scanLoop's pending setTimeout (no new timers fire after Stop);
 * - unmounting while the camera is on stops every track;
 * - a second tap while getUserMedia is still pending issues only
 *   one getUserMedia call (no leaked second stream);
 * - permission-denied vs no-camera errors stay distinct
 *   ("Camera blocked" vs "No camera found").
 *
 * WHAT IT CANNOT PROVE (jsdom has no camera):
 * - a real video element never has frames in jsdom (readyState stays
 *   0), so the jsQR decode path and a real QR scan are NOT tested
 *   here — the scanLoop body is exercised only up to its readyState
 *   check. Real-phone camera verification is Shady's job; manual
 *   entry stays the guaranteed path until he reports it.
 *
 * ENVIRONMENT: mirrors tests/checkin-camera.test.ts — the repo has
 * no DOM test setup (node env, no testing-library), so this file
 * installs jsdom itself, in-file: a top-level dynamic import,
 * globals copied onto globalThis, and the component imported only
 * after the globals exist. jsdom@26.1.0 is a declared devDependency
 * (v2.18), so the import resolves on a fresh `npm ci` and these
 * tests run in CI; the skipIf stays as a guard only.
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
  type MockInstance,
} from "vitest";
import React, { act, type ComponentType } from "react";
import type { Root } from "react-dom/client";

// S-16: this file renders DoorView bare (no <LanguageProvider>);
// useLang falls back to the REGISTERED English dict, and this
// side-effect import is what registers it (the server module
// registers both languages at import). Test-only: production renders
// always go through the provider in layout.tsx.
import "@/lib/i18n";

// Vitest/esbuild compiles JSX with the classic runtime
// (React.createElement) while Next uses the automatic one — the
// components intentionally import no React. Expose it globally for
// this render test only; production is unaffected.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};

// Computed specifier (not a literal) so tsc does not demand bundled
// jsdom types — jsdom ships none and @types/jsdom is not installed.
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
const HAS_JSDOM = jsdomMod !== null;

/**
 * Trimmed mirror of vitest's own populateGlobal: copy every jsdom
 * window key Node does not already define (document, HTMLElement,
 * localStorage, ...). Node's own globals (fetch, crypto, timers,
 * URL, ...) are KEPT — jsdom has no fetch and its timers must not
 * replace the worker's. navigator is replaced explicitly below:
 * Node 24 has one, but the camera mock lives on jsdom's.
 */
function installJsdomGlobals(win: JsdomWindow) {
  const g = globalThis as unknown as Record<string, unknown>;
  const keys = new Set<string>();
  let obj: unknown = win;
  while (obj && obj !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(obj)) keys.add(key);
    obj = Object.getPrototypeOf(obj);
  }
  const overrides = new Map<string, unknown>();
  for (const key of keys) {
    if (key === "window" || key === "self" || key === "top" || key === "parent") {
      continue;
    }
    if (key in g) continue;
    Object.defineProperty(g, key, {
      configurable: true,
      enumerable: true,
      get() {
        if (overrides.has(key)) return overrides.get(key);
        const value: unknown = (win as unknown as Record<string, unknown>)[key];
        return typeof value === "function" && /^[a-z]/.test(key)
          ? (value as (...args: unknown[]) => unknown).bind(win)
          : value;
      },
      set(value: unknown) {
        overrides.set(key, value);
      },
    });
  }
  g.window = g;
  g.self = g;
  g.top = g;
  g.parent = g;
  // Node 24 already has a (getter-only) global navigator; point the
  // global at jsdom's so the camera mock installed on it is the one
  // the component reads. If Node's turns out non-configurable, the
  // beforeEach mock lands on Node's navigator instead — the component
  // reads the same global either way.
  try {
    Object.defineProperty(g, "navigator", {
      value: win.navigator,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  } catch {
    // Keep Node's navigator; the mock is defined on it in beforeEach.
  }
  // React reads document.defaultView; point it at the global like
  // vitest's own jsdom environment does.
  try {
    Object.defineProperty(g.document as Document, "defaultView", {
      get: () => g,
      configurable: true,
    });
  } catch {
    // jsdom's defaultView already works — non-fatal either way.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let DoorView: ComponentType<{ eventId: string }> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    {
      // The door page is /door?event=<id>; the event id arrives as
      // a prop in the render below, the URL is realism only.
      url: "http://localhost:3000/door?event=evt-door-1",
      pretendToBeVisual: true,
    },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  // Imported only AFTER the globals exist (and only when jsdom
  // exists at all): the component touches document/window on render.
  createRootFn = (await import("react-dom/client")).createRoot;
  DoorView = (await import("@/features/door")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("DoorView camera (v2.22)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let track: { stop: Mock };
  let stream: MediaStream;
  let getUserMedia: Mock<(constraints?: MediaStreamConstraints) => Promise<MediaStream>>;
  let playSpy: MockInstance<() => Promise<void>>;
  let fetchMock: Mock<(url: string | URL) => Promise<Response>>;

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    window.localStorage.clear();
    window.sessionStorage.setItem("seat-invitation:door-credential:evt-door-1", "test-door-credential");
    track = { stop: vi.fn() };
    stream = { getTracks: () => [track] } as unknown as MediaStream;
    getUserMedia = vi.fn(async () => stream);
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia },
      configurable: true,
    });
    playSpy = vi
      .spyOn(window.HTMLVideoElement.prototype, "play")
      .mockImplementation(async () => {});
    fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith("/api/events/evt-door-1")) {
        // No PIN on this event: loadMeta unlocks the door outright,
        // so the scan section renders without a PIN entry.
        return jsonResponse({
          event: { name: "Gala Night", date: "2027-03-12T19:00:00" },
          doorPinSet: false,
        });
      }
      if (u.startsWith("/api/checkin/still-outside")) {
        return jsonResponse({ arrived: 0, expected: 0, stillOutside: [] });
      }
      return jsonResponse({}, false, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // The whole camera flow (getUserMedia, fetch, play) resolves on
  // microtasks, so draining the microtask queue inside act() is
  // enough to settle every render — no real sleeps needed.
  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderPage(): Promise<HTMLDivElement> {
    const Page = DoorView;
    const createRoot = createRootFn;
    if (!Page || !createRoot) throw new Error("camera test ran without jsdom");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      // No JSX in a .ts file (esbuild parses .ts as TS only) — the
      // repo's other render pins use createElement the same way.
      root!.render(React.createElement(Page, { eventId: "evt-door-1" }));
    });
    await flushMicrotasks();
    return container;
  }

  function findButton(label: string): HTMLButtonElement | undefined {
    if (!container) return undefined;
    return [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(label),
    ) as HTMLButtonElement | undefined;
  }

  async function clickButton(label: string) {
    const button = findButton(label);
    expect(button).toBeDefined();
    await act(async () => {
      button!.click();
    });
    await flushMicrotasks();
  }

  function videoEl(el: HTMLDivElement): HTMLVideoElement | null {
    return el.querySelector("video");
  }

  it("attaches the granted stream to the video after it mounts", async () => {
    const el = await renderPage();
    expect(videoEl(el)).toBeNull();
    await clickButton("Scan with camera");
    const video = videoEl(el);
    expect(video).not.toBeNull();
    // THE regression: on the old code the stream was attached in
    // startCamera, before this <video> existed — srcObject stayed
    // unset and play() was never called.
    expect(video!.srcObject).toBe(stream);
    expect(playSpy).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    // Product41 portrait door camera: soft portrait ideals
    // (960x1280, 3:4) — still capped so jsQR never gets a
    // full-res frame, environment camera as before.
    expect(getUserMedia).toHaveBeenCalledWith({
      video: {
        facingMode: "environment",
        width: { ideal: 960 },
        height: { ideal: 1280 },
        aspectRatio: { ideal: 0.75 },
      },
      audio: false,
    });
  });

  it("Stop camera stops every track and cancels the scan loop", async () => {
    vi.useFakeTimers();
    const setTimeoutSpy = vi.spyOn(window, "setTimeout");
    const el = await renderPage();
    await clickButton("Scan with camera");
    expect(videoEl(el)!.srcObject).toBe(stream);
    const callsAtStop = setTimeoutSpy.mock.calls.length;
    await clickButton("Stop camera");
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(videoEl(el)).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    // A leaked scanLoop would schedule a new 250ms (or 1000ms
    // no-frame) timeout every iteration. The door progress poller
    // legitimately reschedules its own ~3s timeout in this window
    // (startPoller, baseMs 3000 ± jitter) — that is not the camera.
    // So: no scan-delay timeout may be scheduled after Stop.
    const afterStop = setTimeoutSpy.mock.calls.slice(callsAtStop);
    expect(afterStop.filter((c) => c[1] === 250 || c[1] === 1000)).toEqual([]);
    vi.useRealTimers();
  });

  it("unmounting while the camera is on stops every track", async () => {
    const el = await renderPage();
    await clickButton("Scan with camera");
    expect(videoEl(el)!.srcObject).toBe(stream);
    expect(track.stop).not.toHaveBeenCalled();
    await act(async () => {
      root!.unmount();
    });
    root = null;
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("permission denied stays 'Camera blocked', not 'No camera found'", async () => {
    getUserMedia.mockRejectedValueOnce(
      new DOMException("Permission denied", "NotAllowedError"),
    );
    const el = await renderPage();
    await clickButton("Scan with camera");
    expect(videoEl(el)).toBeNull();
    expect(el.textContent).toContain("Camera blocked");
    expect(el.textContent).not.toContain("No camera found");
  });

  it("no camera stays 'No camera found', not 'Camera blocked'", async () => {
    getUserMedia.mockRejectedValueOnce(
      new DOMException("No camera", "NotFoundError"),
    );
    const el = await renderPage();
    await clickButton("Scan with camera");
    expect(videoEl(el)).toBeNull();
    expect(el.textContent).toContain("No camera found");
    expect(el.textContent).not.toContain("Camera blocked");
  });

  it("a device without mediaDevices says 'No camera found'", async () => {
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: undefined,
      configurable: true,
    });
    const el = await renderPage();
    await clickButton("Scan with camera");
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(videoEl(el)).toBeNull();
    expect(el.textContent).toContain("No camera found");
  });

  it("a second tap while getUserMedia is pending issues one call only", async () => {
    const el = await renderPage();
    const start = findButton("Scan with camera");
    expect(start).toBeDefined();
    await act(async () => {
      start!.click();
      start!.click();
    });
    await flushMicrotasks();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(videoEl(el)).not.toBeNull();
    expect(videoEl(el)!.srcObject).toBe(stream);
  });
});
