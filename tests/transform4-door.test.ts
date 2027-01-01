/**
 * Transform4 door fixes D1–D4 (zaffa-rush hardening).
 *
 * D1 cousin's Android: full-res frames made jsQR crawl — scan canvas
 *    capped at ~960px longest side, getUserMedia asks width ideal
 *    1280, facingMode environment. jsQR fallback kept, no new lib.
 * D2 busy stale closure: two decodes in flight, FIRST resolves LAST —
 *    the card must show the SECOND (latest wins, sequence token).
 * D3 one operationId minted once: the online POST and the offline
 *    queue entry carry the SAME id (server dedup makes the replay
 *    safe); a hung POST aborts at ~8s and queues that same id.
 * D4 already-entered must be unmistakable at arm's length in a loud
 *    hall: amber/red border + warning-triangle shape + the word as
 *    hero (EN/AR dict), distinct vibrate pattern, party size
 *    promoted, aria-live polite. Fresh entry: check shape + welcome.
 *
 * Review holes (same round): (a) an invalid-format code is the
 *    latest action — it bumps the sequence so an in-flight result
 *    cannot overwrite its notice; (b) the in-flight guard is a SET
 *    of codes, so A→B→A while A is still in flight sends no second
 *    POST (no fresh operationId, no false already-entered buzz);
 *    (c) a superseded scan that queues still syncs immediately;
 *    manual check-in shares the same sequence; the aria-live
 *    region pre-exists empty so screen readers announce the card.
 *
 * jsdom harness mirrors tests/door-camera.test.ts. Real-phone proof
 * (camera decode speed, vibrate feel) is Shady's — jsdom has neither.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import React, { act, type ComponentType } from "react";
import type { Root } from "react-dom/client";
import "@/lib/i18n";
import { scanCanvasSize } from "@/components/door/use-door-camera";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

type JsdomWindow = Window & { close(): void; Event: typeof Event; KeyboardEvent: typeof KeyboardEvent };
type JsdomModule = { JSDOM: new (html?: string, o?: Record<string, unknown>) => { window: JsdomWindow } };
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(() => null)) as JsdomModule | null;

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
    if (key === "window" || key === "self" || key === "top" || key === "parent") continue;
    if (key in g) continue;
    Object.defineProperty(g, key, {
      configurable: true, enumerable: true,
      get() {
        if (overrides.has(key)) return overrides.get(key);
        const value: unknown = (win as unknown as Record<string, unknown>)[key];
        return typeof value === "function" && /^[a-z]/.test(key)
          ? (value as (...a: unknown[]) => unknown).bind(win) : value;
      },
      set(v: unknown) { overrides.set(key, v); },
    });
  }
  g.window = g; g.self = g; g.top = g; g.parent = g;
  try {
    Object.defineProperty(g, "navigator", { value: win.navigator, configurable: true, writable: true, enumerable: true });
  } catch { /* keep Node navigator */ }
  try {
    Object.defineProperty(g.document as Document, "defaultView", { get: () => g, configurable: true });
  } catch { /* non-fatal */ }
}

let jsdomWindow: JsdomWindow | null = null;
let DoorView: ComponentType<{ eventId: string }> | null = null;
let createRootFn: ((c: Element) => Root) | null = null;
if (jsdomMod) {
  const dom = new jsdomMod.JSDOM("<!DOCTYPE html><html><head></head><body></body></html>", {
    url: "http://localhost:3000/door?event=evt-door-1", pretendToBeVisual: true,
  });
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  DoorView = (await import("@/features/door")).default;
}
afterAll(() => jsdomWindow?.close());

describe("D1 scan canvas cap (pure)", () => {
  it("caps longest side at 960, keeps aspect, never upscales", () => {
    expect(scanCanvasSize(1920, 1080)).toEqual({ width: 960, height: 540 });
    expect(scanCanvasSize(720, 1280)).toEqual({ width: 540, height: 960 });
    expect(scanCanvasSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(scanCanvasSize(0, 0)).toEqual({ width: 0, height: 0 });
  });
});

describe.skipIf(!jsdomMod)("Transform4 door D1–D4", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let getUserMedia: Mock<(c?: MediaStreamConstraints) => Promise<MediaStream>>;
  let fetchMock: Mock<(url: string | URL, init?: RequestInit) => Promise<Response>>;
  let vibrate: Mock<(p: number | number[]) => boolean>;
  // Per-code deferred check-in POSTs, resolved by the test in any order.
  let pendingPosts: Map<string, { resolve: (r: Response) => void; reject: (e: unknown) => void; body: Record<string, unknown>; signal?: AbortSignal | null }>;
  let pendingManual: { resolve: (r: Response) => void; body: Record<string, unknown> } | null;
  let syncAccept: boolean;
  let checkinMode: "deferred" | "network-fail" | "hang";
  let resultFor: (code: string) => Record<string, unknown>;

  const json = (body: unknown, ok = true, status = 200): Response =>
    ({ ok, status, json: async () => body }) as unknown as Response;

  beforeEach(() => {
    document.body.innerHTML = "";
    window.localStorage.clear();
    window.sessionStorage.setItem("seat-invitation:door-credential:evt-door-1", "test-door-credential");
    pendingPosts = new Map();
    pendingManual = null;
    syncAccept = false; // offline by default: sync 404s, queue stays
    checkinMode = "deferred";
    resultFor = (code) => ({
      guestId: `g-${code}`, guestName: code === "AA-AAAA-AA" ? "First Guest" : "Second Guest",
      tableLabel: "7", seatLabel: "3", enteredAt: "2027-03-12T19:05:00.000Z", alreadyEntered: false,
    });
    const track = { stop: vi.fn() };
    const stream = { getTracks: () => [track] } as unknown as MediaStream;
    getUserMedia = vi.fn(async () => stream);
    Object.defineProperty(window.navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    vibrate = vi.fn(() => true);
    Object.defineProperty(window.navigator, "vibrate", { value: vibrate, configurable: true });
    vi.spyOn(window.HTMLVideoElement.prototype, "play").mockImplementation(async () => {});
    fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("/api/events/evt-door-1")) {
        return json({ event: { name: "Gala Night", date: "2027-03-12T19:00:00" }, doorPinSet: false });
      }
      if (u.startsWith("/api/checkin/still-outside")) return json({ arrived: 0, expected: 0, stillOutside: [] });
      if (u.startsWith("/api/checkin/guests")) {
        const params = new URLSearchParams(u.split("?")[1]);
        const gid = params.get("guestId") ?? "";
        const sara = { guestId: "g-sara", guestName: "Sara Manual", tableLabel: "9", seatLabel: "1", partySize: 2, status: "CONFIRMED", meal: null, accessRequest: null, vip: false, checkedInAt: null, groupName: null, isSample: false };
        if (params.get("q") || gid === "g-sara") return json({ guests: [sara] });
        return json({ guests: [{ guestName: gid.includes("BB-BBBB") ? "Second Guest" : gid.includes("AA-AAAA") ? "First Guest" : "Enriched Guest", tableLabel: "7", seatLabel: "3", partySize: 5, meal: null, accessRequest: null, vip: false, isSample: false }] });
      }
      if (u === "/api/checkin/manual" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Promise<Response>((resolve) => { pendingManual = { resolve, body }; });
      }
      if (u === "/api/checkin/sync" && init?.method === "POST" && syncAccept) {
        const body = JSON.parse(String(init.body)) as { events: { operationId: string }[] };
        return json({ accepted: body.events.map((e) => ({ operationId: e.operationId })), rejected: [] });
      }
      if (u === "/api/checkin" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        if (checkinMode === "network-fail") throw new TypeError("fetch failed");
        return new Promise<Response>((resolve, reject) => {
          pendingPosts.set(String(body.code), { resolve, reject, body, signal: init.signal });
          if (checkinMode === "hang") {
            init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
          }
        });
      }
      return json({}, false, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    if (root) { await act(async () => root!.unmount()); root = null; }
    container?.remove(); container = null;
    vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
    delete (globalThis as Record<string, unknown>).BarcodeDetector;
  });

  async function flush(times = 30) {
    await act(async () => { for (let i = 0; i < times; i++) await Promise.resolve(); });
  }
  async function renderPage() {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    await act(async () => root!.render(React.createElement(DoorView!, { eventId: "evt-door-1" })));
    await flush();
    return container;
  }
  async function typeAndEnter(code: string) {
    if (!container!.querySelector('input[placeholder="QW-XXXX-XX"]')) {
      const open = [...container!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Type the entry code");
      expect(open, "type-code button").toBeDefined();
      await act(async () => open!.click());
      await flush();
    }
    const input = container!.querySelector<HTMLInputElement>('input[placeholder="QW-XXXX-XX"]');
    expect(input).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, code);
      input!.dispatchEvent(new jsdomWindow!.Event("input", { bubbles: true }));
    });
    await act(async () => {
      input!.dispatchEvent(new jsdomWindow!.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await flush();
  }
  async function resolvePost(code: string) {
    const p = pendingPosts.get(code);
    expect(p, `POST for ${code}`).toBeDefined();
    await act(async () => p!.resolve(json(resultFor(code))));
    await flush();
  }
  const outbox = () => JSON.parse(window.localStorage.getItem("seat-invitation:checkin-outbox") ?? "[]") as Record<string, unknown>[];
  const postsFor = (code: string) => fetchMock.mock.calls
    .filter(([u, i]) => String(u) === "/api/checkin" && i?.method === "POST")
    .map(([, i]) => JSON.parse(String(i!.body)) as Record<string, unknown>)
    .filter((b) => b.code === code);
  async function clickButton(text: string) {
    const btn = [...container!.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
    expect(btn, `button "${text}"`).toBeDefined();
    await act(async () => btn!.click());
    await flush();
  }

  it("D1: getUserMedia asks portrait 960x1280 + environment; native detector reads video directly, jsQR canvas capped 960", async () => {
    // Efficiency37: native detector present — decode the video
    // element itself, no per-frame canvas draw/copy. The capped
    // canvas remains the jsQR fallback (scanCanvasSize below).
    const detect = vi.fn(async () => []);
    (globalThis as Record<string, unknown>).BarcodeDetector = class { detect = detect; };
    const drawImage = vi.fn();
    vi.spyOn(window.HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => ({ drawImage, getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }) })) as never,
    );
    const el = await renderPage();
    const btn = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Scan with camera"))!;
    await act(async () => btn.click());
    await flush();
    // Product41 stronger: portrait frame ideals (door held
    // upright) — exact constraints, soft ideals only.
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: "environment", width: { ideal: 960 },
        height: { ideal: 1280 }, aspectRatio: { ideal: 0.75 } }, audio: false,
    });
    const video = el.querySelector("video")!;
    Object.defineProperties(video, {
      videoWidth: { value: 1920, configurable: true },
      videoHeight: { value: 1080, configurable: true },
      readyState: { value: 4, configurable: true },
      HAVE_ENOUGH_DATA: { value: 4, configurable: true },
    });
    // Next scan tick is 250ms out; wait for it in real time.
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    await flush();
    expect(detect).toHaveBeenCalledWith(video);
    expect(drawImage).not.toHaveBeenCalled();
    expect(scanCanvasSize(1920, 1080)).toEqual({ width: 960, height: 540 });
  });

  it("D2: two decodes, first resolves last — card shows the second", async () => {
    const el = await renderPage();
    await typeAndEnter("AA-AAAA-AA");
    await typeAndEnter("BB-BBBB-BB"); // zaffa rush: next family member, no waiting
    expect([...pendingPosts.keys()]).toEqual(["AA-AAAA-AA", "BB-BBBB-BB"]);
    await resolvePost("BB-BBBB-BB");
    expect(el.textContent).toContain("Welcome, Second");
    await resolvePost("AA-AAAA-AA"); // stale first result lands last
    // Card still shows the second scan's outcome, not overwritten.
    expect(el.querySelector("[data-door-result]")?.getAttribute("data-door-result")).toBe("entered");
    expect(el.textContent).toContain("Welcome, Second");
    expect(el.textContent).not.toContain("Welcome, First");
    expect(vibrate).toHaveBeenCalledTimes(1); // only the latest buzzes
  });

  it("D3: network failure queues the SAME operationId the POST carried", async () => {
    checkinMode = "network-fail";
    const el = await renderPage();
    await typeAndEnter("AA-AAAA-AA");
    const post = fetchMock.mock.calls.find(([u, i]) => String(u) === "/api/checkin" && i?.method === "POST")!;
    const sentId = (JSON.parse(String(post[1]!.body)) as Record<string, unknown>).operationId;
    expect(sentId).toBeTruthy();
    expect(outbox()).toHaveLength(1);
    expect(outbox()[0].operationId).toBe(sentId);
    expect(el.textContent).toContain("Queued");
  });

  it("D3: hung POST aborts at ~8s and queues the same operationId", async () => {
    checkinMode = "hang";
    const el = await renderPage();
    vi.useFakeTimers();
    await typeAndEnter("AA-AAAA-AA");
    expect(pendingPosts.get("AA-AAAA-AA")?.signal).toBeTruthy();
    expect(outbox()).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(8100); });
    await flush();
    vi.useRealTimers();
    expect(outbox()).toHaveLength(1);
    expect(outbox()[0].operationId).toBe(pendingPosts.get("AA-AAAA-AA")!.body.operationId);
    expect(el.textContent).toContain("Queued");
  });

  it("D4: already-entered is border+triangle+word hero, party promoted, aria-live, distinct vibrate", async () => {
    resultFor = () => ({
      guestId: "g1", guestName: "First Guest", tableLabel: "7", seatLabel: "3",
      enteredAt: "2027-03-12T19:05:00.000Z", alreadyEntered: true,
    });
    const el = await renderPage();
    // The live region pre-exists EMPTY (a region inserted together
    // with its content is not reliably announced).
    const live = el.querySelector<HTMLElement>("[data-door-live]");
    expect(live).not.toBeNull();
    expect(live!.getAttribute("aria-live")).toBe("polite");
    expect(live!.textContent?.trim()).toBe("");
    await typeAndEnter("AA-AAAA-AA");
    await resolvePost("AA-AAAA-AA");
    const card = el.querySelector<HTMLElement>("[data-door-result='already-entered']");
    expect(card).not.toBeNull();
    expect(el.querySelector("[data-door-live]")?.textContent).toContain("Already entered");
    // Border+ground+ink are one verified pair: --chrome-warning
    // on --chrome-warning-bg (AA text pair in design-tokens,
    // same fg values as --amber-text in both themes). Pinning
    // the whole pair is stronger than the old border-only pin.
    expect(card!.style.borderColor).toMatch(/var\(--chrome-warning\)/);
    expect(card!.style.backgroundColor).toMatch(/var\(--chrome-warning-bg\)/);
    expect(card!.style.color).toMatch(/var\(--chrome-warning\)/);
    expect(card!.querySelector("[data-door-icon='already-entered']")).not.toBeNull();
    const hero = [...card!.querySelectorAll("p")].find((p) => p.textContent?.includes("Already entered"));
    expect(hero?.className).toMatch(/text-(3xl|4xl|5xl)/);
    // Party of 5 promoted out of the small print.
    const party = [...card!.querySelectorAll("p")].find((p) => /5/.test(p.textContent ?? "") && /people|party/i.test(p.textContent ?? ""));
    expect(party?.className).toMatch(/text-(xl|2xl|3xl)/);
    const pattern = vibrate.mock.calls.at(-1)?.[0] as number[];
    expect(Array.isArray(pattern) && pattern.length).toBeGreaterThan(1);
  });

  it("D4: fresh entry keeps welcome hero + check shape + single short vibrate", async () => {
    const el = await renderPage();
    await typeAndEnter("AA-AAAA-AA");
    await resolvePost("AA-AAAA-AA");
    const card = el.querySelector<HTMLElement>("[data-door-result='entered']");
    expect(card).not.toBeNull();
    expect(el.querySelector("[data-door-live]")?.getAttribute("aria-live")).toBe("polite");
    expect(el.querySelector("[data-door-live]")?.textContent).toContain("Welcome, First");
    expect(card!.querySelector("[data-door-icon='entered']")).not.toBeNull();
    expect(card!.textContent).toContain("Welcome, First");
    expect(card!.textContent).not.toContain("Already entered");
    const pattern = vibrate.mock.calls.at(-1)?.[0];
    expect(Array.isArray(pattern) ? pattern.length : 1).toBe(1);
  });

  it("review (a): invalid-format code supersedes an in-flight scan — notice survives its result", async () => {
    const el = await renderPage();
    await typeAndEnter("AA-AAAA-AA"); // in flight, unresolved
    await typeAndEnter("XYZ"); // invalid shape: the latest action
    expect(el.textContent).toContain("That code doesn't look right");
    // Busy must not stick: the superseded scan's finally will not
    // clear it, so the invalid action itself releases the button.
    const go = [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Go");
    expect(go).toBeDefined();
    expect(go!.disabled).toBe(false);
    await resolvePost("AA-AAAA-AA"); // stale result lands last
    expect(el.textContent).toContain("That code doesn't look right");
    expect(el.textContent).not.toContain("Welcome, First");
    expect(el.querySelector("[data-door-result]")).toBeNull();
    // Cohesion22: a not-admitted verdict buzzes its own long
    // pattern — exactly once, and never the entered/already buzz
    // of the superseded scan.
    expect(vibrate.mock.calls).toEqual([[[320]]]);
  });

  it("review (b): A→B→A while A in flight sends ONE A POST — no fresh operationId, no false buzz", async () => {
    const el = await renderPage();
    await typeAndEnter("AA-AAAA-AA");
    await typeAndEnter("BB-BBBB-BB"); // B supersedes A for the card
    await typeAndEnter("AA-AAAA-AA"); // A again, still in flight: duplicate
    expect(postsFor("AA-AAAA-AA")).toHaveLength(1);
    expect(postsFor("BB-BBBB-BB")).toHaveLength(1);
    await resolvePost("BB-BBBB-BB");
    await resolvePost("AA-AAAA-AA");
    expect(el.textContent).toContain("Welcome, Second");
    expect(el.textContent).not.toContain("Welcome, First");
    expect(el.textContent).not.toContain("Already entered");
    expect(vibrate).toHaveBeenCalledTimes(1);
    // Once A has settled, scanning A again is a real new submission.
    await typeAndEnter("AA-AAAA-AA");
    expect(postsFor("AA-AAAA-AA")).toHaveLength(2);
    expect(postsFor("AA-AAAA-AA")[1].operationId).not.toBe(postsFor("AA-AAAA-AA")[0].operationId);
  });

  it("review (c): a superseded scan that queues still syncs immediately, card stays with the latest", async () => {
    syncAccept = true; // Wi-Fi is back for the drain; A's POST still died
    const el = await renderPage();
    await typeAndEnter("AA-AAAA-AA");
    await typeAndEnter("BB-BBBB-BB");
    const aOperationId = pendingPosts.get("AA-AAAA-AA")!.body.operationId;
    // A's POST dies on the network after B superseded it.
    await act(async () => pendingPosts.get("AA-AAAA-AA")!.reject(new TypeError("fetch failed")));
    await flush();
    const syncCalls = fetchMock.mock.calls.filter(([u, i]) => String(u) === "/api/checkin/sync" && i?.method === "POST");
    expect(syncCalls).toHaveLength(1);
    const syncBody = JSON.parse(String(syncCalls[0][1]!.body)) as { events: Record<string, unknown>[] };
    expect(syncBody.events).toHaveLength(1);
    expect(syncBody.events[0].code).toBe("AA-AAAA-AA");
    expect(syncBody.events[0].operationId).toBe(aOperationId); // same id, dedup-safe
    // The queued card never steals B's place; B resolves onto the card.
    expect(el.querySelector("[data-door-result='queued']")).toBeNull();
    await resolvePost("BB-BBBB-BB");
    expect(el.textContent).toContain("Welcome, Second");
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("review: manual check-in shares the sequence — a later scan wins, manual resolving last cannot overwrite", async () => {
    const el = await renderPage();
    // Search Sara, open her detail, two-tap manual check-in (deferred).
    const search = el.querySelector<HTMLInputElement>('input[placeholder="Name or entry code"]');
    expect(search).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(search, "Sara");
      search!.dispatchEvent(new jsdomWindow!.Event("input", { bubbles: true }));
    });
    await clickButton("Search by name or entry code");
    const row = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Sara Manual"));
    expect(row).toBeDefined();
    await act(async () => row!.click());
    await flush();
    await clickButton("Check in");
    await clickButton("Check in Sara?");
    expect(pendingManual).not.toBeNull();
    // A scan arrives while the manual POST is in flight and wins the card.
    await typeAndEnter("BB-BBBB-BB");
    await resolvePost("BB-BBBB-BB");
    expect(el.textContent).toContain("Welcome, Second");
    // Manual resolves last: its entry landed, but card + buzz stay B's.
    await act(async () => pendingManual!.resolve(json({
      guestId: "g-sara", enteredAt: "2027-03-12T19:06:00.000Z", alreadyEntered: false,
    })));
    await flush();
    expect(el.querySelector("[data-door-result]")?.getAttribute("data-door-result")).toBe("entered");
    expect(el.textContent).toContain("Welcome, Second");
    expect(el.textContent).not.toContain("Welcome, Sara");
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});
