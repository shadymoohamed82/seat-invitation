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
import { ThemeToggle, ErrorNotice, PendingSpinner, SansDigits } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import SampleBadge from "@/components/SampleBadge";
import { CrownIcon, PlateIcon } from "@/components/icons";
import {
  formatEventDate,
  formatEventTime,
  formatGuestCount,
  guestStatusLabel,
  mealDisplayName,
} from "@/lib/i18n-client";
import { isEntryCodeFormat } from "@/lib/entry-code";
import {
  dismissRejected,
  drainOutbox,
  outboxState,
  queueCheckIn,
  queueManualCheckIn,
  queueWalkIn,
  type OutboxState,
} from "@/lib/checkin-queue";
import { RushHeader, SyncReportCard, WalkInLane, type SyncReport } from "@/components/door/DoorRush";
import type { WalkinPolicy } from "@/lib/shared/door-rush";
import { newOperationId } from "@/lib/operation-id";
import { eventState } from "@/lib/types";
import { parseDoorLinkInput } from "@/lib/shared/door-route";
import { recoverHref } from "@/lib/shared/share-link";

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
  /** Living Demo (migration 020): one of the demo's labelled samples. */
  isSample: boolean;
  /**
   * Group name, when the host set one (design §3): the second
   * distinguisher when two guests share a name ("Sara from
   * Finance, or Sara from Sales?").
   */
  groupName: string | null;
}

interface StillOutsideRow {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  status: string;
  partySize: number;
  // Living Demo (migration 020): one of the demo's labelled samples.
  isSample: boolean;
  // DF-78: the server carries these on the still-outside row (see
  // src/lib/checkin.ts) so the offline detail shows the same guest
  // the online refetch would — meal, VIP, group, access flag.
  meal: string | null;
  accessRequest: "entrance" | "step-free" | null;
  vip: boolean;
  groupName: string | null;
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
  /** Living Demo (migration 020): one of the demo's labelled samples. */
  isSample: boolean;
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
  // Step 9 (item 4 + D-C3): the event's hall, or null for a
  // no-hall event (Phase 3: NULL *is* the no-hall flag). A seatless
  // event has no seat BY DESIGN, so "No seat yet" must not render
  // anywhere — not the result card, not the search rows, not the
  // guest list, not the queued detail. undefined = meta not loaded
  // yet — the copy stays then (fail safe: a scan cannot happen
  // before meta loads, since unlock waits for it).
  const [eventVenueId, setEventVenueId] = useState<string | null | undefined>(
    undefined,
  );
  // D-C3: the data-driven seat rule — no hall, no seat line at
  // all (not even a dash). undefined counts as seating (fail
  // safe, same as item 4); only an explicit null hides the line.
  // NOT the seating-off case: a hall event with seating turned
  // OFF also has no seat by design, but the meta payload carries
  // no table count — that needs a hasSeating signal in the
  // payload (API change, named future work).
  const hasSeating = eventVenueId !== null;
  const [pinSet, setPinSet] = useState(false);
  // v2.28: the meal options ride with the same public payload — the
  // door used to render the guest's stored meal raw, so an Arabic
  // door saw the English "Meat" inside Arabic copy (and vice versa
  // for a legacy Arabic option). mealDisplayName translates it.
  const [mealOptions, setMealOptions] = useState<string[]>([]);
  const [mealOptionsAr, setMealOptionsAr] = useState<string[]>([]);
  // Full-team round, Phase 2, door mode — design §1/§3: the event's
  // door rule, from the same public payload (doorMode rides with
  // the event like pickMode; 'qr' when absent — the safe default).
  // It reorders this whole view: name-list makes search primary,
  // promotes the guest list, and demotes the scan behind a
  // disclosure; QR mode is today's order plus a visible no-phone
  // link. The mode is set before `unlocked` in loadMeta, so the
  // sections below never flash the wrong order.
  const [doorMode, setDoorMode] = useState<"qr" | "name-list">("qr");
  // Wave 4 Slice 4: walk-in policy + rush mode + sync reconciliation.
  const [walkinPolicy, setWalkinPolicy] = useState<WalkinPolicy>("host-decides");
  const [rush, setRush] = useState(false);
  const [online, setOnline] = useState(true);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);
  const isNameList = doorMode === "name-list";
  // Name-list mode: the scan lives behind a disclosure (design
  // §3.5) — a guest who shows a code still gets the fast lane.
  // QR mode: the scan is the primary action, always open.
  const [scanOpen, setScanOpen] = useState(true);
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
    /** General-link guests waiting for the host's approval (C#10) —
     * visible as pending, never counted in arrived/expected. */
    pendingApproval: StillOutsideRow[];
    arrivedRecent?: number;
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
  // L-09 (ported from the retired /checkin runtime, W3-01): between
  // the tap and the live viewfinder the door shows "Opening
  // camera…", never a blank frame; clears on mount or failure.
  const [cameraOpening, setCameraOpening] = useState(false);
  // Search + guest detail.
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchResults, setSearchResults] = useState<DoorGuest[]>([]);
  const [selected, setSelected] = useState<DoorGuest | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  // Two-tap manual check-in (design §3.4): tap 1 arms the button
  // — which NAMES the guest ("Check in Sara?") — tap 2 confirms.
  // A fat-finger tap on the wrong "Sara" must never check the wrong
  // person in. hostConfirmed arms the host-confirmed variant
  // (design §4 step 5): the host confirmed this guest by phone.
  const [manualArm, setManualArm] = useState<{
    guestId: string;
    hostConfirmed: boolean;
  } | null>(null);
  // The QR mode's no-phone link scrolls to the search box and
  // focuses it (design §3/§4): the escape hatch must be findable
  // in 2 seconds by a door person who has never seen the page.
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  // Offline outbox — full state, never just a count: pending /
  // failed / rejected are different nights for the operator.
  const [outbox, setOutbox] = useState<OutboxState | null>(null);
  const pending = (outbox?.pending ?? 0) + (outbox?.failed ?? 0);
  // A manual check-in queued offline (design §4, offline note):
  // the guest's name + table, shown on the result card as "Queued"
  // until the outbox drains. (Scans queue by code — queuedCode
  // below; manual entries carry a guest id, never a code.)
  const [queuedGuest, setQueuedGuest] = useState<{
    guestName: string;
    tableLabel: string | null;
    seatLabel: string | null;
    /** Living Demo (migration 020): one of the demo's labelled samples. */
    isSample: boolean;
  } | null>(null);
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
    setOutbox(outboxState());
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
        pendingApproval: data.pendingApproval ?? [],
        arrivedRecent: data.arrivedRecent ?? 0,
      });
    } catch {
      // Offline — the numbers stay stale, the scan still works.
    }
  }, [eventId, pin]);

  const sync = useCallback(async () => {
    try {
      const res = await drainOutbox();
      if (res.accepted + res.duplicates + res.rejected > 0) {
        setSyncReport({ accepted: res.accepted, duplicates: res.duplicates, rejected: res.rejected, conflicts: res.conflicts });
      }
      if (res.accepted > 0 || res.rejected > 0 || res.duplicates > 0) {
        void refreshStillOutside();
      }
    } catch {
      // Still offline — the queue stays (marked failed) and drains
      // on the next try. Nothing is deleted without a server ack.
    } finally {
      refreshPending();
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
          pendingApproval: data.pendingApproval ?? [],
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
      setEventVenueId(data.event.venueId as string | null | undefined);
      setMealOptions(Array.isArray(data.event.mealOptions) ? data.event.mealOptions : []);
      setMealOptionsAr(Array.isArray(data.event.mealOptionsAr) ? data.event.mealOptionsAr : []);
      // Door mode, BEFORE unlocked (see the state comment): the
      // view never flashes the wrong order. Name-list opens with
      // the guest list expanded and the scan behind its disclosure;
      // QR mode opens with the scan primary, as today.
      const mode = data.event.doorMode === "name-list" ? "name-list" : "qr";
      setDoorMode(mode);
      setWalkinPolicy(
        data.event.walkinPolicy === "door-admits" || data.event.walkinPolicy === "closed"
          ? data.event.walkinPolicy : "host-decides",
      );
      setScanOpen(mode !== "name-list");
      setShowStillOutside(mode === "name-list");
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

  // Name-list mode (design §3.2): results appear as the door types
  // (2+ characters, debounced) — the door is looking a person up,
  // not re-typing every name. QR mode keeps the explicit search
  // button: the scan is the primary path there, and an auto-search
  // would fire on every code-shaped keystroke. The timer is cleaned
  // up on every keystroke and on unmount.
  useEffect(() => {
    if (!isNameList || !unlocked || finished) return;
    const q = query.trim();
    if (q.length < 2) {
      if (q.length === 0) {
        setSearchResults([]);
        setSearched(false);
      }
      return;
    }
    const id = window.setTimeout(() => void searchGuests(), 300);
    return () => window.clearTimeout(id);
    // searchGuests is re-created every render and reads `query` from
    // its own closure — the effect re-runs on every query change, so
    // the fired call always carries the query that scheduled it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, isNameList, unlocked, finished]);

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
      // Living Demo: the lookup failed, so the flag is unknown —
      // false, never guessed. The still-outside row carries it when
      // the lookup succeeds below.
      isSample: false,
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
        isSample: g.isSample,
      };
    } catch {
      return fallback;
    }
  }

  /**
   * Submit a code — from the camera scan (via 'qr') or typed by hand
   * (via 'typed-code'). The method rides with the entry (design §5):
   * a typed code queued offline is still a typed code when it syncs,
   * never a scan. A timeout is NOT offline — the request may have
   * landed server-side, so it must never be queued for a second
   * attempt; a real network failure still queues, as before.
   */
  async function submitCode(rawCode: string, via: "qr" | "typed-code" = "typed-code") {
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
    setQueuedGuest(null);
    try {
      const res = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: newOperationId(),
          code: clean,
          method: via,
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
          if (data.code === "CONFLICT") {
            setNotice({
              title: dict.conflictTitle,
              reason: dict.conflictWhy,
              action: dict.conflictNext,
            });
            return;
          }
          // C#10: an unapproved general-link guest is refused with
          // their own message — "waiting for host approval", not
          // the no-booking message. The code rides in the unified
          // { error, code } shape.
          if (data.code === "NOT_APPROVED") {
            setNotice({
              title: dict.waitingApprovalTitle,
              reason: dict.waitingApprovalWhy,
              action: dict.waitingApprovalNext,
            });
            return;
          }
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
      queueCheckIn(clean, "door", eventId, pin || undefined, via);
      refreshPending();
      setQueuedCode(clean);
      void sync();
    } finally {
      setBusy(false);
    }
  }

  /**
   * DF-78 — the offline local guest. The still-outside list is
   * already on this device (3 s poll while online), and its rows
   * now carry everything the detail shows (meal, VIP, group,
   * access flag — see StillOutsideRow). A still-outside guest is
   * still outside, so checkedInAt is null by construction.
   */
  function doorGuestFromRow(row: StillOutsideRow): DoorGuest {
    return {
      guestId: row.guestId,
      guestName: row.guestName,
      tableLabel: row.tableLabel,
      seatLabel: row.seatLabel,
      partySize: row.partySize,
      status: row.status,
      meal: row.meal,
      accessRequest: row.accessRequest,
      vip: row.vip,
      checkedInAt: null,
      groupName: row.groupName,
      isSample: row.isSample,
    };
  }

  /** Find a guest in state already on this device — no network. */
  function findLocalGuest(guestId: string): DoorGuest | null {
    const row = (progress?.list ?? []).find((g) => g.guestId === guestId);
    if (row) return doorGuestFromRow(row);
    const searched = searchResults.find((g) => g.guestId === guestId);
    if (searched) return searched;
    return arrivedList.find((g) => g.guestId === guestId) ?? null;
  }

  /**
   * DF-78 — offline search filters the already-fetched
   * still-outside list by name, no network fetch. An entry code
   * cannot match offline by design: codes never travel to (or rest
   * on) the door device, so a code query finds nothing locally —
   * the typed-code box is the offline route for codes.
   */
  function searchLocal(q: string): DoorGuest[] {
    const needle = q.trim().toLocaleLowerCase();
    if (!needle) return [];
    return (progress?.list ?? [])
      .filter((g) => g.guestName.toLocaleLowerCase().includes(needle))
      .map(doorGuestFromRow);
  }

  async function searchGuests() {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearched(true);
    setSelected(null);
    // DF-78: offline, search the local list directly — no fetch to
    // fail, the results appear as fast as typing them.
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSearchResults(searchLocal(q));
      setSearching(false);
      return;
    }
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
      // The network failed (flaky venue Wi-Fi, not just navigator
      // offline): the local list may still answer the name. Only
      // when it cannot do we show the offline notice, as today.
      const local = searchLocal(q);
      if (local.length > 0) {
        setSearchResults(local);
      } else {
        setNotice({
          title: dict.offlineTitle,
          reason: dict.offlineWhy,
          action: dict.offlineNext,
        });
      }
    } finally {
      setSearching(false);
    }
  }

  async function openGuest(guestId: string) {
    // A new guest disarms any two-tap confirm from the last one —
    // the armed button names its guest, and must never survive a
    // switch to a different "Sara".
    setManualArm(null);
    // DF-78: offline, the refetch below fails and "the detail stays
    // closed" — and the manual check-in behind it is unreachable.
    // The still-outside list already holds this guest, so open the
    // detail from local state instead of refetching. Online the
    // refetch still runs, exactly as today.
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const local = findLocalGuest(guestId);
      if (local) {
        setSelected(local);
        return;
      }
      // Not in any local list (e.g. an arrived guest): there is
      // nothing to open offline — fall through to the fetch, which
      // fails and leaves the detail closed, as today.
    }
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
      // The network failed after the online check (flaky Wi-Fi):
      // fall back to the local row instead of leaving the detail
      // closed. Without a local row there is nothing to open.
      const local = findLocalGuest(guestId);
      if (local) setSelected(local);
    }
  }

  /**
   * Manual check-in from guest detail — same idempotent endpoint
   * semantics as a scan, so a double tap cannot double-count.
   *
   * Two-tap (design §3.4) is enforced by the button, not here: the
   * caller arms first ("Check in Sara?") and only the armed tap
   * reaches this function. hostConfirmed (design §4 step 5) records
   * the entry as 'manual-host-confirmed': the door called the host,
   * who confirmed the guest by phone.
   *
   * Offline (design §4, offline note — the build-order gate): a
   * manual check-in attempted with no connection queues a guest-id
   * entry in the outbox (never the code) and shows "Queued", exactly
   * like a scan. A timeout is NOT offline — the request may have
   * landed, so it gets the retry notice and is never queued.
   */
  async function manualCheckIn(
    guest: DoorGuest,
    opts?: { hostConfirmed?: boolean },
  ) {
    if (manualBusy || finished) return;
    const hostConfirmed = opts?.hostConfirmed ?? false;
    setManualBusy(true);
    setManualArm(null);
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
          ...(hostConfirmed ? { hostConfirmed: true } : {}),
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
        if (res.status === 409 && data.code === "CONFLICT") {
          setNotice({
            title: dict.conflictTitle,
            reason: dict.conflictWhy,
            action: dict.conflictNext,
          });
          return;
        }
        if (res.status === 409 && data.code === "NOT_APPROVED") {
          // C#10: the manual name-list path refuses an unapproved
          // guest with the same "waiting for host approval" the
          // scan path shows — the host called them by name, so the
          // refusal must name the reason, not the booking.
          setNotice({
            title: dict.waitingApprovalTitle,
            reason: dict.waitingApprovalWhy,
            action: dict.waitingApprovalNext,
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
      setQueuedGuest(null);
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
        isSample: guest.isSample,
      });
      void refreshStillOutside();
    } catch {
      // Offline or unreachable: queue the guest id (never the code)
      // and show "Queued" for this guest — the outbox drains when
      // connectivity returns, with the same operation-id idempotency
      // as a scan, so a later retry cannot double-count.
      queueManualCheckIn(guest.guestId, {
        deviceLabel: "door",
        eventId,
        pin: pin || undefined,
        hostConfirmed,
      });
      refreshPending();
      setQueuedGuest({
        guestName: guest.guestName,
        tableLabel: guest.tableLabel,
        seatLabel: guest.seatLabel,
        isSample: guest.isSample,
      });
      setResult(null);
      void sync();
    } finally {
      setManualBusy(false);
    }
  }

  // Progress in party-size semantics (§d.2): arrived = checked-in
  // party size, expected = approved, not declined, party size. The
  // still-outside API returns arrived in the same party-size terms
  // (Step 3, C#10-O3 — expected − still outside, in people), so
  // this derivation and the API agree in every state.
  const outsideParty = (progress?.list ?? []).reduce(
    (sum, g) => sum + g.partySize,
    0,
  );
  const expected = progress?.expected ?? 0;
  const arrivedParty = Math.max(0, expected - outsideParty);
  const pct = expected > 0 ? Math.round((arrivedParty / expected) * 100) : 0;
  // Name-list mode (design §3.2/§3.3): the door is looking a person
  // up, not calling tables out — rows sort by NAME, A–Z,
  // locale-aware (Arabic names sort correctly in the Arabic UI).
  // QR mode keeps today's table order: the scan is faster than the
  // list there, and the list is a table-ordered fallback.
  const nameCollator = (a: string, b: string) =>
    a.localeCompare(b, lang === "ar" ? "ar" : "en");
  const sortedResults = isNameList
    ? [...searchResults].sort((a, b) => nameCollator(a.guestName, b.guestName))
    : searchResults;
  const sortedOutside = [...(progress?.list ?? [])].sort((a, b) => {
    if (isNameList) return nameCollator(a.guestName, b.guestName);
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
  }): string | null {
    // D-C3: no seating, no seat line at all — null, not "No seat
    // yet". Callers render nothing for null (never a dash).
    if (!hasSeating) return null;
    if (!g.tableLabel) return dict.stillOutsideNoTable;
    return g.seatLabel ? `${g.tableLabel} · ${g.seatLabel}` : g.tableLabel;
  }

  // D-C3: the selected guest's seat line, computed once — the
  // detail block below is a JSX constant, not a function, so the
  // call sites share this instead of calling tableSeat twice.
  const selectedSeat = selected ? tableSeat(selected) : null;

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  async function recordWalkInAtDoor(name: string, partySize: number): Promise<string> {
    try {
      const res = await fetch("/api/checkin/walkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: newOperationId(), eventId, name, partySize,
          scannedAt: new Date().toISOString(), ...(pin ? { pin } : {}),
        }),
      });
      if (res.status === 409) return dict.conflictWhy;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const w = await res.json();
      void refreshStillOutside();
      if (w.outcome === "admitted") return dict.rushWalkInAdmitted;
      if (w.outcome === "closed") return dict.rushWalkInClosed;
      return w.reason === "capacity" ? dict.rushWalkInCapacity : dict.rushWalkInPending;
    } catch {
      queueWalkIn(name, partySize, eventId, pin || undefined);
      refreshPending();
      return dict.rushWalkInQueued;
    }
  }

  const rushBlock = unlocked && !finished ? (
    <>
      <RushHeader insideNow={arrivedParty} last10={progress?.arrivedRecent ?? 0}
        queued={pending} online={online} rush={rush}
        onToggleRush={() => setRush((r) => !r)} />
      {syncReport && <SyncReportCard report={syncReport} />}
      <WalkInLane policy={walkinPolicy} onRecord={recordWalkInAtDoor} />
    </>
  ) : null;

  const scanBlock = (
    <>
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
                {/* D-C2: one label for one action — the same
                    "Scan with camera" as /checkin (dict.scanCamera).
                    "Scan QR" was jargon for the same button. */}
                {dict.scanCamera}
              </button>
            ) : null}
            {cameraOpening && !cameraOn && (
              <p className="mt-3 text-sm font-semibold" role="status">
                {dict.cameraOpening}
              </p>
            )}
            {cameraOn && (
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
        </>
      )}
    </>
  );

  const typeCodeBlock = (
    <>
      {unlocked && !finished && (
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
              {busy ? dict.pendingCheckingIn : dict.doorGo}
            </button>
            {!busy && !code.trim() && (
              <p className="mt-2 text-center text-sm opacity-70">
                {dict.enterCodeFirst}
              </p>
            )}
            {/* No-phone escape hatch (design §3/§4): in QR mode the
                phoneless guest is the most likely night-of failure,
                so the manual path is a visible link, not a buried
                feature — one tap scrolls to the search box and
                focuses it. In name-list mode the search IS the
                primary path, so no link is needed. */}
            {!isNameList && (
              <button
                type="button"
                onClick={() => {
                  searchInputRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                  });
                  searchInputRef.current?.focus();
                }}
                className="mt-3 w-full text-center text-sm font-semibold underline"
              >
                {dict.doorNoPhone}
              </button>
            )}
          </section>
      )}
    </>
  );

  const noticeBlock = (
    <>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={() => setNotice(null)}
        />
      )}
    </>
  );

  const resultBlock = (
    <>
      {/* Last-scan result — sticky under the scan. Also the home of
          the queued cards: a queued scan (by code) or a queued
          manual check-in (by guest name) both say "Queued", never a
          silent success. Step 8 (F P8): the result is a LIVE card
          (the dark night surface, gold hairline) — the door team
          reads it at arm's length in a loud, dark hall. */}
      {(result || queuedCode || queuedGuest) && (
        <section className="card-live rise sticky top-2 z-10 mt-6 p-6 text-center">
          {queuedCode ? (
            <>
              <p className="font-serif text-2xl font-semibold" dir="ltr">
                {queuedCode}
              </p>
              <p className="mt-2 text-sm font-semibold text-amber-800">
                {dict.doorQueued}
              </p>
            </>
          ) : queuedGuest ? (
            <>
              <p className="font-serif text-2xl font-semibold">
                <SansDigits text={queuedGuest.guestName} />
              </p>
              {/* Living Demo (D-LD2): the badge travels with the
                  guest — even onto the queued card. */}
              {queuedGuest.isSample && (
                <p className="mt-2">
                  <SampleBadge className="" />
                </p>
              )}
              {/* D-C3: no seat line at all when the event has no
                  seating — the queued card shows the name + the
                  "Queued" line only. On a seated event the guest
                  without a table keeps "No seat yet". */}
              {hasSeating && (
                <p className="mt-2 text-lg" dir="ltr">
                  {queuedGuest.tableLabel
                    ? queuedGuest.seatLabel
                      ? `${queuedGuest.tableLabel} · ${queuedGuest.seatLabel}`
                      : queuedGuest.tableLabel
                    : dict.stillOutsideNoTable}
                </p>
              )}
              <p className="mt-2 text-sm font-semibold text-amber-800">
                {dict.doorQueued}
              </p>
            </>
          ) : result ? (
            <>
              {/* Step 8 (F P8): the success moment, rebuilt on the
                  entry card's hierarchy — big serif welcome, TABLE +
                  SEAT as hero numbers, meal line, gold throughout
                  (VIP = crown + gold). Same data, same sticky
                  position, same offline/queued behaviour; the green
                  "success" line is gone — this product's success
                  colour is gold. */}
              {result.alreadyEntered && (
                <p className="eyebrow" style={{ color: "#C9A227" }}>
                  {dict.alreadyEntered}
                </p>
              )}
              <p className="font-serif mt-2 text-4xl font-semibold leading-tight">
                <SansDigits
                  text={dict.doorWelcome.replace(
                    "{name}",
                    result.guestName.split(" ")[0],
                  )}
                />
              </p>
              {/* Living Demo (D-LD2): the badge travels with the
                  guest into the result card. */}
              {result.isSample && (
                <p className="mt-2">
                  <SampleBadge className="" />
                </p>
              )}
              {result.vip && (
                <p
                  className="mt-2 flex items-center justify-center gap-1.5 text-sm font-bold"
                  style={{ color: "#C9A227" }}
                >
                  <CrownIcon className="h-5 w-5" />
                  {dict.vip}
                </p>
              )}
              {result.tableLabel ? (
                <div className="mt-4 flex items-end justify-center gap-8">
                  <span className="text-center">
                    <span className="block text-[11px] font-bold uppercase tracking-[0.25em] opacity-60">
                      {dict.table}
                    </span>
                    <span
                      className="block font-sans text-5xl font-bold leading-tight tabular-nums"
                      dir="ltr"
                    >
                      {result.tableLabel}
                    </span>
                  </span>
                  {result.seatLabel && (
                    <span className="text-center">
                      <span className="block text-[11px] font-bold uppercase tracking-[0.25em] opacity-60">
                        {dict.seat}
                      </span>
                      <span
                        className="block font-sans text-5xl font-bold leading-tight tabular-nums"
                        dir="ltr"
                      >
                        {result.seatLabel}
                      </span>
                    </span>
                  )}
                </div>
              ) : // D-C3 (extends item 4): no hall, no seat line —
              // hasSeating is the unified rule now (null venueId =
              // no seats by design). A hall event whose guest has
              // no table keeps the line: that guest really has no
              // seat yet (host-assigned, never seated), and the door
              // team must see it. Meta unknown (undefined) keeps
              // the line too — fail safe, never silent.
              !hasSeating ? null : (
                <p className="mt-2 text-lg">{dict.stillOutsideNoTable}</p>
              )}
              {partyLine(result) && (
                <p className="mt-2 text-sm opacity-70">{partyLine(result)}</p>
              )}
              {result.meal && (
                <p className="mt-2 flex items-center justify-center gap-1.5 text-sm">
                  <PlateIcon className="h-4 w-4" />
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
              <p
                className="mt-3 text-lg font-bold"
                style={{ color: "#C9A227" }}
              >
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
    </>
  );

  const searchBlock = (
    <>
      {/* Search by name or entry code. In name-list mode this is the
          primary action (design §3.2): the placeholder names the job,
          results appear as the door types, and rows sort A–Z. */}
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
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void searchGuests();
              }}
              placeholder={isNameList ? dict.doorSearchNamePlaceholder : dict.doorSearchPlaceholder}
              autoComplete="off"
              className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-lg"
              style={{ borderColor: "#C9A22766" }}
            />
          </label>
          <button
            type="button"
            onClick={() => void searchGuests()}
            disabled={searching || !query.trim()}
            aria-busy={searching}
            className={`btn-gold mt-3 w-full rounded-full px-6 py-3 text-sm font-bold ${searching ? "btn-shimmer" : "disabled:opacity-50"}`}
          >
            {searching ? (
              <span className="inline-flex items-center justify-center gap-2">
                <PendingSpinner />
                {dict.pendingSearchingGuests}
              </span>
            ) : (
              dict.doorSearchLabel
            )}
          </button>
          {/* F-3 (§2c): a disabled button says why — the door team
              never has to guess what is missing. Shown only while
              the button is disabled for an empty search, never
              while it is busy searching. */}
          {!searching && !query.trim() && (
            <p className="mt-2 text-sm opacity-80">{dict.doorSearchNeed}</p>
          )}
          {searched && !searching && searchResults.length === 0 && (
            <p className="mt-3 text-sm font-semibold">
              {dict.doorSearchNoResults}
            </p>
          )}
          {searchResults.length > 0 && (
            <ul className="mt-3 space-y-2">
              {sortedResults.map((g) => {
                // D-C3: the seat line — null when the event has no
                // seating; the party size stands alone then, never
                // after a dangling "·".
                const seat = tableSeat(g);
                const seatLine =
                  seat && g.partySize > 1
                    ? `${seat} · ${g.partySize}`
                    : (seat ?? (g.partySize > 1 ? String(g.partySize) : null));
                return (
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
                      {/* Living Demo (D-LD2): a sample in the search
                          results is labelled like every other row. */}
                      {g.isSample && <SampleBadge />}
                      {g.groupName && (
                        <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: "#C9A22766" }}>
                          {g.groupName}
                        </span>
                      )}
                    </span>
                    {seatLine && (
                      <span className="mt-1 block text-sm opacity-70" dir="ltr">
                        {seatLine}
                      </span>
                    )}
                    <span className="mt-1 block text-sm font-semibold">
                      {g.status === "DECLINED"
                        ? dict.doorNotComing
                        : guestStatusLabel(g.status, dict)}
                    </span>
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );

  const detailBlock = (
    <>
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
          {/* Living Demo (D-LD2): the detail carries the badge too. */}
          {selected.isSample && (
            <p className="mt-2">
              <SampleBadge className="" />
            </p>
          )}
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
          {selected.groupName && (
            <p className="mt-2">
              <span
                className="inline-block rounded-full border px-3 py-1 text-xs font-semibold"
                style={{ borderColor: "#C9A22766" }}
              >
                {selected.groupName}
              </span>
            </p>
          )}
          {/* D-C3: no seat line at all when the event has no
              seating — selectedSeat is null then, never "No seat
              yet". */}
          {selectedSeat && (
            <p className="mt-2 text-lg" dir="ltr">
              {selectedSeat}
            </p>
          )}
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
          {/* Read-aloud cross-check (design §3.4): the door reads the
              table + seat aloud and the guest confirms or corrects —
              the last cheap check before the tap, and what stops a
              wrong-"Sara" check-in alongside the two-tap below. */}
          {!finished &&
            selected.status !== "ARRIVED" &&
            selected.status !== "DECLINED" &&
            selected.tableLabel && (
              <p className="mt-2 text-sm font-semibold">
                {dict.doorReadAloud.replace("{tableseat}", selectedSeat ?? "")}
              </p>
            )}
          {/* Two-tap manual check-in (design §3.4): tap 1 arms the
              button — which NAMES the guest — tap 2 confirms. A
              DECLINED guest shows "Not coming" with NO button (the
              server refuses them too, 409 NOT_CONFIRMED), and an
              ARRIVED guest shows their entry time with no button. */}
          {!finished &&
            selected.status !== "ARRIVED" &&
            selected.status !== "DECLINED" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      manualArm?.guestId === selected.guestId &&
                      !manualArm.hostConfirmed
                    ) {
                      void manualCheckIn(selected);
                    } else {
                      setManualArm({ guestId: selected.guestId, hostConfirmed: false });
                    }
                  }}
                  disabled={manualBusy}
                  className="btn-gold mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
                >
                  {manualBusy
                    ? dict.pendingCheckingIn
                    : manualArm?.guestId === selected.guestId && !manualArm.hostConfirmed
                      ? dict.doorCheckInConfirm.replace(
                          "{name}",
                          selected.guestName.split(" ")[0],
                        )
                      : dict.checkInButton}
                </button>
                {/* Host-confirmed (design §4 step 5): the door could
                    not verify this guest alone and called the host,
                    who confirmed them by phone. Same two-tap, but the
                    entry is recorded as 'manual-host-confirmed' so
                    the host sees afterwards which entries were their
                    call. Never a bypass: the same booking + finished
                    guards apply. */}
                <button
                  type="button"
                  onClick={() => {
                    if (
                      manualArm?.guestId === selected.guestId &&
                      manualArm.hostConfirmed
                    ) {
                      void manualCheckIn(selected, { hostConfirmed: true });
                    } else {
                      setManualArm({ guestId: selected.guestId, hostConfirmed: true });
                    }
                  }}
                  disabled={manualBusy}
                  className="mt-3 w-full rounded-full border px-6 py-3 text-sm font-semibold disabled:opacity-50"
                  style={{ borderColor: "#C9A22788" }}
                >
                  {manualBusy
                    ? dict.pendingCheckingIn
                    : manualArm?.guestId === selected.guestId && manualArm.hostConfirmed
                      ? dict.doorHostConfirmedCheckIn.replace(
                          "{name}",
                          selected.guestName.split(" ")[0],
                        )
                      : dict.doorHostConfirmed}
                </button>
              </>
            )}
        </section>
      )}
    </>
  );

  const listBlock = (
    <>
      {/* Still outside — below the fold by design, read-only. In
          name-list mode this IS the door's working surface (design
          §3.3): the header names it the guest list, and loadMeta
          opens it expanded; in QR mode it stays collapsed below the
          fold, as today — the scan is faster than the list there. */}
      {unlocked && progress && (
        <section
          className="mt-6 rounded-2xl border bg-white/60 p-4"
          style={{ borderColor: "#C9A22744" }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold">
              {isNameList
                ? dict.doorGuestListHeader.replace("{n}", String(outsideParty))
                : dict.doorStillOutsideHeader.replace(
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
                {sortedOutside.map((g) => {
                  // D-C3: the seat line — null when the event has
                  // no seating, and the row shows no seat span.
                  const seat = tableSeat(g);
                  return (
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
                        {/* Living Demo (D-LD2): every sample row in
                            the still-outside list is labelled. */}
                        {g.isSample && <SampleBadge />}
                      </span>
                      {seat && (
                        <span dir="ltr" className="opacity-80">
                          {seat}
                        </span>
                      )}
                    </button>
                  </li>
                  );
                })}
              </ul>
            ))}
          {/* C#10 — waiting for host approval: general-link guests
              the host has not approved yet. They are VISIBLE here
              (never hidden) and NOT counted in arrived/expected
              above — the door refuses them, and the host approves
              them from the dashboard. Plain rows, not buttons: there
              is no check-in to open for them. */}
          {(progress?.pendingApproval ?? []).length > 0 && (
            <div className="mt-4 border-t pt-3" style={{ borderColor: "#C9A22744" }}>
              <h3 className="font-serif text-lg font-semibold">
                {dict.waitingApproval}
              </h3>
              <ul className="mt-2 space-y-1 text-sm">
                {[...(progress?.pendingApproval ?? [])]
                  .sort((a, b) => nameCollator(a.guestName, b.guestName))
                  .map((g) => (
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
    </>
  );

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
        <DelayedLoading>
          <SkeletonRows rows={2} label={dict.doorLoadingGuests} className="mt-4" />
        </DelayedLoading>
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

      {/* Mode-aware intro (audit D2/D3, ported from the retired
          /checkin runtime): name-list doors are told to search by
          name, QR doors to scan — never QR copy on a name-list
          night. Only after meta resolves, so first paint stays
          the honest loading state above. */}
      {eventName && !metaLoading && (
        <p className="mt-3 text-sm opacity-80">
          {isNameList ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}{" "}
          {isNameList ? dict.checkInHowToNameList : dict.checkInHowTo}
        </p>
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
            {pinBusy ? dict.pendingCheckingIn : dict.doorGo}
          </button>
        </section>
      )}

      {/* Step 8 (F P8): the progress card is a LIVE card — the dark
          night surface with the night headline ("Arrived X /
          Expected Y — Z%"), not a white admin box. The bar track is
          translucent ivory so it reads on the dark surface. */}
      {unlocked && progress && (
        <section className="card-live mt-4 p-4" aria-label={dict.doorTitle}>
          {/* R13c: the percentage is its own headline unit — the
              old single line ("Arrived 1 / Expected 9 — 11%")
              stranded "11%" alone at 390px. The counts ride as the
              caption line under it, so the % can never dangle. */}
          <p className="font-serif text-3xl font-semibold">
            <span dir="ltr">
              {dict.doorProgressPct.replace("{pct}", String(pct))}
            </span>
          </p>
          <p className="mt-1 text-sm opacity-70">
            {dict.doorProgressCount
              .replace("{arrived}", String(arrivedParty))
              .replace("{expected}", String(expected))}
          </p>
          <div
            className="mt-3 h-3 w-full overflow-hidden rounded-full"
            style={{ background: "rgb(245 238 221 / 0.22)" }}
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

      {outbox && outbox.total > 0 && (
        <section
          className="mt-4 rounded-2xl border-2 p-4"
          // Pinned colours: this is an operational warning and must
          // stay readable in venue light AND dark mode — the theme
          // layer overrides amber utilities in dark mode.
          style={{ backgroundColor: "#FFFBEB", color: "#451A03", borderColor: "#D97706" }}
          role={outbox.rejected > 0 || outbox.persistFailed ? "alert" : "status"}
          aria-label={dict.doorSyncTitle}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold">{dict.doorSyncTitle}</h2>
            <button
              type="button"
              onClick={sync}
              className="shrink-0 rounded-full border border-amber-500 px-4 py-2 text-sm font-bold"
            >
              {dict.syncNow}
            </button>
          </div>
          <ul className="mt-2 space-y-1 text-sm font-semibold">
            {outbox.pending > 0 && (
              <li>{dict.doorSyncPending.replace("{n}", String(outbox.pending))}</li>
            )}
            {outbox.failed > 0 && (
              <li>{dict.doorSyncFailed.replace("{n}", String(outbox.failed))}</li>
            )}
            {outbox.rejected > 0 && (
              <li>{dict.doorSyncRejected.replace("{n}", String(outbox.rejected))}</li>
            )}
          </ul>
          {outbox.overCapacity && (
            <p className="mt-2 text-sm font-bold">{dict.doorSyncOverCapacity}</p>
          )}
          {outbox.persistFailed && (
            <p className="mt-2 text-sm font-bold">{dict.doorSyncPersistFailed}</p>
          )}
          {outbox.rejectedEntries.length > 0 && (
            <>
              <ul className="mt-2 space-y-1 text-sm">
                {outbox.rejectedEntries.map((entry) => (
                  <li key={entry.operationId}>
                    <span dir="ltr">
                      {entry.walkin
                        ? dict.doorSyncWalkInEntry.replace("{name}", entry.walkin.name)
                        : (entry.code ?? dict.doorSyncManualEntry)}
                    </span>
                    {entry.lastError ? <> — <span dir="ltr">{entry.lastError}</span></> : null}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  dismissRejected();
                  refreshPending();
                }}
                className="mt-3 rounded-full border border-amber-500 px-4 py-2 text-sm font-bold"
              >
                {dict.doorSyncDismissRejected}
              </button>
            </>
          )}
        </section>
      )}

      {finished && unlocked && (
        <p className="mt-4 rounded-2xl border bg-white/60 p-4 text-sm font-semibold" style={{ borderColor: "#C9A22744" }}>
          {dict.doorFinishedTitle} — {dict.doorFinishedWhy}
        </p>
      )}

      {/* Door-mode order (design §3): QR mode runs scan → typed
          code → result → search → detail → guest list, exactly as
          today. Name-list mode runs search → guest list → detail →
          scan (behind a disclosure) → result. The blocks are the
          SAME sections in both orders — one mode, two surfaces, no
          drift between them. Each block keeps its own guard
          (unlocked / finished / selected), so this composition only
          orders them; it never decides visibility. */}
      {rushBlock}
      {isNameList ? (
        <>
          {searchBlock}
          {listBlock}
          {detailBlock}
          {unlocked && !finished && !scanOpen && (
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="mt-6 w-full rounded-full border px-6 py-3.5 text-sm font-bold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.doorScanInstead}
            </button>
          )}
          {unlocked && !finished && scanOpen && (
            <>
              {scanBlock}
              {typeCodeBlock}
            </>
          )}
          {noticeBlock}
          {resultBlock}
        </>
      ) : (
        <>
          {scanBlock}
          {typeCodeBlock}
          {noticeBlock}
          {resultBlock}
          {searchBlock}
          {detailBlock}
          {listBlock}
        </>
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
                  {/* Living Demo (D-LD2): the finished-event history
                      labels a sample that checked in. */}
                  {g.isSample && <SampleBadge />}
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
      {/* R2-6: a guest at the door who lost their link recovers it
          with this event's phone context — quiet, below the work. */}
      <p className="mt-2 text-center text-sm">
        <a href={recoverHref(eventId)} className="font-semibold underline">
          {dict.landingLostLink}
        </a>
      </p>
    </main>
  );
}

/**
 * Bare /door (atlas W3-01): no event scope, so no scan UI and no
 * public enumeration. The door team pastes the link the host sent
 * (or its event code); a signed-in host/deputy may instead pick one
 * of THEIR OWN events (`mine` from the scoped API — the demo is
 * never listed and nothing is ever auto-selected, so a wrong
 * bookmark can never scan guests into the wrong night). First paint
 * is the honest loading state: eventsLoading starts true, so the
 * page never flashes a false empty state before it has resolved.
 */
export function DoorEventPicker() {
  const { dict, lang } = useLang();
  interface DoorEventChoice {
    id: string;
    name: string;
    date: string;
    doorPinSet: boolean;
    guestCount: number;
    mine?: boolean;
  }
  const [events, setEvents] = useState<DoorEventChoice[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [linkInvalid, setLinkInvalid] = useState(false);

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
      // Only the signed-in host's own events are offered. The demo
      // rides the scoped list for other surfaces; the bare door
      // never lists it and never auto-selects anything.
      setEvents(list.filter((ev) => ev.mine === true));
    } catch {
      setEventsError(true);
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  function openPastedLink() {
    const eventId = parseDoorLinkInput(linkInput);
    if (!eventId) {
      setLinkInvalid(true);
      return;
    }
    window.location.assign(`/door?event=${encodeURIComponent(eventId)}`);
  }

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
        <p className="mt-1 text-sm opacity-70">{dict.doorBareWhy}</p>
        <label className="mt-4 block">
          <span className="text-sm font-semibold">
            {dict.doorBareLinkLabel}
          </span>
          <input
            value={linkInput}
            onChange={(e) => {
              setLinkInput(e.target.value);
              setLinkInvalid(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") openPastedLink();
            }}
            dir="ltr"
            autoComplete="off"
            className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
            style={{ borderColor: "#C9A22766" }}
          />
        </label>
        {linkInvalid && (
          <p className="mt-2 text-sm font-semibold text-red-800" role="alert">
            {dict.doorBareInvalid}
          </p>
        )}
        <button
          type="button"
          onClick={openPastedLink}
          disabled={!linkInput.trim()}
          className="btn-gold mt-3 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
        >
          {dict.doorBareOpen}
        </button>
        {eventsLoading && (
          <DelayedLoading>
            <SkeletonRows rows={3} label={dict.doorLoadingGuests} className="mt-4" />
          </DelayedLoading>
        )}
        {eventsError && (
          <div className="mt-4">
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
        {!eventsLoading && !eventsError && events.length > 0 && (
          <>
            <h3 className="mt-5 font-serif text-lg font-semibold">
              {dict.doorBareOwnEvents}
            </h3>
            <ul className="mt-2 space-y-2">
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
          </>
        )}
        {!eventsLoading && events.length === 0 && (
          <p className="mt-4 text-sm">
            <a href="/home" className="font-semibold underline">
              {dict.doorBareSignIn}
            </a>
          </p>
        )}
      </section>
      <p className="mt-8 text-center text-sm opacity-70">
        {dict.doorNoManage}
      </p>
      {/* R2-6: a guest at the door who lost their link recovers it
          with this event's phone context — quiet, below the work. */}
      <p className="mt-2 text-center text-sm">
        <a href="/invite/recover" className="font-semibold underline">
          {dict.landingLostLink}
        </a>
      </p>
    </main>
  );
}
