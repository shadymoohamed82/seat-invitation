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
 * device per night, kept in memory only — never displayed, never stored).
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
 *
 * Row 6 (feature boundaries): this composer owns the door state and
 * wires the controller hooks + section builders in
 * src/components/door/ (shared composition layer — the checker
 * forbids sibling imports inside a feature, R2; ai-panel
 * precedent). The public surface is src/features/door/index.tsx.
 * Behaviour is unchanged from the 2,388-line DoorView.tsx.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatPartyPeople } from "@/lib/i18n-client";
import type { OutboxState } from "@/lib/checkin-queue";
import type { WalkinPolicy } from "@/lib/shared/door-rush";
import { phasePollBaseMs, startPoller } from "@/lib/shared/poll-schedule";
import { eventState } from "@/lib/types";
import {
  doorCredentialHeaders,
  doorPinHeaders,
  type DoorGuest, type DoorProgress, type DoorScanResult, type Notice, type QueuedGuest,
} from "@/lib/shared/door-types";
import type { SyncReport } from "@/components/door/DoorRush";
import type { DoorCtx } from "@/components/door/door-ctx";
import { useDoorMeta } from "@/components/door/use-door-meta";
import { useDoorCamera } from "@/components/door/use-door-camera";
import { useDoorSubmit } from "@/components/door/use-door-submit";
import { useDoorGuestActions } from "@/components/door/use-door-guest-actions";
import { doorScanSections } from "@/components/door/door-scan-sections";
import { doorGuestSections } from "@/components/door/door-guest-sections";
import { doorShell } from "@/components/door/door-shell";

export default function DoorView({ eventId }: { eventId: string }) {
const { dict, lang } = useLang();
// Event meta (public payload — doorPinSet only, never the PIN value).
const [eventName, setEventName] = useState<string | null>(null);
const [eventDate, setEventDate] = useState<string | null>(null);
// The still-outside poller reads the date through a ref (its
// effect must not restart on meta load): phase-aware stop below.
const eventDateRef = useRef<string | null>(null);
eventDateRef.current = eventDate;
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
const [doorLocked, setDoorLocked] = useState(false);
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
const [hallSections, setHallSections] = useState<{ id: "men" | "women"; labelEn: string; labelAr: string }[] | null>(null);
const [doorSection, setDoorSection] = useState<"men" | "women" | null>(() => {
  try { const s = window.sessionStorage.getItem(`door-section:${eventId}`); return s === "men" || s === "women" ? s : null; } catch { return null; }
});
const [rush, setRush] = useState(false);
const [online, setOnline] = useState(true);
const [syncReport, setSyncReport] = useState<SyncReport | null>(null);
const isNameList = doorMode === "name-list";
// Name-list mode: the scan lives behind a disclosure (design
// §3.5) — a guest who shows a code still gets the fast lane.
// QR mode: the scan is the primary action, always open.
const [scanOpen, setScanOpen] = useState(true);
const [typeCodeOpen, setTypeCodeOpen] = useState(false);
const [metaError, setMetaError] = useState(false);
const [metaLoading, setMetaLoading] = useState(true);
// PIN gate: entered once per device per night.
const [pin, setPin] = useState("");
const [pinInput, setPinInput] = useState("");
const [unlocked, setUnlocked] = useState(false);
const [pinError, setPinError] = useState<string | null>(null);
const [pinBusy, setPinBusy] = useState(false);
// Progress + still outside (3s poll, same as the dashboard).
const [progress, setProgress] = useState<DoorProgress | null>(null);
const [showStillOutside, setShowStillOutside] = useState(false);
const [showAllOutside, setShowAllOutside] = useState(false);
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
const [queuedGuest, setQueuedGuest] = useState<QueuedGuest | null>(null);
// Finished-event history.
const [arrivedList, setArrivedList] = useState<DoorGuest[]>([]);
const [historyError, setHistoryError] = useState(false);
const [historyRetry, setHistoryRetry] = useState(0);
const retryHistory = () => setHistoryRetry((n) => n + 1);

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


  // The context object handed to hooks/sections. Function fields are
  // filled in below as each hook returns; sections run after all
  // hooks, so they always see the complete object.
  const ctx = {
    eventId, dict, lang, eventName, setEventName, eventDate, setEventDate,
    eventVenueId, setEventVenueId, hasSeating, pinSet, setPinSet, doorLocked, setDoorLocked,
    mealOptions, setMealOptions, mealOptionsAr, setMealOptionsAr,
    doorMode, setDoorMode, walkinPolicy, setWalkinPolicy, hallSections, setHallSections,
    doorSection, setDoorSection, rush, setRush,
    online, setOnline, syncReport, setSyncReport, isNameList, scanOpen, typeCodeOpen, setTypeCodeOpen,
    setScanOpen, metaError, setMetaError, metaLoading, setMetaLoading,
    pin, setPin, pinInput, setPinInput, unlocked, setUnlocked, pinError,
    setPinError, pinBusy, setPinBusy, progress, setProgress,
    showStillOutside, setShowStillOutside, showAllOutside, setShowAllOutside,
    code, setCode, busy, setBusy,
    result, setResult, queuedCode, setQueuedCode, notice, setNotice,
    cameraOn, setCameraOn, cameraError, setCameraError, cameraOpening,
    setCameraOpening, query, setQuery, searching, setSearching, searched,
    setSearched, searchResults, setSearchResults, selected, setSelected,
    manualBusy, setManualBusy, manualArm, setManualArm, searchInputRef,
    outbox, setOutbox, pending, queuedGuest, setQueuedGuest, arrivedList,
    setArrivedList, historyError, retryHistory, finished, jsqrRef, videoRef, canvasRef, streamRef,
    scanningRef, scanTimerRef, startingCameraRef, lastScanRef,
  } as DoorCtx;

  Object.assign(ctx, useDoorMeta(ctx));
  const { loadMeta, refreshPending, refreshStillOutside, sync } = ctx;

useEffect(() => {
  void loadMeta();
  refreshPending();
  void sync();
  // Maturity B: the outbox sync was the last bare setInterval
  // poller — no backoff on a dead network, ticks stacking behind
  // a slow drain, firing while hidden. Same 15 s healthy cadence
  // through startPoller: no overlap, jitter, failure backoff to
  // 30 s, hidden tabs skip (focus/online below drain on return).
  const syncPoller = startPoller(
    async () => (document.hidden ? true : sync()),
    { baseMs: 15_000 },
  );
  window.addEventListener("online", sync);
  window.addEventListener("focus", sync);
  return () => {
    syncPoller.stop();
    window.removeEventListener("online", sync);
    window.removeEventListener("focus", sync);
    ctx.stopCamera();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

// 3s poll for the progress numbers, once the door is unlocked.
useEffect(() => {
  if (!unlocked) return;
  void refreshStillOutside();
  // Slice H: pause while hidden, like the dashboard/invite pollers
  // already do — a door tablet left on another tab must not keep
  // paying the still-outside query every 3 s.
  // Slice A: poller = no overlapping ticks + jitter + backoff.
  // Phase-aware stop (Inventory39): urgent=true keeps the live
  // door at 3 s before and through the night, but 12 h after
  // start the poll stops — a forgotten unlocked tablet no longer
  // pays the guest-list query 1200x/hour forever. The refresh
  // above on unlock still loads finished-event history once;
  // unknown date (meta not loaded) fails fast at 3 s.
  const poller = startPoller(
    async () => (document.hidden ? true : refreshStillOutside()),
    { baseMs: () => phasePollBaseMs(eventDateRef.current, Date.now(), true) },
  );
  return () => poller.stop();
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
  const id = window.setTimeout(() => void ctx.searchGuests(), 300);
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
  void fetch(`/api/checkin/guests?${qs.toString()}`, {
    cache: "no-store",
    headers: { ...doorCredentialHeaders(eventId), ...doorPinHeaders(pin) },
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (Array.isArray(data?.guests)) {
        setArrivedList(
          (data.guests as DoorGuest[]).filter(
            (g) => g.status === "ARRIVED",
          ),
        );
        setHistoryError(false);
      } else {
        // !ok or malformed — an empty list here would read as
        // "nobody arrived". Surface it; retry re-runs this effect.
        setHistoryError(true);
      }
    })
    .catch(() => {
      // Offline — same honesty: error state + retry, never a
      // silently empty history (REC-6 union).
      setHistoryError(true);
    });
}, [unlocked, finished, eventId, pin, historyRetry]);


  Object.assign(ctx, useDoorSubmit(ctx));
  Object.assign(ctx, useDoorGuestActions(ctx));
  Object.assign(ctx, useDoorCamera(ctx));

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
  // One count (agentic6 A): "Party of 2 — Sara + 1" double-counted.
  return formatPartyPeople(g.partySize, lang);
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


  Object.assign(ctx, {
    accessLabel, partyLine, tableSeat, selectedSeat, sortedResults,
    sortedOutside, outsideParty, expected, arrivedParty, pct, nameCollator,
  });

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


// P1-F verdict hierarchy: when a verdict lands (entered / already
// entered / queued / not admitted) it becomes the distinct element
// on screen — scroll it into view instead of leaving it below the
// scan/search stack at arm's length. Layout order is unchanged
// (scan first); only the eye is taken to the answer. Reduced-motion
// gets an instant jump, never a smooth ride.
useEffect(() => {
  if (!result && !queuedCode && !queuedGuest && !notice) return;
  const el = document.querySelector("[data-door-result],[data-door-verdict]");
  if (!el || typeof el.scrollIntoView !== "function") return;
  const reduced = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
}, [result, queuedCode, queuedGuest, notice]);

  const blocks = { ...doorScanSections(ctx), ...doorGuestSections(ctx) };
  // E11: two gates, two teams — this device declares its hall
  // before scanning; the server refuses the other hall's passes.
  const lanePicker = hallSections && unlocked ? (
    <div className="mx-auto mt-4 flex max-w-xl items-center gap-2 px-5" role="radiogroup" aria-label={dict.sepHallsDoorLane}>
      <span className="text-sm font-semibold">{dict.sepHallsDoorLane}</span>
      {hallSections.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={doorSection === s.id}
          className={doorSection === s.id ? "min-h-11 rounded-full bg-[var(--chrome-ink)] px-4 py-2 text-sm font-bold text-[var(--chrome-bg)]" : "min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"}
          onClick={() => { setDoorSection(s.id); try { window.sessionStorage.setItem(`door-section:${eventId}`, s.id); } catch { /* lane just won't survive refresh */ } }}>
          {lang === "ar" ? s.labelAr : s.labelEn}
        </button>
      ))}
    </div>
  ) : null;
  return (<>{lanePicker}{doorShell(ctx, blocks)}</>);
}
