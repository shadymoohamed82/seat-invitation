"use client";

/**
 * Event-day check-in — camera scan (jsQR) or typed entry code.
 *
 * Weak venue Wi-Fi is a first-class case: if the request fails, the scan
 * is queued in the device outbox (localStorage) with its own operation
 * id and syncs automatically when connectivity returns. A second scan of
 * the same guest shows the ORIGINAL entry time — never a double count.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, ErrorNotice, PendingSpinner, SansDigits } from "@/components/ui";
import SampleBadge from "@/components/SampleBadge";
import { formatEventDate, formatEventTime, formatGuestCount } from "@/lib/i18n-client";
import { noticeForCode } from "@/lib/error-ui";
import { isEntryCodeFormat } from "@/lib/entry-code";
import {
  drainOutbox,
  loadOutbox,
  queueCheckIn,
} from "@/lib/checkin-queue";
import { newOperationId } from "@/lib/operation-id";

interface CheckInOutcome {
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  enteredAt: string;
  alreadyEntered: boolean;
  queued?: boolean;
  /** Living Demo (migration 020): one of the demo's labelled
   * samples — the result card badges them. Optional so a stale
   * cached response still renders (it reads as not-a-sample). */
  isSample?: boolean;
}

export default function CheckInPage() {
  const { dict, lang } = useLang();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CheckInOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  // L-09: the camera is opening — between the tap and the live
  // viewfinder. The viewfinder skeleton (dark frame + corner marks
  // + "Opening camera…") shows in that gap, never a blank frame,
  // and clears the moment the video mounts or the camera fails.
  const [cameraOpening, setCameraOpening] = useState(false);
  // Event scope (v1.4): the dashboard links here as
  // /checkin?event=<id>, and scans are then scoped to that event.
  // Read from the URL directly (not useSearchParams) so this page
  // needs no Suspense boundary. A bare /checkin (a spare door device)
  // has no scope and works exactly as before.
  const [scopedEventId, setScopedEventId] = useState<string | null>(null);
  const [scopedEventName, setScopedEventName] = useState<string | null>(null);
  // D-C3: the event's hall (null = no hall). The still-outside
  // list needs it — see loadEventMeta. undefined = meta not
  // loaded yet (fail safe: the list keeps its copy).
  const [eventVenueId, setEventVenueId] = useState<string | null | undefined>(
    undefined,
  );
  const hasSeating = eventVenueId !== null;
  // Full-team round, Phase 2, door mode — design §3: /checkin is the
  // scan surface, /door is the name surface, and the two must stay
  // consistent. In name-list mode this page keeps working (a guest
  // who shows a code gets the fast lane) but points the door at
  // /door for name lookup; in QR mode it shows the no-phone escape
  // hatch link. 'qr' when the meta has no mode — the safe default.
  const [doorMode, setDoorMode] = useState<"qr" | "name-list">("qr");
  // v2.6 (P0-2): the bare-/checkin guard. A bare /checkin (no
  // ?event=) asks WHICH event this door is for BEFORE any scan UI
  // renders — a wrong bookmark can never scan a guest into the wrong
  // night. With exactly one upcoming event the choice is made for
  // the door team (there is nothing else it could be); with none,
  // the page says so plainly instead of offering a dead scanner.
  interface CheckinEventChoice {
    id: string;
    name: string;
    date: string;
    doorPinSet: boolean;
    guestCount: number;
  }
  const [events, setEvents] = useState<CheckinEventChoice[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState(false);

  // M7-FIX (D2): the event meta that decides the door copy — doorMode
  // picks the intro line and the one-liner under the camera (Step 8,
  // P11: the old 1-2-3 steps are gone, so seating no longer changes
  // any copy here). Used both by the ?event= mount path and by the
  // bare-/checkin picker, so the copy follows the mode whichever way
  // the door team arrives here.
  const loadEventMeta = useCallback(async (eventId: string) => {
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.event?.name) setScopedEventName(data.event.name);
      // D-C3: the event's hall (null = no hall — Phase 3: NULL *is*
      // the no-hall flag). The still-outside list needs it: on a
      // seatless event a guest has no seat BY DESIGN, so the row
      // shows no seat span at all. undefined = meta not loaded yet
      // — the list keeps today's copy then (fail safe). The meta
      // and the list load in parallel, so the wrong line can flash
      // for one poll on a slow connection; it corrects itself when
      // the meta lands.
      if (data?.event && "venueId" in data.event) {
        setEventVenueId(data.event.venueId ?? null);
      }
      if (data?.doorPinSet) setPinNeeded(true);
      if (data?.event?.doorMode) {
        setDoorMode(data.event.doorMode === "name-list" ? "name-list" : "qr");
      }
    } catch {
      // Unreachable — the page still works unscoped.
    }
  }, []);

  function pickEvent(ev: CheckinEventChoice) {
    setScopedEventId(ev.id);
    setScopedEventName(ev.name);
    setPinNeeded(!!ev.doorPinSet);
    void loadEventMeta(ev.id);
  }

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    setEventsError(false);
    try {
      const res = await fetch("/api/checkin/events", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list: CheckinEventChoice[] = Array.isArray(data?.events)
        ? data.events
        : [];
      setEvents(list);
      // One dinner tonight: no tap needed — the door can only be for it.
      if (list.length === 1) pickEvent(list[0]);
    } catch {
      setEventsError(true);
    } finally {
      setEventsLoading(false);
    }
  }, []);
  const [pin, setPin] = useState("");
  const [pinNeeded, setPinNeeded] = useState(false);
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  // v2.6 (P0-2): "still outside" — the door team sees who has not
  // arrived yet without a second phone. Read-only, same data as the
  // dashboard, collapsible so it never slows the scan. Only when the
  // page is scoped to an event (the bare-/checkin picker is the
  // Frontend agent's guard component, not this list).
  const [stillOutside, setStillOutside] = useState<{
    arrived: number;
    expected: number;
    list: { guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; status: string; partySize: number; /** Living Demo (migration 020): one of the demo's labelled samples. */ isSample: boolean }[];
    /** General-link guests waiting for the host's approval (C#10) —
     * visible as pending, never counted in arrived/expected. */
    pendingApproval: { guestId: string; guestName: string; partySize: number }[];
  } | null>(null);
  const [showStillOutside, setShowStillOutside] = useState(false);

  const refreshStillOutside = useCallback(async () => {
    if (!scopedEventId) return;
    try {
      const qs = new URLSearchParams({ event: scopedEventId });
      if (pinNeeded && pin) qs.set("pin", pin);
      const res = await fetch(`/api/checkin/still-outside?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setStillOutside({
        arrived: data.arrived,
        expected: data.expected,
        list: data.stillOutside ?? [],
        pendingApproval: (data.pendingApproval ?? []).map((g: { guestId: string; guestName: string; partySize: number }) => ({
          guestId: g.guestId,
          guestName: g.guestName,
          partySize: g.partySize,
        })),
      });
    } catch {
      // Offline — the list stays stale, the scan still works.
    }
  }, [scopedEventId, pinNeeded, pin]);
  // jsQR is loaded lazily on first camera use, then cached.
  const jsqrRef = useRef<typeof import("jsqr").default | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanningRef = useRef(false);
  // Wave 6 (camera): scanLoop reschedules itself with setTimeout —
  // the id is kept here so stopCamera / unmount can cancel it
  // explicitly instead of relying on the scanningRef flag alone.
  const scanTimerRef = useRef<number | null>(null);
  // Wave 6 (camera): guards a double-tap on "Scan with camera" —
  // without it two in-flight getUserMedia calls resolve in turn and
  // the second stream overwrites the first without ever being
  // attached, leaking the first stream's tracks.
  const startingCameraRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const refreshPending = useCallback(() => {
    setPending(loadOutbox().length);
  }, []);

  const sync = useCallback(async () => {
    try {
      const res = await drainOutbox();
      if (res.accepted > 0 || res.rejected > 0) refreshPending();
    } catch {
      // Still offline — the queue stays and will drain on the next try.
    }
  }, [refreshPending]);

  useEffect(() => {
    refreshPending();
    sync();
    // Event scope: resolve ?event= to a name for the door person, so
    // they can see which event this door belongs to. A bad id is
    // ignored — the door must never be blocked by a stale link.
    try {
      const eventId = new URLSearchParams(window.location.search).get("event");
      if (eventId) {
        setScopedEventId(eventId);
        void loadEventMeta(eventId);
      } else {
        // Bare /checkin (P0-2 guard): no scope in the URL, so ask
        // which event this door is for BEFORE any scan UI renders.
        // The scan sections below only render once scopedEventId is
        // set (by the picker, or by the single-event auto-pick).
        void loadEvents();
      }
    } catch {
      // No URL — the page still works unscoped.
    }
    refreshStillOutside();
    const stillId = window.setInterval(refreshStillOutside, 15_000);
    const id = window.setInterval(sync, 15_000);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(stillId);
      window.clearInterval(id);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The scope arrives after mount (read from the URL in the effect
  // above) — refresh the still-outside list once it is known.
  useEffect(() => {
    if (scopedEventId) void refreshStillOutside();
  }, [scopedEventId, refreshStillOutside]);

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
    setCameraOpening(false);
    // Wave 6 (camera): cancelling the pending setTimeout is what
    // actually stops the loop — the flag alone only stops the NEXT
    // iteration's body, the already-queued callback still fired.
    cancelScanLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  }

  async function startCamera() {
    // A second tap while the first getUserMedia is still pending
    // resolves a second stream nobody attaches — ignore it.
    if (startingCameraRef.current) return;
    setCameraError(null);
    // v2.5 (A8): a device without a camera is not "Something went
    // wrong" — say which reason, so the door person knows what to do.
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(`${dict.noCameraTitle} — ${dict.noCameraWhy}`);
      return;
    }
    startingCameraRef.current = true;
    setCameraOpening(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      // Wave 6 (camera): the stream is ONLY stored here. The <video>
      // renders only once cameraOn is true, so attaching here would
      // find videoRef.current still null — the stream was obtained
      // and never attached, the video stayed black and scanLoop never
      // saw a frame. The effect below attaches after the video mounts.
      setCameraOn(true);
      setCameraOpening(false);
    } catch (err) {
      setCameraOpening(false);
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
    }
  }

  // Wave 6 (camera): attach AFTER the <video> mounts. This effect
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

  async function submitCode(rawCode: string, via: "qr" | "typed-code" = "typed-code") {
    const clean = rawCode.trim().toUpperCase();
    if (!clean || busy) return;
    // v2.5 (A7): an invalid code is "invalid code" — checked HERE,
    // before anything else. It never enters the offline outbox, so
    // "Sync now" can never get stuck on it, and the door never hears
    // the "You're offline" lie for a code that simply doesn't exist.
    if (!isEntryCodeFormat(clean)) {
      setNotice({
        title: dict.invalidCodeTitle,
        reason: dict.invalidCodeWhy,
        action: dict.invalidCodeNext,
      });
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    setResult(null);
    try {
      const res = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: newOperationId(),
          code: clean,
          // Door mode (design §5): the method rides with the entry
          // — a camera scan is 'qr', a typed code is 'typed-code'.
          method: via,
          scannedAt: new Date().toISOString(),
          deviceLabel: "door",
          ...(scopedEventId ? { eventId: scopedEventId } : {}),
          ...(pinNeeded && pin ? { pin } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        // v2.8: every refusal goes through the shared helper — WHAT /
        // WHY / WHAT NEXT in the current language, from the registry
        // code. A refused code is final: it must never sit in the
        // outbox pretending to be offline, so a server refusal never
        // throws into the offline catch below. The check-in routes
        // carry the code in `code` (unified shape, v2.7 contract);
        // the `error` fallback stays only as a safety net for older
        // responses.
        // (The malformed-code shape is still caught client-side
        // above with its own specific copy; a 400 here means a
        // validation failure, which the helper names too.)
        const code =
          typeof data?.code === "string"
            ? data.code
            : typeof data?.error === "string"
              ? data.error
              : undefined;
        setNotice(noticeForCode(dict, code, res.status));
        return;
      }
      setResult({
        guestName: data.guestName,
        tableLabel: data.tableLabel,
        seatLabel: data.seatLabel,
        enteredAt: data.enteredAt,
        alreadyEntered: data.alreadyEntered,
        isSample: data.isSample === true,
      });
      // v2.5 (A8): a successful scan clears the camera error — the
      // old "Something went wrong" used to stay on screen forever.
      setCameraError(null);
      setCode("");
      void refreshStillOutside();
    } catch {
      // Offline or unreachable: queue it, don't lose the scan.
      queueCheckIn(clean, "door", scopedEventId ?? undefined, pinNeeded ? pin : undefined, via);
      refreshPending();
      setResult(null);
      setError(null);
      setNotice({
        title: dict.offlineTitle,
        reason: dict.offlineWhy,
        action: dict.offlineNext,
      });
      void sync();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.doorCheckIn}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">{dict.scanOrType}</h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {/* What this page IS — a first-time host must get it in one glance:
          on the day, this is the door. (v1.1) M7-FIX (D2): the intro
          follows doorMode — name-list guests give their name, they
          have no QR card to show. */}
      <p className="mt-3 text-sm opacity-70">
        {doorMode === "name-list" ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}
      </p>
      {scopedEventId && (
        <p className="mt-2 rounded-xl border bg-white/60 px-3 py-2 text-sm font-semibold" style={{ borderColor: "#C9A22744" }}>
          {dict.checkinScoped}
          {scopedEventName && (
            <span className="block font-serif text-lg">
              <SansDigits text={scopedEventName} />
            </span>
          )}
        </p>
      )}
      {/* Door mode (design §3): this is the scan surface — in
          name-list mode the name lookup lives on /door, so the door
          team gets a banner + a link there (scanning still works
          here — a guest who shows a code gets the fast lane). In QR
          mode the same link is the no-phone escape hatch. */}
      {scopedEventId && doorMode === "name-list" && (
        <p className="mt-2 rounded-xl border bg-white/60 px-3 py-2 text-sm" style={{ borderColor: "#C9A22744" }}>
          {dict.doorNameListBanner}{" "}
          <a
            className="font-semibold underline"
            href={`/door?event=${encodeURIComponent(scopedEventId)}`}
          >
            {dict.doorFindByName}
          </a>
        </p>
      )}
      {scopedEventId && doorMode !== "name-list" && (
        <p className="mt-2 text-center text-sm">
          <a
            className="font-semibold underline"
            href={`/door?event=${encodeURIComponent(scopedEventId)}`}
          >
            {dict.doorNoPhone}
          </a>
        </p>
      )}
      {/* Step 8 (F P11): the camera is the hero — it sits above
          the event picker and the how-to line, so the door team
          opens the page on the scanner, not on instructions.
          Camera + typed code render ONLY once the door is scoped
          to an event (P0-2 guard): a bare /checkin shows the picker
          below, never a scanner. The offline outbox is untouched —
          a scan queued while offline still syncs exactly as before. */}
      {scopedEventId && (
      <>
      {/* Camera */}
      <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: "#C9A22744" }}>
        {!cameraOn ? (
          cameraOpening ? (
            // L-09: the viewfinder skeleton — the dark frame the live
            // video will fill, corner marks + the opening line, so
            // the door never stares at a blank frame while the camera
            // starts. It resolves to the live viewfinder or to the
            // camera error + typed-code fallback, never a blank.
            <div
              className="relative aspect-video w-full rounded-xl bg-black"
              role="status"
              aria-label={dict.cameraOpening}
            >
              <span aria-hidden className="absolute left-3 top-3 h-6 w-6 border-l-2 border-t-2" style={{ borderColor: "#C9A227" }} />
              <span aria-hidden className="absolute right-3 top-3 h-6 w-6 border-r-2 border-t-2" style={{ borderColor: "#C9A227" }} />
              <span aria-hidden className="absolute bottom-3 left-3 h-6 w-6 border-b-2 border-l-2" style={{ borderColor: "#C9A227" }} />
              <span aria-hidden className="absolute bottom-3 right-3 h-6 w-6 border-b-2 border-r-2" style={{ borderColor: "#C9A227" }} />
              <p className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-white">
                {dict.cameraOpening}
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              className="btn-gold w-full rounded-full px-6 py-3.5 text-sm font-bold"
            >
              {dict.scanCamera}
            </button>
          )
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-video w-full rounded-xl bg-black object-cover"
            />
            <button
              type="button"
              onClick={stopCamera}
              className="mt-3 w-full rounded-full border px-6 py-2.5 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.stopCamera}
            </button>
          </>
        )}
        <canvas ref={canvasRef} className="hidden" />
        {cameraError && (
          <p className="mt-2 text-sm font-semibold text-red-800">{cameraError}</p>
        )}
      </section>

        {/* Step 8 (F P11): the 1-2-3 how-to list is one line under
            the camera — the camera is the page, the line is the
            footnote. The old step keys stay in the dictionaries,
            unused. */}
        <p className="mt-3 text-center text-sm opacity-70">
          {doorMode === "name-list" ? dict.checkInHowToNameList : dict.checkInHowTo}
        </p>

      {/* Typed code */}
      <section className="mt-6 rounded-2xl border bg-white/60 p-4" style={{ borderColor: "#C9A22744" }}>
        {pinNeeded && (
          <label className="mb-4 block">
            <span className="text-sm font-semibold">{dict.doorPinLabel}</span>
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder={dict.doorPinPlaceholder}
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-center font-mono text-xl tracking-[0.2em]"
              style={{ borderColor: "#C9A22766" }}
            />
            <span className="mt-1 block text-xs opacity-70">{dict.doorPinHint}</span>
          </label>
        )}
        <label className="block">
          <span className="text-sm font-semibold">{dict.entryCode}</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submitCode(code);
            }}
            placeholder={dict.entryCodePlaceholder}
            dir="ltr"
            autoCapitalize="characters"
            autoComplete="off"
            className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-center font-mono text-xl tracking-[0.2em]"
            style={{ borderColor: "#C9A22766" }}
          />
        </label>
        <button
          type="button"
          onClick={() => void submitCode(code)}
          disabled={busy || !code.trim()}
          aria-busy={busy}
          className={`btn-gold mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold ${busy ? "btn-shimmer" : "disabled:opacity-50"}`}
        >
          {busy ? (
            <span className="inline-flex items-center justify-center gap-2">
              <PendingSpinner />
              {dict.pendingCheckingIn}
            </span>
          ) : (
            dict.checkInButton
          )}
        </button>
        {!busy && !code.trim() && (
          <p className="mt-2 text-center text-sm opacity-70">{dict.enterCodeFirst}</p>
        )}
      </section>
      </>
      )}
      {/* Bare-/checkin picker (P0-2 guard): no event scope yet, so no
          scan UI at all — pick the event first. The camera and typed
          code sections above only render once scopedEventId is set. */}
      {!scopedEventId && (
        <section
          className="mt-4 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
          aria-label={dict.checkinPickEvent}
        >
          <h2 className="font-serif text-xl font-semibold">{dict.checkinPickEvent}</h2>
          <p className="mt-1 text-sm opacity-70">{dict.checkinPickEventWhy}</p>
          {eventsLoading && (
            <p className="mt-3 text-sm font-semibold">{dict.loading}</p>
          )}
          {eventsError && (
            <div className="mt-3">
              <p className="text-sm font-semibold text-red-800">{dict.checkinEventsFailed}</p>
              <button
                type="button"
                onClick={() => void loadEvents()}
                className="mt-2 rounded-full border px-4 py-2 text-sm font-bold"
                style={{ borderColor: "#C9A22788" }}
              >
                {dict.tryAgain}
              </button>
            </div>
          )}
          {!eventsLoading && !eventsError && events.length === 0 && (
            <p className="mt-3 text-sm font-semibold">{dict.checkinNoEvents}</p>
          )}
          {!eventsLoading && !eventsError && events.length > 1 && (
            <ul className="mt-3 space-y-2">
              {events.map((ev) => (
                <li key={ev.id}>
                  <button
                    type="button"
                    onClick={() => pickEvent(ev)}
                    className="w-full rounded-2xl border bg-white p-4 text-start shadow-sm"
                    style={{ borderColor: "#C9A22766" }}
                  >
                    <span className="block font-serif text-lg font-semibold">
                      <SansDigits text={ev.name} />
                    </span>
                    <span className="mt-1 block text-sm opacity-70">
                      <bdi>{formatEventDate(new Date(ev.date), lang)}</bdi>
                      {" · "}
                      {formatGuestCount(ev.guestCount, lang)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}


      {pending > 0 && (
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <span>
            <strong dir="ltr">{pending}</strong> {dict.pendingSync}
          </span>
          <button
            type="button"
            onClick={sync}
            className="rounded-full border px-3 py-1.5 text-xs font-bold"
          >
            {dict.syncNow}
          </button>
        </div>
      )}



      {error && (
        <p className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold">
          {error}
        </p>
      )}

      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={() => setNotice(null)}
        />
      )}

      {result && (
        <section className="rise mt-6 rounded-2xl border bg-white p-6 text-center shadow-md" style={{ borderColor: "#C9A22766" }}>
          {result.alreadyEntered && (
            <p className="eyebrow" style={{ color: "#C9A227" }}>
              {dict.alreadyEntered}
            </p>
          )}
          <p className="font-serif mt-2 text-3xl font-semibold">
            {dict.welcomeBack}, <SansDigits text={result.guestName} />
          </p>
          {/* Living Demo (D-LD2): the badge travels with the guest
              into the result card. */}
          {result.isSample && (
            <p className="mt-2">
              <SampleBadge className="" />
            </p>
          )}
          {/* Phase 3 (M4): a seatless guest has no table or seat —
              the line hides instead of rendering "null · null" (the
              same null fallback DoorView's tableSeat() uses). */}
          {result.tableLabel && (
            <p className="mt-2 text-lg">
              {result.tableLabel}
              {result.seatLabel ? ` · ${result.seatLabel}` : ""}
            </p>
          )}
          <p className="mt-1 text-sm opacity-70">
            {dict.enteredAt}{" "}
            {formatEventTime(new Date(result.enteredAt), lang)}
          </p>
        </section>
      )}
      {/* D-C1 (Step 9 polish, extends item 9): the Still-outside
          list sits BELOW the result card now, not above the camera.
          Door-night probe (35 invited, 0 arrived, 390px): an
          expanded list grew the page 921 -> 2,325 px and pushed
          the scan button to top 1,904 — 1,060 px below the fold.
          The scan is the door team's first job and the result is
          what they wait for after every scan; the list is
          reference. Order now: camera -> typed code -> result ->
          this list -> picker (unscoped only, last). The guard is
          unchanged: stillOutside is only ever set when scoped. */}
      {stillOutside && (
        <section className="mt-4 rounded-2xl border bg-white/60 p-4" style={{ borderColor: "#C9A22744" }}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold">{dict.stillOutsideTitle}</h2>
            <button
              type="button"
              onClick={() => setShowStillOutside((v) => !v)}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {showStillOutside ? dict.stillOutsideHide : dict.stillOutsideShow}
            </button>
          </div>
          <p className="mt-1 text-sm opacity-70">
            {dict.stillOutsideCount
              .replace("{arrived}", String(stillOutside.arrived))
              .replace("{expected}", String(stillOutside.expected))
              // Step 3 (C#10-O3): people, not rows — the list holds
              // one row per guest, each with its party size; the
              // sentence reads in people-units like the door view.
              .replace(
                "{outside}",
                String(stillOutside.list.reduce((sum, g) => sum + g.partySize, 0)),
              )}
          </p>
          {showStillOutside &&
            (stillOutside.list.length === 0 ? (
              <p className="mt-2 text-sm opacity-70">{dict.stillOutsideEmpty}</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {stillOutside.list.map((g) => (
                  <li key={g.guestId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-2">
                    <span>
                      <strong>{g.guestName}</strong>
                      {g.partySize > 1 && <span className="opacity-70"> · {g.partySize}</span>}
                      {/* Living Demo (D-LD2): every sample row in
                          the still-outside list is labelled. */}
                      {g.isSample && <SampleBadge />}
                    </span>
                    {/* D-C3: no seat span at all when the event has
                        no seating — the row shows name + party
                        size only. On a seated event the guest
                        without a table keeps "No seat yet". */}
                    {hasSeating && (
                      <span dir="ltr" className="opacity-80">
                        {g.tableLabel ? `${g.tableLabel} · ${g.seatLabel ?? ""}` : dict.stillOutsideNoTable}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ))}
          {/* C#10 — waiting for host approval: visible as pending,
              never counted in arrived/expected. */}
          {stillOutside.pendingApproval.length > 0 && (
            <div className="mt-4 border-t pt-3" style={{ borderColor: "#C9A22744" }}>
              <h3 className="font-serif text-lg font-semibold">{dict.waitingApproval}</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {stillOutside.pendingApproval.map((g) => (
                  <li key={g.guestId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-2">
                    <span>
                      <strong>{g.guestName}</strong>
                      {g.partySize > 1 && <span className="opacity-70"> · {g.partySize}</span>}
                    </span>
                    <span className="rounded-full border px-2 py-0.5 text-xs font-semibold opacity-80">
                      {dict.waitingApproval}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

    </main>
  );
}
