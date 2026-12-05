"use client";

/**
 * Door tool (v2.8 Wave 2, product-design §d) — the door team's own
 * view, separate from the host dashboard.
 *
 * Route /door?event=<id>. A bare /door asks which event this door is
 * for first (DoorEventPicker below, same guard as /checkin) — a wrong
 * bookmark can never scan guests into the wrong night.
 *
 * What the door gets, top to bottom (§d.2): event header, progress at
 * a glance (arrived / expected, party-size semantics from the
 * still-outside API), big scan + typed-code fallback, last-scan result
 * card (sticky under the scan), search by name or code, guest detail
 * with manual check-in, collapsible still-outside list, offline
 * indicator. PIN-gated per event (PIN from Settings, entered once per
 * device per night, kept in sessionStorage — never displayed).
 *
 * What it deliberately has NO: guest import, links, settings,
 * "Needs you", map, delete, deputy, recovery code — the footer says
 * "ask the host" where those would have been.
 *
 * After the event date the view is read-only history: progress +
 * arrived list + still-outside, no scan, no check-in (the manual
 * endpoint refuses finished events server-side too).
 *
 * Built on the existing check-in machinery (same /api/checkin scan
 * endpoint, same offline outbox FIFO, same idempotent semantics):
 * a second scan shows the ORIGINAL entry time, never a double count.
 * jsQR stays lazy-loaded, so first load stays in the check-in page's
 * ~10 KB class.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, ErrorNotice, SansDigits } from "@/components/ui";
import {
  formatEventDate,
  formatEventTime,
  formatGuestCount,
  guestStatusLabel,
  mealDisplayName,
} from "@/lib/i18n";
import { isEntryCodeFormat } from "@/lib/entry-code";
import {
  drainOutbox,
  loadOutbox,
  queueCheckIn,
} from "@/lib/checkin-queue";
import { newOperationId } from "@/lib/operation-id";
import { eventState } from "@/lib/types";

interface DoorGuest {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  partySize: number;
  status: string;
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  checkedInAt: string | null;
}

interface StillOutsideRow {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  status: string;
  partySize: number;
}

interface DoorScanResult {
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  partySize: number;
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  enteredAt: string;
  alreadyEntered: boolean;
}

interface Notice {
  title: string;
  reason?: string;
  action?: string;
}

function pinStorageKey(eventId: string): string {
  return `seat-invitation:door-pin:${eventId}`;
}

export default function DoorView({ eventId }: { eventId: string }) {
  const { dict, lang } = useLang();
  // Event meta (public payload — doorPinSet only, never the PIN value).
  const [eventName, setEventName] = useState<string | null>(null);
  const [eventDate, setEventDate] = useState<string | null>(null);
  const [pinSet, setPinSet] = useState(false);
  // v2.28: the meal options ride with the same public payload — the
  // door used to render the guest's stored meal raw, so an Arabic
  // door saw the English "Meat" inside Arabic copy (and vice versa
  // for a legacy Arabic option). mealDisplayName translates it.
  const [mealOptions, setMealOptions] = useState<string[]>([]);
  const [mealOptionsAr, setMealOptionsAr] = useState<string[]>([]);
  const [metaError, setMetaError] = useState(false);
  const [metaLoading, setMetaLoading] = useState(true);
  // PIN gate: entered once per device per night.
  const [pin, setPin] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  // Progress + still outside (3s poll, same as the dashboard).
  const [progress, setProgress] = useState<{
    arrived: number;
    expected: number;
    list: StillOutsideRow[];
  } | null>(null);
  const [showStillOutside, setShowStillOutside] = useState(false);
  // Scan.
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DoorScanResult | null>(null);
  const [queuedCode, setQueuedCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  // Search + guest detail.
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchResults, setSearchResults] = useState<DoorGuest[]>([]);
  const [selected, setSelected] = useState<DoorGuest | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  // Offline outbox.
  const [pending, setPending] = useState(0);
  // Finished-event history.
  const [arrivedList, setArrivedList] = useState<DoorGuest[]>([]);

  const finished =
    eventDate !== null && eventState({ date: eventDate }) === "finished";

  const jsqrRef = useRef<typeof import("jsqr").default | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanningRef = useRef(false);
  // v2.22 (camera): mirrors CheckInPage's v2.18 fix — scanLoop
  // reschedules itself with setTimeout, so the id is kept here so
  // stopCamera / unmount can cancel it explicitly instead of relying
  // on the scanningRef flag alone.
  const scanTimerRef = useRef<number | null>(null);
  // v2.22 (camera): guards a double-tap on "Scan QR" — without it
  // two in-flight getUserMedia calls resolve in turn and the second
  // stream overwrites the first without ever being attached, leaking
  // the first stream's tracks.
  const startingCameraRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number }>({
    code: "",
    at: 0,
  });

  const refreshPending = useCallback(() => {
    setPending(loadOutbox().length);
  }, []);

  const refreshStillOutside = useCallback(async () => {
    if (!eventId) return;
    try {
      const qs = new URLSearchParams({ event: eventId });
      if (pin) qs.set("pin", pin);
      const res = await fetch(`/api/checkin/still-outside?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setProgress({
        arrived: data.arrived,
        expected: data.expected,
        list: data.stillOutside ?? [],
      });
    } catch {
      // Offline — the numbers stay stale, the scan still works.
    }
  }, [eventId, pin]);

  const sync = useCallback(async () => {
    try {
      const res = await drainOutbox();
      if (res.accepted > 0 || res.rejected > 0) {
        refreshPending();
        void refreshStillOutside();
      }
    } catch {
      // Still offline — the queue stays and drains on the next try.
    }
  }, [refreshPending, refreshStillOutside]);

  /** Validate a PIN candidate against the still-outside endpoint
   * (403 WRONG_PIN = wrong PIN; the PIN is never checked anywhere
   * else). On success the door is unlocked for this device. */
  const tryPin = useCallback(
    async (candidate: string, silent: boolean): Promise<boolean> => {
      setPinBusy(true);
      setPinError(null);
      try {
        const qs = new URLSearchParams({ event: eventId, pin: candidate });
        const res = await fetch(
          `/api/checkin/still-outside?${qs.toString()}`,
          { cache: "no-store" },
        );
        if (res.status === 403) {
          try {
            window.sessionStorage.removeItem(pinStorageKey(eventId));
          } catch {
            // No storage — the gate just asks again.
          }
          if (!silent) setPinError(dict.doorPinGateWrong);
          return false;
        }
        if (!res.ok) {
          if (!silent) {
            setNotice({
              title: dict.offlineTitle,
              reason: dict.offlineWhy,
              action: dict.offlineNext,
            });
          }
          return false;
        }
        const data = await res.json();
        setPin(candidate);
        setUnlocked(true);
        setProgress({
          arrived: data.arrived,
          expected: data.expected,
          list: data.stillOutside ?? [],
        });
        try {
          window.sessionStorage.setItem(pinStorageKey(eventId), candidate);
        } catch {
          // No storage — the PIN just won't survive a refresh.
        }
        return true;
      } catch {
        if (!silent) {
          setNotice({
            title: dict.offlineTitle,
            reason: dict.offlineWhy,
            action: dict.offlineNext,
          });
        }
        return false;
      } finally {
        setPinBusy(false);
      }
    },
    [eventId, dict],
  );

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    setMetaError(false);
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId)}`,
        { cache: "no-store" },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.event?.name) throw new Error("No event");
      setEventName(data.event.name);
      setEventDate(data.event.date);
      setMealOptions(Array.isArray(data.event.mealOptions) ? data.event.mealOptions : []);
      setMealOptionsAr(Array.isArray(data.event.mealOptionsAr) ? data.event.mealOptionsAr : []);
      const needsPin = data.doorPinSet === true;
      setPinSet(needsPin);
      if (!needsPin) {
        setUnlocked(true);
      } else {
        // Once per device per night: a PIN entered earlier in this
        // session re-opens the door without asking again.
        let stored: string | null = null;
        try {
          stored = window.sessionStorage.getItem(pinStorageKey(eventId));
        } catch {
          stored = null;
        }
        if (stored) void tryPin(stored, true);
      }
    } catch {
      setMetaError(true);
    } finally {
      setMetaLoading(false);
    }
  }, [eventId, tryPin]);

  useEffect(() => {
    void loadMeta();
    refreshPending();
    void sync();
    const syncId = window.setInterval(sync, 15_000);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(syncId);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 3s poll for the progress numbers, once the door is unlocked.
  useEffect(() => {
    if (!unlocked) return;
    void refreshStillOutside();
    const id = window.setInterval(refreshStillOutside, 3000);
    return () => window.clearInterval(id);
  }, [unlocked, refreshStillOutside]);

  // Finished events: read-only history — the arrived list, with
  // entry times, from the same PIN-gated guest lookup as search.
  useEffect(() => {
    if (!unlocked || !finished) return;
    const qs = new URLSearchParams({ event: eventId });
    if (pin) qs.set("pin", pin);
    void fetch(`/api/checkin/guests?${qs.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.guests)) {
          setArrivedList(
            (data.guests as DoorGuest[]).filter(
              (g) => g.status === "ARRIVED",
            ),
          );
        }
      })
      .catch(() => {
        // Offline — history stays empty until the next poll.
      });
  }, [unlocked, finished, eventId, pin]);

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
  }

  async function startCamera() {
    // A second tap while the first getUserMedia is still pending
    // resolves a second stream nobody attaches — ignore it.
    if (startingCameraRef.current) return;
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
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
            void submitCode(decoded.data);
          }
        }
      }
    }
    scheduleScan(250);
  }

  /** Guest detail for a scan result: the check-in answer carries
   * name + table + seat + entry time only — meal, VIP, access flag
   * and party size come from the PIN-gated guest lookup. */
  async function enrichResult(
    base: { guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean },
  ): Promise<DoorScanResult> {
    const fallback: DoorScanResult = {
      guestName: base.guestName,
      tableLabel: base.tableLabel,
      seatLabel: base.seatLabel,
      partySize: 1,
      meal: null,
      accessRequest: null,
      vip: false,
      enteredAt: base.enteredAt,
      alreadyEntered: base.alreadyEntered,
    };
    try {
      const qs = new URLSearchParams({
        event: eventId,
        guestId: base.guestId,
      });
      if (pin) qs.set("pin", pin);
      const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return fallback;
      const data = await res.json();
      const g = (data?.guests as DoorGuest[] | undefined)?.[0];
      if (!g) return fallback;
      return {
        guestName: g.guestName,
        tableLabel: g.tableLabel ?? base.tableLabel,
        seatLabel: g.seatLabel ?? base.seatLabel,
        partySize: g.partySize,
        meal: g.meal,
        accessRequest: g.accessRequest,
        vip: g.vip,
        enteredAt: base.enteredAt,
        alreadyEntered: base.alreadyEntered,
      };
    } catch {
      return fallback;
    }
  }

  async function submitCode(rawCode: string) {
    const clean = rawCode.trim().toUpperCase();
    if (!clean || busy) return;
    if (!isEntryCodeFormat(clean)) {
      setNotice({
        title: dict.invalidCodeTitle,
        reason: dict.invalidCodeWhy,
        action: dict.invalidCodeNext,
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    setResult(null);
    setQueuedCode(null);
    try {
      const res = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: newOperationId(),
          code: clean,
          scannedAt: new Date().toISOString(),
          deviceLabel: "door",
          eventId,
          ...(pin ? { pin } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 400) {
          setNotice({
            title: dict.invalidCodeTitle,
            reason: dict.invalidCodeWhy,
            action: dict.invalidCodeNext,
          });
          return;
        }
        if (res.status === 403) {
          // The stored PIN stopped working — back to the gate.
          setUnlocked(false);
          setPin("");
          setPinError(dict.doorPinGateWrong);
          return;
        }
        if (res.status === 404) {
          setNotice({
            title: dict.unknownCodeTitle,
            reason: dict.unknownCodeWhy,
            action: dict.doorUnknownCodeNext,
          });
          return;
        }
        if (res.status === 409) {
          setNotice({
            title: dict.notConfirmedTitle,
            reason: dict.notConfirmedWhy,
            action: dict.notConfirmedNext,
          });
          return;
        }
        if (res.status === 429) {
          setNotice({
            title: dict.rateLimitedTitle,
            reason: dict.rateLimitedWhy,
            action: dict.rateLimitedNext,
          });
          return;
        }
        throw new Error(data.message ?? dict.unknownCode);
      }
      setResult(
        await enrichResult({
          guestId: data.guestId,
          guestName: data.guestName,
          tableLabel: data.tableLabel,
          seatLabel: data.seatLabel,
          enteredAt: data.enteredAt,
          alreadyEntered: data.alreadyEntered,
        }),
      );
      setCameraError(null);
      setCode("");
      void refreshStillOutside();
    } catch {
      // Offline or unreachable: queue it, don't lose the scan. The
      // result card says "Queued", never a silent success.
      queueCheckIn(clean, "door", eventId, pin || undefined);
      refreshPending();
      setQueuedCode(clean);
      void sync();
    } finally {
      setBusy(false);
    }
  }

  async function searchGuests() {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearched(true);
    setSelected(null);
    try {
      const qs = new URLSearchParams({ event: eventId, q });
      if (pin) qs.set("pin", pin);
      const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 403) {
        setUnlocked(false);
        setPin("");
        setPinError(dict.doorPinGateWrong);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSearchResults(Array.isArray(data?.guests) ? data.guests : []);
    } catch {
      setNotice({
        title: dict.offlineTitle,
        reason: dict.offlineWhy,
        action: dict.offlineNext,
      });
    } finally {
      setSearching(false);
    }
  }

  async function openGuest(guestId: string) {
    try {
      const qs = new URLSearchParams({ event: eventId, guestId });
      if (pin) qs.set("pin", pin);
      const res = await fetch(`/api/checkin/guests?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const g = (data?.guests as DoorGuest[] | undefined)?.[0];
      if (g) setSelected(g);
    } catch {
      // Offline — the detail stays closed.
    }
  }

  /** Manual check-in from guest detail — same idempotent endpoint
   * semantics as a scan, so a double tap cannot double-count. */
  async function manualCheckIn(guest: DoorGuest) {
    if (manualBusy || finished) return;
    setManualBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/checkin/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: newOperationId(),
          eventId,
          guestId: guest.guestId,
          scannedAt: new Date().toISOString(),
          deviceLabel: "door",
          ...(pin ? { pin } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403) {
          setUnlocked(false);
          setPin("");
          setPinError(dict.doorPinGateWrong);
          return;
        }
        if (res.status === 409 && data.code === "EVENT_FINISHED") {
          setNotice({
            title: dict.doorFinishedTitle,
            reason: dict.doorFinishedWhy,
          });
          return;
        }
        if (res.status === 409) {
          setNotice({
            title: dict.notConfirmedTitle,
            reason: dict.notConfirmedWhy,
            action: dict.notConfirmedNext,
          });
          return;
        }
        if (res.status === 404) {
          setNotice({
            title: dict.unknownCodeTitle,
            reason: dict.unknownCodeWhy,
            action: dict.doorUnknownCodeNext,
          });
          return;
        }
        throw new Error(data.message ?? dict.unknownCode);
      }
      const updated: DoorGuest = {
        ...guest,
        status: "ARRIVED",
        checkedInAt: data.enteredAt,
      };
      setSelected(updated);
      setSearchResults((prev) =>
        prev.map((g) => (g.guestId === guest.guestId ? updated : g)),
      );
      setResult({
        guestName: guest.guestName,
        tableLabel: guest.tableLabel,
        seatLabel: guest.seatLabel,
        partySize: guest.partySize,
        meal: guest.meal,
        accessRequest: guest.accessRequest,
        vip: guest.vip,
        enteredAt: data.enteredAt,
        alreadyEntered: data.alreadyEntered,
      });
      void refreshStillOutside();
    } catch {
      setNotice({
        title: dict.offlineTitle,
        reason: dict.offlineWhy,
        action: dict.offlineNext,
      });
    } finally {
      setManualBusy(false);
    }
  }

  // Progress in party-size semantics (§d.2): arrived = checked-in
  // party size, expected = approved, not declined, party size. The
  // still-outside API returns the row count for arrived, so the door
  // derives the party-size figure as expected − still outside.
  const outsideParty = (progress?.list ?? []).reduce(
    (sum, g) => sum + g.partySize,
    0,
  );
  const expected = progress?.expected ?? 0;
  const arrivedParty = Math.max(0, expected - outsideParty);
  const pct = expected > 0 ? Math.round((arrivedParty / expected) * 100) : 0;
  const sortedOutside = [...(progress?.list ?? [])].sort((a, b) => {
    const ta = a.tableLabel ?? "￿";
    const tb = b.tableLabel ?? "￿";
    return ta.localeCompare(tb) || a.guestName.localeCompare(b.guestName);
  });

  function accessLabel(g: {
    accessRequest: "entrance" | "step-free" | null;
  }): string | null {
    if (g.accessRequest === "step-free") return dict.accessStepFree;
    if (g.accessRequest === "entrance") return dict.accessEntrance;
    return null;
  }

  function partyLine(g: { guestName: string; partySize: number }): string | null {
    if (g.partySize <= 1) return null;
    const firstName = g.guestName.split(" ")[0];
    return dict.doorPartyWith
      .replace("{n}", String(g.partySize))
      .replace("{name}", firstName)
      .replace("{rest}", String(g.partySize - 1));
  }

  function tableSeat(g: {
    tableLabel: string | null;
    seatLabel: string | null;
  }): string {
    if (!g.tableLabel) return dict.stillOutsideNoTable;
    return g.seatLabel ? `${g.tableLabel} · ${g.seatLabel}` : g.tableLabel;
  }

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.doorTitle}
            {eventName ? ` — ${eventName}` : ""}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {eventName ? (
              <SansDigits text={eventName} />
            ) : (
              dict.doorCheckIn
            )}
          </h1>
          {eventDate && (
            <p className="mt-1 text-sm opacity-70">
              <bdi>{formatEventDate(new Date(eventDate), lang)}</bdi>
              {" · "}
              <bdi>{formatEventTime(new Date(eventDate), lang)}</bdi>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {metaLoading && (
        <p className="mt-4 text-sm font-semibold">{dict.loading}</p>
      )}
      {metaError && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-red-800">
            {dict.checkinEventsFailed}
          </p>
          <button
            type="button"
            onClick={() => void loadMeta()}
            className="mt-2 rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.tryAgain}
          </button>
        </div>
      )}

      {eventName && pinSet && unlocked && (
        <p className="mt-2 inline-block rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: "#C9A22788" }}>
          {dict.doorPinSetMark}
        </p>
      )}

      {/* PIN gate — the door PIN, once per device per night. */}
      {eventName && pinSet && !unlocked && (
        <section
          className="mt-4 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
          aria-label={dict.doorPinGateTitle}
        >
          <h2 className="font-serif text-xl font-semibold">
            {dict.doorPinGateTitle}
          </h2>
          <p className="mt-1 text-sm opacity-70">{dict.doorPinGateWhy}</p>
          <label className="mt-3 block">
            <span className="text-sm font-semibold">{dict.doorPinLabel}</span>
            <input
              value={pinInput}
              onChange={(e) =>
                setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") void tryPin(pinInput, false);
              }}
              placeholder={dict.doorPinPlaceholder}
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-center font-mono text-xl tracking-[0.2em]"
              style={{ borderColor: "#C9A22766" }}
            />
          </label>
          {pinError && (
            <p className="mt-2 text-sm font-semibold text-red-800">
              {pinError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void tryPin(pinInput, false)}
            disabled={pinBusy || !pinInput.trim()}
            className="btn-gold mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
          >
            {pinBusy ? dict.loading : dict.doorGo}
          </button>
        </section>
      )}

      {unlocked && progress && (
        <section
          className="mt-4 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
          aria-label={dict.doorTitle}
        >
          <p className="font-serif text-3xl font-semibold">
            {dict.doorProgress
              .replace("{arrived}", String(arrivedParty))
              .replace("{expected}", String(expected))
              .replace("{pct}", String(pct))}
          </p>
          <div
            className="mt-3 h-3 w-full overflow-hidden rounded-full bg-black/10"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full"
              style={{ width: `${pct}%`, background: "#C9A227" }}
            />
          </div>
          <p className="mt-2 text-sm opacity-70">
            {dict.doorStillOutsideCount.replace("{count}", String(outsideParty))}
          </p>
        </section>
      )}

      {pending > 0 && (
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <span>
            {dict.doorOfflineWaiting.replace("{n}", String(pending))}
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

      {finished && unlocked && (
        <p className="mt-4 rounded-2xl border bg-white/60 p-4 text-sm font-semibold" style={{ borderColor: "#C9A22744" }}>
          {dict.doorFinishedTitle} — {dict.doorFinishedWhy}
        </p>
      )}

      {/* Scan — the primary action, thumb-reachable. */}
      {unlocked && !finished && (
        <>
          <section
            className="mt-6 rounded-2xl border bg-white/60 p-4"
            style={{ borderColor: "#C9A22744" }}
          >
            {!cameraOn ? (
              <button
                type="button"
                onClick={startCamera}
                className="btn-gold w-full rounded-full px-6 py-4 text-base font-bold"
              >
                {dict.doorScanQr}
              </button>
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
              <p className="mt-2 text-sm font-semibold text-red-800">
                {cameraError}
              </p>
            )}
          </section>

          <section
            className="mt-4 rounded-2xl border bg-white/60 p-4"
            style={{ borderColor: "#C9A22744" }}
          >
            <label className="block">
              <span className="text-sm font-semibold">
                {dict.doorTypeCode}
              </span>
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
                className="mt-2 w-full rounded-xl border bg-white px-4 py-4 text-center font-mono text-xl tracking-[0.2em]"
                style={{ borderColor: "#C9A22766" }}
              />
            </label>
            <button
              type="button"
              onClick={() => void submitCode(code)}
              disabled={busy || !code.trim()}
              className="btn-gold mt-4 w-full rounded-full px-6 py-4 text-base font-bold disabled:opacity-50"
            >
              {busy ? dict.loading : dict.doorGo}
            </button>
            {!busy && !code.trim() && (
              <p className="mt-2 text-center text-sm opacity-70">
                {dict.enterCodeFirst}
              </p>
            )}
          </section>
        </>
      )}

      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Last-scan result — sticky under the scan. */}
      {(result || queuedCode) && (
        <section
          className="rise sticky top-2 z-10 mt-6 rounded-2xl border bg-white p-6 text-center shadow-md"
          style={{ borderColor: "#C9A22766" }}
        >
          {queuedCode ? (
            <>
              <p className="font-serif text-2xl font-semibold" dir="ltr">
                {queuedCode}
              </p>
              <p className="mt-2 text-sm font-semibold text-amber-800">
                {dict.doorQueued}
              </p>
            </>
          ) : result ? (
            <>
              {result.alreadyEntered && (
                <p className="eyebrow" style={{ color: "#C9A227" }}>
                  {dict.alreadyEntered}
                </p>
              )}
              <p className="font-serif mt-2 text-3xl font-semibold">
                <SansDigits text={result.guestName} />
              </p>
              {result.vip && (
                <p className="mt-2">
                  <span
                    className="inline-block rounded-full border px-3 py-1 text-xs font-bold"
                    style={{ borderColor: "#C9A22788", color: "#8A6D00" }}
                  >
                    ★ {dict.vip}
                  </span>
                </p>
              )}
              <p className="mt-2 text-lg" dir="ltr">
                {tableSeat(result)}
              </p>
              {partyLine(result) && (
                <p className="mt-1 text-sm opacity-70">{partyLine(result)}</p>
              )}
              {result.meal && (
                <p className="mt-1 text-sm">
                  {dict.doorMeal.replace(
                    "{meal}",
                    mealDisplayName(mealOptions, mealOptionsAr, result.meal, lang),
                  )}
                </p>
              )}
              {accessLabel(result) && (
                <p className="mt-1 text-sm font-semibold">
                  {accessLabel(result)}
                </p>
              )}
              <p className="mt-3 text-lg font-bold text-green-800">
                {result.alreadyEntered
                  ? dict.doorAlreadyIn.replace(
                      "{time}",
                      formatEventTime(new Date(result.enteredAt), lang),
                    )
                  : dict.doorIn.replace(
                      "{time}",
                      formatEventTime(new Date(result.enteredAt), lang),
                    )}
              </p>
            </>
          ) : null}
        </section>
      )}

      {/* Search by name or entry code. */}
      {unlocked && !finished && (
        <section
          className="mt-6 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
        >
          <label className="block">
            <span className="text-sm font-semibold">
              {dict.doorSearchLabel}
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void searchGuests();
              }}
              placeholder={dict.doorSearchPlaceholder}
              autoComplete="off"
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-lg"
              style={{ borderColor: "#C9A22766" }}
            />
          </label>
          <button
            type="button"
            onClick={() => void searchGuests()}
            disabled={searching || !query.trim()}
            className="btn-gold mt-3 w-full rounded-full px-6 py-3 text-sm font-bold disabled:opacity-50"
          >
            {searching ? dict.loading : dict.doorSearchLabel}
          </button>
          {searched && !searching && searchResults.length === 0 && (
            <p className="mt-3 text-sm font-semibold">
              {dict.doorSearchNoResults}
            </p>
          )}
          {searchResults.length > 0 && (
            <ul className="mt-3 space-y-2">
              {searchResults.map((g) => (
                <li key={g.guestId}>
                  <button
                    type="button"
                    onClick={() => void openGuest(g.guestId)}
                    className="w-full rounded-2xl border bg-white p-3 text-start shadow-sm"
                    style={{ borderColor: "#C9A22766" }}
                  >
                    <span className="block font-semibold">
                      <SansDigits text={g.guestName} />
                      {g.vip && (
                        <span className="ms-2 text-xs font-bold" style={{ color: "#8A6D00" }}>
                          ★ {dict.vip}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm opacity-70" dir="ltr">
                      {tableSeat(g)}
                    </span>
                    <span className="mt-1 block text-sm font-semibold">
                      {g.status === "DECLINED"
                        ? dict.doorNotComing
                        : guestStatusLabel(g.status, dict)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Guest detail. */}
      {selected && (
        <section
          className="mt-6 rounded-2xl border bg-white p-6 shadow-md"
          style={{ borderColor: "#C9A22766" }}
          aria-label={dict.doorGuestDetail}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-serif text-3xl font-semibold">
              <SansDigits text={selected.guestName} />
            </p>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "#C9A22788" }}
              aria-label={dict.cancel}
            >
              ✕
            </button>
          </div>
          {selected.vip && (
            <p className="mt-2">
              <span
                className="inline-block rounded-full border px-3 py-1 text-xs font-bold"
                style={{ borderColor: "#C9A22788", color: "#8A6D00" }}
              >
                ★ {dict.vip}
              </span>
            </p>
          )}
          <p className="mt-2 text-lg" dir="ltr">
            {tableSeat(selected)}
          </p>
          {partyLine(selected) && (
            <p className="mt-1 text-sm opacity-70">
              {partyLine(selected)}
            </p>
          )}
          {selected.meal && (
            <p className="mt-1 text-sm">
              {dict.doorMeal.replace(
                "{meal}",
                mealDisplayName(mealOptions, mealOptionsAr, selected.meal, lang),
              )}
            </p>
          )}
          {accessLabel(selected) && (
            <p className="mt-1 text-sm font-semibold">
              {accessLabel(selected)}
            </p>
          )}
          <p className="mt-2 text-sm font-semibold">
            {selected.status === "DECLINED"
              ? dict.doorNotComing
              : guestStatusLabel(selected.status, dict)}
            {selected.checkedInAt
              ? ` — ${dict.enteredAt} ${formatEventTime(new Date(selected.checkedInAt), lang)}`
              : ""}
          </p>
          {!finished &&
            selected.status !== "ARRIVED" &&
            selected.status !== "DECLINED" && (
              <button
                type="button"
                onClick={() => void manualCheckIn(selected)}
                disabled={manualBusy}
                className="btn-gold mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
              >
                {manualBusy ? dict.loading : dict.checkInButton}
              </button>
            )}
        </section>
      )}

      {/* Still outside — below the fold by design, read-only. */}
      {unlocked && progress && (
        <section
          className="mt-6 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold">
              {dict.doorStillOutsideHeader.replace(
                "{count}",
                String(outsideParty),
              )}
            </h2>
            <button
              type="button"
              onClick={() => setShowStillOutside((v) => !v)}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {showStillOutside
                ? dict.stillOutsideHide
                : dict.stillOutsideShow}
            </button>
          </div>
          {showStillOutside &&
            (sortedOutside.length === 0 ? (
              <p className="mt-2 text-sm opacity-70">
                {dict.stillOutsideEmpty}
              </p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {sortedOutside.map((g) => (
                  <li key={g.guestId}>
                    <button
                      type="button"
                      onClick={() => void openGuest(g.guestId)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-2 text-start"
                    >
                      <span>
                        <strong>
                          <SansDigits text={g.guestName} />
                        </strong>
                        {g.partySize > 1 && (
                          <span className="opacity-70"> · {g.partySize}</span>
                        )}
                        <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold">
                          {guestStatusLabel(g.status, dict)}
                        </span>
                      </span>
                      <span dir="ltr" className="opacity-80">
                        {tableSeat(g)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </section>
      )}

      {/* Finished-event history: who arrived, with entry times. */}
      {finished && unlocked && arrivedList.length > 0 && (
        <section
          className="mt-6 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
        >
          <h2 className="font-serif text-xl font-semibold">
            {dict.doorArrivedList.replace(
              "{count}",
              String(
                arrivedList.reduce((sum, g) => sum + g.partySize, 0),
              ),
            )}
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {arrivedList.map((g) => (
              <li
                key={g.guestId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-2"
              >
                <span>
                  <strong>
                    <SansDigits text={g.guestName} />
                  </strong>
                  {g.partySize > 1 && (
                    <span className="opacity-70"> · {g.partySize}</span>
                  )}
                </span>
                <span className="opacity-80">
                  {g.checkedInAt
                    ? `${dict.enteredAt} ${formatEventTime(new Date(g.checkedInAt), lang)}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-8 text-center text-sm opacity-70">
        {dict.doorNoManage}
      </p>
    </main>
  );
}

/**
 * Bare-/door picker (P0-2 guard, same as /checkin): no event scope
 * yet, so no scan UI at all — pick the event first. With exactly one
 * upcoming event the choice is made for the door team.
 */
export function DoorEventPicker() {
  const { dict, lang } = useLang();
  interface DoorEventChoice {
    id: string;
    name: string;
    date: string;
    doorPinSet: boolean;
    guestCount: number;
  }
  const [events, setEvents] = useState<DoorEventChoice[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState(false);

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    setEventsError(false);
    try {
      const res = await fetch("/api/checkin/events", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list: DoorEventChoice[] = Array.isArray(data?.events)
        ? data.events
        : [];
      setEvents(list);
      if (list.length === 1) {
        window.location.replace(
          `/door?event=${encodeURIComponent(list[0].id)}`,
        );
      }
    } catch {
      setEventsError(true);
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.doorTitle}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {dict.doorCheckIn}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>
      <section
        className="mt-4 rounded-2xl border bg-white/60 p-4"
        style={{ borderColor: "#C9A22744" }}
        aria-label={dict.checkinPickEvent}
      >
        <h2 className="font-serif text-xl font-semibold">
          {dict.checkinPickEvent}
        </h2>
        <p className="mt-1 text-sm opacity-70">{dict.checkinPickEventWhy}</p>
        {eventsLoading && (
          <p className="mt-3 text-sm font-semibold">{dict.loading}</p>
        )}
        {eventsError && (
          <div className="mt-3">
            <p className="text-sm font-semibold text-red-800">
              {dict.checkinEventsFailed}
            </p>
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
                <a
                  href={`/door?event=${encodeURIComponent(ev.id)}`}
                  className="block w-full rounded-2xl border bg-white p-4 shadow-sm"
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
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-8 text-center text-sm opacity-70">
        {dict.doorNoManage}
      </p>
    </main>
  );
}
