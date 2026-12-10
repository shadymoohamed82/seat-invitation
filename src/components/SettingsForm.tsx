"use client";

/**
 * Event settings (v1.2 — P0-4): everything a buyer used to need code
 * for, editable after creation — event name and date, meal options
 * (English + Arabic name each), invitation text, extra RSVP questions,
 * and the theme. No code, no redeploy.
 *
 * Host-only: the page shows the HostGate without a valid host secret,
 * and saving sends the secret as ?host=.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { ThemeToggle, ErrorNotice, PendingSpinner, Skeleton } from "@/components/ui";
import dynamic from "next/dynamic";
// S-20: the venue editor is only needed when the host taps "adjust
// map", so it loads on demand instead of riding the settings first
// load. Chunk 4050 (editor + photo helpers, ~2.9 kB gzip) used to be
// in the settings + new-event first-load lists; after this it is a
// lazy chunk fetched on tap. The dashboard never carried it (see
// MANIFEST.md chunk attribution) — the dashboard-first-load question
// was moot. The trigger button preloads it on hover/focus/touch so
// the tap itself never waits on the network; the Skeleton below is
// only for a cold tap on a slow connection.
const CustomVenueEditor = dynamic(
  () => import("@/components/CustomVenueEditor"),
  { loading: () => <Skeleton className="mt-4 h-64 w-full" /> },
);
/** Warm the editor chunk before the tap (hover / focus / touch). */
function preloadVenueEditor(): void {
  void import("@/components/CustomVenueEditor");
}
import HostGate from "@/components/dashboard/HostGate";
import WriteWithAiSheet from "@/components/ai/WriteWithAiSheet";
import DoorModeSection from "@/components/settings/DoorModeSection";
import IdentityOverridesSection from "@/components/settings/IdentityOverridesSection";
import DeadlineDispositionForm from "@/components/DeadlineDispositionForm";
import { SeatMap } from "@/components/SeatMap";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import { tablesToSpec } from "@/lib/custom-venue";
import { RETIRED_VENUE_IDS } from "@/lib/retired-venues";
import { resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { isDataPhoto } from "@/lib/photo-storage";
import { hasSeating, toDarkTheme, type DoorMode, type Event, type TableWithSeats, type Venue, type VenueTheme } from "@/lib/types";
import { translateKnownMessage, venueName, seatNoun, guestNoun } from "@/lib/i18n-client";
import { noticeForCode } from "@/lib/error-ui";
import { hasArabicScript, hasLatinLetters } from "@/lib/sanitize";
import type { TableSpec } from "@/lib/layout";

/** ISO date-time → the "YYYY-MM-DDTHH:mm" a datetime-local input needs. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Step 8 (F P6): one theme as one mini twin map card (the StepLook
 * pattern) — the host picks the invitation's look by seeing it, not
 * by a coloured dot. The map is the event's own tables in that
 * theme; a seatless event has no tables, so the card shows the
 * theme's own colours as swatches instead. Selected = the StepLook
 * gold border + ring, plus aria-pressed.
 */
function ThemeLookCard({
  label,
  theme,
  tables,
  selected,
  onSelect,
}: {
  label: string;
  theme: VenueTheme;
  tables: TableWithSeats[] | null;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
      style={{
        borderColor: selected ? theme.gold : `${theme.gold}44`,
        background: theme.surface,
        color: theme.ink,
        boxShadow: selected
          ? `0 0 0 2px ${theme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
          : undefined,
      }}
    >
      {tables && tables.length > 0 ? (
        <div className="p-3" style={{ background: theme.bg }}>
          <SeatMap tables={tables} theme={theme} compact showLegend={false} />
        </div>
      ) : (
        <div className="flex gap-2 p-3" style={{ background: theme.bg }}>
          <span
            className="h-10 flex-1 rounded-lg border"
            style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
          />
          <span className="h-10 w-10 rounded-lg" style={{ background: theme.gold }} />
          <span className="h-10 w-10 rounded-lg" style={{ background: theme.burgundy }} />
        </div>
      )}
      <span className="block p-3">
        <span className="block font-serif text-lg font-semibold">{label}</span>
      </span>
    </button>
  );
}

export default function SettingsForm({
  eventId,
  venues,
}: {
  eventId: string;
  venues: Venue[];
}) {
  const { dict, lang } = useLang();
  const [event, setEvent] = useState<Event | null>(null);
  const [host, setHost] = useState<boolean | null>(null);
  const [hasHostSecret, setHasHostSecret] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [meals, setMeals] = useState<{ en: string; ar: string }[]>([]);
  const [inviteText, setInviteText] = useState("");
  // Direction 3, stage 1: the host approved an AI draft into the
  // invitation field (carried to the PATCH for the audit row), and
  // whether this caller is the host (deputies never see the button).
  const [aiApproved, setAiApproved] = useState(false);
  const [callerRole, setCallerRole] = useState<"host" | "deputy" | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [questions, setQuestions] = useState<string[]>([]);
  const [themeKey, setThemeKey] = useState<string>("venue");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // v2.5 (A10): the date the event had when the form opened — a
  // change shows the "guests are not told automatically" notice.
  const [originalDate, setOriginalDate] = useState("");
  // v2.5 (B): the door PIN — 4–8 digits, optional, off by default.
  // The PIN itself is never returned by the API, only whether one is
  // set; the input starts empty either way.
  const [pinInput, setPinInput] = useState("");
  const [pinSet, setPinSet] = useState(false);
  const [clearPin, setClearPin] = useState(false);
  // v2.5 (A9): meals chosen by guests — the delete warning names
  // how many chose the meal being removed. Phase 3 (M5): the count
  // is per SEAT on a seated event and per GUEST on a seatless one
  // (stats.meals follows the same rule) — the noun follows the count.
  const [mealCounts, setMealCounts] = useState<Record<string, number>>({});
  const [mealDeleteArmed, setMealDeleteArmed] = useState<number | null>(null);
  // v2.5 (A9): meals removed in this edit that guests had already
  // chosen — the save carries the host's explicit confirmation.
  const [removedMealNames, setRemovedMealNames] = useState<string[]>([]);
  // v2.6 (P1-4): the venue-numbers deadline — after it, meal options
  // and guest seat/meal changes freeze. The host can move it here;
  // the response names the confirmed guests it freezes.
  const [deadline, setDeadline] = useState("");
  const [originalDeadline, setOriginalDeadline] = useState("");
  const [deadlineAffected, setDeadlineAffected] = useState<string[]>([]);
  // v2.8 Wave 2 (control dial, §c.1/§c.4): how guests pick seats —
  // Instant (default) vs Approval — plus the approval expectation,
  // the auto-approve-clean opt-in, and the pending-queue disposition
  // when switching Approval → Instant. The switch screen names the
  // counts: confirmed bookings keep their seats; a switch to Instant
  // with a pending queue asks what happens to it, and the queue is
  // empty afterwards by construction.
  const [pickMode, setPickMode] = useState<"instant" | "approval">("instant");
  const [originalPickMode, setOriginalPickMode] = useState<"instant" | "approval">("instant");
  const [approvalExpectation, setApprovalExpectation] = useState("");
  const [originalExpectation, setOriginalExpectation] = useState("");
  const [autoApproveClean, setAutoApproveClean] = useState(false);
  const [originalAutoClean, setOriginalAutoClean] = useState(false);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [confirmedCount, setConfirmedCount] = useState(0);
  const [guestCount, setGuestCount] = useState(0);
  const [disposition, setDisposition] = useState<"approve-clean" | "approve-all" | "decline-all" | null>(null);
  const [dispositionMessage, setDispositionMessage] = useState("");
  // v2.5 (A10): the date moved in this save — the response says so,
  // and the screen shows who is (and isn't) told.
  const [dateChangedNote, setDateChangedNote] = useState(false);
  // Full-team round, Phase 2, door mode (design §1 + §7): the door
  // rule, changeable here until the first check-in. `doorStarted`
  // comes from the GET (host-only); the stats fallback covers a
  // response that predates the field. `doorModeChanged` is the
  // switch the last save actually persisted, so the re-open notice
  // stays visible after the save, not only before it.
  const [doorMode, setDoorMode] = useState<DoorMode>("qr");
  const [originalDoorMode, setOriginalDoorMode] = useState<DoorMode>("qr");
  const [doorStarted, setDoorStarted] = useState(false);
  const [doorModeChanged, setDoorModeChanged] = useState<{
    from: DoorMode;
    to: DoorMode;
  } | null>(null);
  // Phase 3 (M5): the seating toggle (Shady's locked decision 3).
  // `seatingArmedFor` is the toggle target the host armed ("Turn
  // seating off?" → second tap confirms) — it only counts while it
  // still names the current opposite state, so a state change
  // elsewhere can never leave a stale armed button behind.
  const [seatingArmedFor, setSeatingArmedFor] = useState<boolean | null>(null);
  const [seatingBusy, setSeatingBusy] = useState(false);
  // Phase 3 (M5): seats currently booked — the toggle-off refusal
  // names this count, and the button is disabled while it is > 0.
  const [bookedSeatCount, setBookedSeatCount] = useState(0);
  // v2.5 (A12): changing the venue after creation.
  const [newVenueId, setNewVenueId] = useState("");
  const [venueChangeArmed, setVenueChangeArmed] = useState(false);
  const [venueChanging, setVenueChanging] = useState(false);
  const [movedGuests, setMovedGuests] = useState<string[]>([]);
  // Delete event (v2.2): destructive, so the button asks twice inline
  // (same two-tap pattern as regenerate/reset) before it runs.
  const [deleteArming, setDeleteArming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Custom hall map (v2.3, §3.3): editable from Settings until the
  // first booking locks it; the photo can be changed here too.
  const [tables, setTables] = useState<TableWithSeats[] | null>(null);
  const [layoutLocked, setLayoutLocked] = useState(false);
  const [editingMap, setEditingMap] = useState(false);
  const [mapSaving, setMapSaving] = useState(false);
  const [mapSaved, setMapSaved] = useState(false);
  // v2.5 (A12): editing a locked map takes a second tap — the first
  // shows the warning, the second opens the editor.
  const [mapEditArmed, setMapEditArmed] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoFileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);

  // Phase 3 (M5): whether this event has seating right now — the
  // data decides (venue AND tables). The deadline, the pick-mode
  // dial, the meal-count noun and the seating toggle all read this
  // one value. False while the event is still loading (the form
  // shows its skeleton then, so nothing reads it).
  const seatingNow = event !== null && hasSeating(event, tables);

  const load = useCallback(async () => {
    const res = await hostFetch(`/api/events/${eventId}`, eventId, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    const ev = data.event as Event;
    setEvent(ev);
    setHost(data.host === true);
    setCallerRole((data as { callerRole?: "host" | "deputy" | null }).callerRole ?? null);
    setHasHostSecret(data.hasHostSecret === true);
    setTables((data.tables as TableWithSeats[]) ?? null);
    setLayoutLocked(data.layoutLocked === true);
    setPhoto((data.venue?.photo as string | null) ?? null);
    setName(ev.name);
    setDate(toLocalInput(ev.date));
    setOriginalDate(toLocalInput(ev.date));
    setPinSet((data as { doorPinSet?: boolean }).doorPinSet === true);
    setDeadline(ev.numbersDeadline ? toLocalInput(ev.numbersDeadline) : "");
    setOriginalDeadline(ev.numbersDeadline ? toLocalInput(ev.numbersDeadline) : "");
    setDeadlineAffected([]);
    setPickMode(ev.pickMode ?? "instant");
    setOriginalPickMode(ev.pickMode ?? "instant");
    setDoorMode(ev.doorMode ?? "qr");
    setOriginalDoorMode(ev.doorMode ?? "qr");
    // The mid-night lock (design §7): the GET reports it directly;
    // a response without the field falls back to the arrived count
    // (a guest is ARRIVED only after a check-in row exists).
    setDoorStarted(
      (data as { doorStarted?: boolean }).doorStarted === true ||
        ((data.stats as { arrived?: number } | null)?.arrived ?? 0) > 0,
    );
    setDoorModeChanged(null);
    setApprovalExpectation(ev.approvalExpectation ?? "");
    setOriginalExpectation(ev.approvalExpectation ?? "");
    setAutoApproveClean(ev.autoApproveClean ?? false);
    setOriginalAutoClean(ev.autoApproveClean ?? false);
    setDisposition(null);
    setDispositionMessage("");
    // v2.8 Wave 2: the counts the mode-switch screen names — how
    // many guests have confirmed seats, how many requests are
    // waiting, how many guests the workload line counts.
    const guests = (data as { guests?: Array<{ status: string; seats?: unknown[] }> }).guests ?? [];
    setGuestCount(guests.length);
    setConfirmedCount(
      guests.filter((g) => g.status === "CONFIRMED" || g.status === "ARRIVED").length,
    );
    // Phase 3 (M5): seats currently booked — the toggle-off refusal
    // names this count (sum of booked seats, not guests: one guest
    // can hold several).
    setBookedSeatCount(
      guests.reduce((n, g) => n + (g.seats?.length ?? 0), 0),
    );
    setSeatingArmedFor(null);
    try {
      const q = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
        cache: "no-store",
      });
      if (q.ok) {
        const qd = await q.json();
        setPendingRequests(Array.isArray(qd.holdRequests) ? qd.holdRequests.length : 0);
      }
    } catch {
      // Approvals unreadable (offline) — the switch screen just
      // shows no pending count; saving still works.
    }
    setPinInput("");
    setClearPin(false);
    setMealCounts((data.stats?.meals as Record<string, number>) ?? {});
    // Phase 3 (M1): venueId is nullable — a no-hall event has no
    // venue to pre-select in the picker; "" is "none selected".
    // Seated events still pre-select their venue, as before.
    setNewVenueId(ev.venueId ?? "");
    setMeals(
      ev.mealOptions.map((en, i) => ({ en, ar: ev.mealOptionsAr[i] ?? "" })),
    );
    setInviteText(ev.inviteText ?? "");
    setQuestions(ev.customQuestions);
    // Which theme is active: the override's venue, or the venue default.
    const overrideId = venues.find(
      (v) => ev.themeOverride && JSON.stringify(v.theme) === JSON.stringify(ev.themeOverride),
    )?.id;
    setThemeKey(overrideId ?? "venue");
  }, [eventId, venues]);

  useEffect(() => {
    load();
  }, [load]);

  // Delete event (v2.2): host-only (the route answers 403 without a
  // valid host secret; the demo is deletable in explore mode). After
  // a successful delete the host goes home — the event is gone.
  async function deleteThisEvent() {
    if (!deleteArming) {
      setDeleteArming(true);
      return;
    }
    setDeleteArming(false);
    setDeleting(true);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "DELETE",
      });
      // The response body is not shown: its error text is English, and
      // the notice above already says what happened in the UI language.
      await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          title: dict.errorTitle,
          reason: dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      window.location.href = "/";
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setDeleting(false);
    }
  }

  async function save() {    const mealOptions = meals.map((m) => m.en.trim()).filter(Boolean);
    // Phase 3 (M5): meals are OPTIONAL — an empty list means "no
    // meals", and the server accepts [] (M2). The old min(1) refusal
    // is gone; the editor says so when the list is empty instead
    // (mealNoneHint under the editor).
    // v2.28 (meal language): each meal name must hold only its own
    // script — Arabic in the English field would show up in the
    // English invitation, and vice versa. The server enforces the
    // same rule; this check says so in the host's language first.
    if (meals.some((m) => hasArabicScript(m.en.trim()))) {
      setNotice({
        title: dict.errorTitle,
        reason: dict.mealNameEnScript,
        action: dict.errorNext,
      });
      return;
    }
    if (meals.some((m) => m.ar.trim() !== "" && hasLatinLetters(m.ar.trim()))) {
      setNotice({
        title: dict.errorTitle,
        reason: dict.mealNameArScript,
        action: dict.errorNext,
      });
      return;
    }
    // v2.5 (A10): Settings used to accept a past date — creation has
    // blocked it for a year. Same rule here, client-side, with the
    // same words as creation.
    if (date && new Date(date).getTime() < Date.now() - 60_000) {
      setNotice({
        title: dict.datePast,
        reason: dict.datePastWhy,
        action: dict.errorNext,
      });
      return;
    }
    setSaving(true);
    setSaved(false);
    setDateChangedNote(false);
    setDoorModeChanged(null);
    setNotice(null);
    try {
      const themeOverride =
        themeKey === "venue"
          ? null
          : (venues.find((v) => v.id === themeKey)?.theme ?? null);
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          date,
          mealOptions,
          mealOptionsAr: meals.map((m) => m.ar.trim()),
          inviteText: inviteText.trim() || null,
          ...(aiApproved ? { aiApproved: true } : {}),
          customQuestions: questions.map((q) => q.trim()).filter(Boolean),
          themeOverride,
          // v2.5 (B): the door PIN — sent only when the host typed a
          // new one, or explicitly cleared it.
          ...(clearPin
            ? { doorPin: null }
            : pinInput.trim()
              ? { doorPin: pinInput.trim() }
              : {}),
          // v2.5 (A9): the host confirmed removing meals guests chose.
          ...(removedMealNames.length > 0 ? { confirmMealRemoval: true } : {}),
          // v2.6 (P1-4): the deadline, only when it moved — null clears it.
          ...(deadline !== originalDeadline
            ? { numbersDeadline: deadline ? new Date(deadline).toISOString() : null }
            : {}),
          // Full-team round, Phase 2, door mode (design §1 + §7):
          // the rule — only when it moved. The server enforces the
          // mid-night lock; a 409 DOOR_MODE_LOCKED below says so
          // plainly instead of failing silently.
          ...(doorMode !== originalDoorMode ? { doorMode } : {}),
          // v2.8 Wave 2 (control dial): the mode, the expectation and
          // auto-approve-clean — only when they moved.
          ...(pickMode !== originalPickMode ? { pickMode } : {}),
          ...(approvalExpectation.trim() !== originalExpectation
            ? { approvalExpectation: approvalExpectation.trim() || null }
            : {}),
          ...(autoApproveClean !== originalAutoClean ? { autoApproveClean } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Door mode (design §7): the door has started, so the rule
        // is frozen — the server refused with 409 DOOR_MODE_LOCKED.
        // Say so plainly (the lock reason, in the host's language)
        // and re-read, so the control shows the locked state; this
        // is NOT the meal-removal 409 below.
        if (res.status === 409 && (data as { code?: string }).code === "DOOR_MODE_LOCKED") {
          setNotice({
            title: dict.doorModeLocked,
            action: dict.errorNext,
          });
          await load();
          return;
        }
        // v2.5 (A9): the server refused because a removed meal was
        // chosen by guests — show the count, and let the next save
        // carry the confirmation.
        if (res.status === 409) {
          const affected = removedMealNames.length > 0
            ? removedMealNames
            : (event?.mealOptions ?? []).filter((m) => !mealOptions.includes(m));
          const seats = affected.reduce((n, m) => n + (mealCounts[m] ?? 0), 0);
          setRemovedMealNames(affected);
          setNotice({
            title: dict.mealDeleteWarning
              .replace("{seats}", String(seats))
              // Phase 3 (M5): the count is seats on a seated event
              // and guests on a seatless one — the noun follows it.
              .replace("{seatWord}", seatingNow ? seatNoun(seats, lang) : guestNoun(seats, lang)),
            reason: dict.mealDeleteConfirm,
            action: dict.saveSettings,
          });
          return;
        }
        setNotice({
          title: dict.errorTitle,
          reason: dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      setSaved(true);
      // Direction 3, stage 1: the approval was consumed by this
      // save — reset it, so a later settings save does not re-record
      // ai_draft_created for the same one approval (audit spam).
      setAiApproved(false);
      setDateChangedNote(data.dateChanged === true);
      // Door mode (design §7): the response names the switch the
      // save actually persisted — set AFTER load(), which resets
      // the note, so the re-open notice stays visible after saving.
      const savedDoorModeChanged = (data as {
        doorModeChanged?: { from: DoorMode; to: DoorMode } | null;
      }).doorModeChanged ?? null;
      setDeadlineAffected(
        Array.isArray(data.affectedGuests)
          ? data.affectedGuests.map((g: { guestName: string }) => g.guestName)
          : [],
      );
      // v2.8 Wave 2 (§c.4): Approval → Instant with a pending queue —
      // the host picked a disposition on the switch screen, and the
      // queue is empty afterwards by construction. "Approve the clean
      // ones" approves clean picks, then declines the rest with the
      // host's message; "approve all" approves every non-blocked pick
      // (blocked ones are declined with the rule reason); "decline
      // all" declines every pending request with the message.
      if (originalPickMode === "approval" && pickMode === "instant" && pendingRequests > 0 && disposition) {
        const reason = dispositionMessage.trim() || null;
        if (disposition === "approve-clean") {
          await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bulk: "approve-clean" }),
          });
          await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bulk: "decline-all", reason }),
          });
        } else if (disposition === "approve-all") {
          await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bulk: "approve-all" }),
          });
        } else {
          await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bulk: "decline-all", reason }),
          });
        }
        setPendingRequests(0);
        setDisposition(null);
      }
      setRemovedMealNames([]);
      await load();
      // Door mode: the persisted switch, shown after the reload so
      // the re-open notice survives it (load() resets the note).
      setDoorModeChanged(savedDoorModeChanged);
    } catch {
      setNotice({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setSaving(false);
    }
  }

  /** v2.5 (A12): change the venue after creation. Booked guests keep
   * their seats when the new hall has them; guests whose seat
   * disappears go back to picking a seat, and the screen names them. */
  async function changeVenue() {
    if (!event || !newVenueId || newVenueId === event.venueId) return;
    if (!venueChangeArmed) {
      setVenueChangeArmed(true);
      return;
    }
    setVenueChanging(true);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/venue-layout`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId: newVenueId,
          ...(layoutLocked ? { confirmLocked: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          title: dict.errorTitle,
          reason: dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      setMovedGuests(
        (data.moved as { guestName: string }[] | undefined)?.map((m) => m.guestName) ?? [],
      );
      setVenueChangeArmed(false);
      await load();
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setVenueChanging(false);
    }
  }

  /** Phase 3 (M5): the seating on/off toggle (Shady's locked
   * decision 3). Two taps, like the venue change: the first arms
   * ("Turn seating off?"), the second calls the toggle route. The
   * SERVER enforces the refusals — OFF with bookings (409
   * SEATING_HAS_BOOKINGS) and ON with no hall (409
   * SEATING_NEEDS_HALL) — and the notice names the reason in the
   * host's language; the button is also disabled while seats are
   * booked, so the refusal is normally unreachable from the UI.
   * After a successful ON, guests who went back to INVITED reuse
   * the moved-guests line (venueChangedMoved). */
  async function toggleSeating() {
    if (!event) return;
    const target = !seatingNow;
    if (seatingArmedFor !== target) {
      setSeatingArmedFor(target);
      return;
    }
    setSeatingArmedFor(null);
    setSeatingBusy(true);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/seating-toggle`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seating: target }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(
          noticeForCode(dict, (data as { code?: string }).code, res.status),
        );
        return;
      }
      const unseated = Array.isArray(
        (data as { unseated?: { guestName: string }[] }).unseated,
      )
        ? (data as { unseated: { guestName: string }[] }).unseated.map(
            (u) => u.guestName,
          )
        : [];
      setMovedGuests(unseated);
      await load();
    } catch {
      setNotice(noticeForCode(dict, undefined, 0));
    } finally {
      setSeatingBusy(false);
    }
  }

  /** Save an edited custom-hall map (v2.3, §3.3). v2.5 (A12): a
   * booked map is editable WITH a warning — the route takes
   * confirmLocked and answers which guests went back to picking a
   * seat. The notice stays in the UI language (the response body is
   * English). */
  async function saveMap(layout: TableSpec[]) {
    setMapSaving(true);
    setMapSaved(false);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/venue-layout`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layout,
          ...(layoutLocked ? { confirmLocked: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          title: res.status === 409 ? dict.mapLockedEdit : dict.errorTitle,
          reason: res.status === 409 ? undefined : dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      setMovedGuests(
        (data.moved as { guestName: string }[] | undefined)?.map((m) => m.guestName) ?? [],
      );
      setEditingMap(false);
      setMapSaved(true);
      await load();
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
    } finally {
      setMapSaving(false);
    }
  }

  async function onPhoto(file: File | undefined) {
    const venue = venues.find((v) => v.id === event?.venueId);
    if (!file || !venue) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      setNotice({ title: dict.badFileTitle, reason: translateKnownMessage(problem, dict), action: dict.badFileNext });
      return;
    }
    setUploadingPhoto(true);
    setNotice(null);
    try {
      const resized = await resizePhotoFile(file);
      const form = new FormData();
      form.append("photo", resized);
      const res = await fetch(`/api/venues/${venue.id}/photo`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? dict.error);
      setPhoto(data.photo);
    } catch (err) {
      setNotice({
        title: dict.badFileTitle,
        reason: err instanceof Error ? translateKnownMessage(err.message, dict) : dict.errorWhy,
        action: dict.badFileNext,
      });
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function removePhoto() {
    const venue = venues.find((v) => v.id === event?.venueId);
    if (!venue) return;
    await fetch(`/api/venues/${venue.id}/photo`, { method: "DELETE" });
    setPhoto(null);
  }

  if (host === false) {
    return (
      <HostGate
        eventId={eventId}
        hasHostSecret={hasHostSecret}
        eventName={event?.name ?? ""}
        onUnlock={() => load()}
        invalidLink={getHostSecret(eventId) !== null}
      />
    );
  }
  if (!event) {
    // Skeleton, shaped like the settings form — no blank page.
    return (
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8" aria-busy="true">
        <Skeleton className="h-3 w-32 rounded-full" />
        <Skeleton className="mt-2 h-10 w-1/2 rounded-2xl" />
        <Skeleton className="mt-6 h-56 rounded-2xl" />
        <Skeleton className="mt-6 h-40 rounded-2xl" />
        <Skeleton className="mt-6 h-14 w-full rounded-full" />
      </main>
    );
  }

  const venue = venues.find((v) => v.id === event.venueId);
  // Dark mode re-derives the palette (see lib/types.ts) — the settings
  // page is venue-themed, so it must not stay light in dark mode.
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const baseTheme: VenueTheme =
    event.themeOverride ?? venue?.theme ?? venues[0].theme;
  const theme = dark ? toDarkTheme(baseTheme) : baseTheme;
  const previewTheme = (t: VenueTheme) => (dark ? toDarkTheme(t) : t);

  return (
    <main
      className="min-h-screen px-4 pb-16 pt-6"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-3xl">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow" style={{ color: theme.gold }}>
              {event.name}
            </p>
            <h1 className="font-serif mt-1 text-4xl font-semibold">{dict.eventSettings}</h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </header>

        <p className="mt-4">
          <Link href={`/events/${eventId}`} className="text-sm underline">
            ← {dict.backToDashboard}
          </Link>
        </p>

        {/* Step 8 (F P6): sticky section nav — the page is long
            enough that the host needs a way back to any section
            without scrolling. One scrollable row of pills, in the
            same order as the sections below. */}
        <nav
          className="sticky top-0 z-10 -mx-4 mt-4 overflow-x-auto px-4 py-3"
          style={{ background: theme.bg }}
          aria-label={dict.eventSettings}
        >
          <div className="flex gap-2 whitespace-nowrap">
            {(
              [
                ["settings-name", dict.eventName],
                ["settings-date", dict.eventDate],
                ["settings-meals", dict.mealOptions],
                ["settings-invite", dict.inviteText],
                ["settings-questions", dict.customQuestions],
                ["settings-theme", dict.eventTheme],
                ["settings-identity", dict.identityTitle],
                ["settings-deadline", dict.numbersDeadline],
                ["settings-seating", dict.seatingTitle],
                ["settings-venue", dict.venueChangeTitle],
                ["settings-place", dict.thePlace],
                ["settings-map", dict.editMap],
                ["settings-pick", dict.dialTitle],
                ["settings-pin", dict.doorPinLabel],
                ["settings-door", dict.doorModeTitle],
                ["settings-disposition", dict.deadlineDispositionTitle],
                ["settings-delete", dict.deleteEvent],
              ] as const
            ).map(([href, label]) => (
              <a
                key={href}
                href={`#${href}`}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: `${theme.gold}66` }}
              >
                {label}
              </a>
            ))}
          </div>
        </nav>

        {notice && (
          <div className="mt-4">
            <ErrorNotice
              title={notice.title}
              reason={notice.reason}
              action={notice.action}
              onDismiss={() => setNotice(null)}
            />
          </div>
        )}
        {saved && (
          <p className="mt-4 rounded-xl border p-3 text-sm font-semibold" style={{ background: theme.surface, borderColor: `${theme.gold}66` }}>
            ✓ {dict.settingsSaved}
          </p>
        )}
        {/* v2.5 (A10): the time moved — say plainly that guests are
            NOT told automatically, so the host sends the new time. */}
        {saved && dateChangedNote && (
          <p className="mt-2 rounded-xl border p-3 text-sm" style={{ background: theme.surface, borderColor: `${theme.gold}66` }}>
            {dict.timeChangeNotice}
          </p>
        )}
        {movedGuests.length > 0 && (
          <p className="mt-2 rounded-xl border p-3 text-sm" style={{ background: theme.surface, borderColor: `${theme.gold}66` }}>
            {movedGuests.map((n) => dict.venueChangedMoved.replace("{name}", n)).join(" · ")}
          </p>
        )}

        {/* Step 8 (F P6): the Settings sections group under three
            eyebrow dividers — "The evening", "The door", "After the
            night". The evening is the event itself: name, date,
            meals, invitation, questions, look, identity, numbers
            deadline, seating, venue, place, map. */}
        <p className="eyebrow mt-8" style={{ color: theme.gold }}>
          {dict.settingsGroupEvening}
        </p>
        {/* v1.5 (P0-2): the card and every field below use the venue's
            surface, not fixed white — ivory text on white was
            unreadable on Summit Hall. */}
        <div className="mt-4 space-y-6 rounded-2xl border p-5" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          <label id="settings-name" className="block">
            <span className="eyebrow opacity-70">{dict.eventName}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="mt-2 w-full rounded-xl border px-4 py-3 text-xl"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            {/* v2.5 (A11): the limit sits under the field — the server
                used to fail a 121-character name with a generic
                message and no hint where the limit was. */}
            <span className="mt-1 block text-xs opacity-60">{dict.nameLimitHint}</span>
          </label>

          <label id="settings-date" className="block">
            <span className="eyebrow opacity-70">{dict.eventDate}</span>
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-2 w-full rounded-xl border px-4 py-3"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            {/* v2.5 (A10): a changed time is not a silent edit — the
                host sees, before saving, that guests are not told
                automatically. */}
            {date && originalDate && date !== originalDate && (
              <span className="mt-1 block text-xs opacity-80">{dict.timeChangeNotice}</span>
            )}
          </label>

          <div id="settings-meals" className="block">
            <span className="eyebrow opacity-70">{dict.mealOptions}</span>
            <div className="mt-2 space-y-2">
              {meals.map((meal, i) => (
                // v1.5 (P2-3): each meal box now carries a VISIBLE label
                // saying which language it is — a placeholder alone
                // disappears the moment the host starts typing.
                // v2.28: the two name boxes stack below the sm
                // breakpoint — side by side at 390 each box is
                // ~140px and "Vegetarian dish" truncates; stacked,
                // each box is full width and the whole name stays
                // visible.
                <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-xs opacity-70">{dict.mealNameEn}</span>
                    <input
                      value={meal.en}
                      onChange={(e) =>
                        setMeals(meals.map((m, j) => (j === i ? { ...m, en: e.target.value } : m)))
                      }
                      placeholder={dict.mealNameEn}
                      aria-label={dict.mealNameEn}
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                    />
                  </label>
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-xs opacity-70">{dict.mealNameAr}</span>
                    <input
                      value={meal.ar}
                      onChange={(e) =>
                        setMeals(meals.map((m, j) => (j === i ? { ...m, ar: e.target.value } : m)))
                      }
                      placeholder={dict.mealNameAr}
                      aria-label={dict.mealNameAr}
                      dir="rtl"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                    />
                  </label>
                  {/* v2.5 (A9): deleting a meal guests already chose
                      asks first — the first tap shows how many SEATS
                      chose it; the second tap removes it, and the
                      save carries the host's confirmation. */}
                  {mealDeleteArmed === i ? (
                    <span className="flex shrink-0 flex-col items-end gap-1 self-end">
                      <span className="max-w-40 text-end text-xs font-semibold">
                        {dict.mealDeleteWarning
                          .replace("{seats}", String(mealCounts[meal.en] ?? 0))
                          .replace("{seatWord}", seatingNow ? seatNoun(mealCounts[meal.en] ?? 0, lang) : guestNoun(mealCounts[meal.en] ?? 0, lang))}
                      </span>
                      <span className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRemovedMealNames((prev) => [...prev, meal.en]);
                            setMeals(meals.filter((_, j) => j !== i));
                            setMealDeleteArmed(null);
                          }}
                          className="rounded-full border px-3 py-1.5 text-xs font-bold"
                          style={{ borderColor: "#B3261E88", color: "#B3261E" }}
                        >
                          {dict.mealDeleteConfirm}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMealDeleteArmed(null)}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: `${theme.gold}88` }}
                        >
                          {dict.cancel}
                        </button>
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        (mealCounts[meal.en] ?? 0) > 0
                          ? setMealDeleteArmed(i)
                          : setMeals(meals.filter((_, j) => j !== i))
                      }
                      className="shrink-0 self-end rounded-full border px-3 py-2 text-xs font-semibold"
                      style={{ borderColor: `${theme.gold}88` }}
                      aria-label={dict.remove}
                    >
                      {dict.remove}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMeals([...meals, { en: "", ar: "" }])}
              disabled={meals.length >= 6}
              className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
              style={{ borderColor: `${theme.gold}88` }}
            >
              + {dict.addMeal}
            </button>
            {meals.length >= 6 && (
              <p className="mt-2 text-xs opacity-60">{dict.mealMax}</p>
            )}
            {/* Phase 3 (M5): zero meals is allowed — the editor says
                so instead of demanding one (the old min(1) rule). */}
            {meals.length === 0 && (
              <p className="mt-2 text-xs opacity-60">{dict.mealNoneHint}</p>
            )}
          </div>

          <label id="settings-invite" className="block">
            <span className="eyebrow opacity-70">{dict.inviteText}</span>
            <input
              value={inviteText}
              onChange={(e) => setInviteText(e.target.value)}
              placeholder={dict.inviteTextPlaceholder}
              maxLength={200}
              className="mt-2 w-full rounded-xl border px-4 py-3 text-sm"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            <span className="mt-1 block text-xs opacity-60">{dict.inviteTextHint}</span>
            {callerRole === "host" && (
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiOpen(true)}
                  className="rounded-full px-4 py-2 text-sm font-semibold"
                  style={{ border: `1px solid ${theme.gold}88` }}
                >
                  {dict.aiWriteOpenButton}
                </button>
                <span className="text-xs opacity-60">{dict.aiWriteDisclosure}</span>
              </span>
            )}
          </label>
          {event && callerRole === "host" && (
            <WriteWithAiSheet
              open={aiOpen}
              onClose={() => setAiOpen(false)}
              eventId={eventId}
              facts={{
                name: event.name,
                date: event.date,
                venueName: venues.find((v) => v.id === event.venueId)?.name ?? null,
              }}
              defaultKind="invitation"
              onApproveText={(text) => {
                // No slice here: the sheet disables "Use this text"
                // over 200 chars (main + collapsed-variant approve),
                // so an approved draft already fits invite_text.
                // The server schema is the remaining backstop.
                setInviteText(text);
                setAiApproved(true);
              }}
            />
          )}

          <div id="settings-questions" className="block">
            <span className="eyebrow opacity-70">{dict.customQuestions}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.customQuestionsHint}</span>
            <div className="mt-2 space-y-2">
              {questions.map((q, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={q}
                    onChange={(e) =>
                      setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={dict.questionPlaceholder}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                    style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                  />
                  <button
                    type="button"
                    onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-full border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                    aria-label={dict.remove}
                  >
                    {dict.remove}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setQuestions([...questions, ""])}
              disabled={questions.length >= 4}
              className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
              style={{ borderColor: `${theme.gold}88` }}
            >
              + {dict.addQuestion}
            </button>
            {questions.length >= 4 && (
              <p className="mt-2 text-xs opacity-60">{dict.questionMax}</p>
            )}
          </div>

          <div id="settings-theme" className="block">
            <span className="eyebrow opacity-70">{dict.eventTheme}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.themeHint}</span>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <ThemeLookCard
                label={`${dict.themeVenueDefault}${venue ? ` (${venueName(venue, lang)})` : ""}`}
                theme={previewTheme(venue?.theme ?? venues[0].theme)}
                tables={tables}
                selected={themeKey === "venue"}
                onSelect={() => setThemeKey("venue")}
              />
              {/* v2.23 (F22): retired venues' themes are not offered
                  as a look — a host must not pick a cinema/theatre
                  look. The event's own current theme stays visible
                  (themeKey === v.id) so a legacy event's active theme
                  is never hidden from its host. */}
              {venues
                .filter((v) => !RETIRED_VENUE_IDS.includes(v.id) || themeKey === v.id)
                .map((v) => (
                  <ThemeLookCard
                    key={v.id}
                    label={venueName(v, lang)}
                    theme={previewTheme(v.theme)}
                    tables={tables}
                    selected={themeKey === v.id}
                    onSelect={() => setThemeKey(v.id)}
                  />
                ))}
            </div>
          </div>
        </div>

        {/* Step 8 (F P6): the organizer identity + "What the guest
            sees" preview sits directly under the Theme section —
            the payoff next to the choice that drives it. It used to
            live at the very bottom of the page (a sibling section
            in page.tsx); it moves here, inside the form. */}
        <div id="settings-identity">
          <IdentityOverridesSection
            eventId={eventId}
            eventName={event?.name ?? name}
            baseTheme={baseTheme}
          />
        </div>

          {/* v2.6 (P1-4): the venue-numbers deadline. After it, the
              product itself freezes meal options and guest seat/meal
              changes — the kitchen's number is the number the product
              froze. Moving it names the confirmed guests it affects.
              Phase 3 (M5): hidden when neither meals nor seating
              exist — it gates meal numbers and seat-request
              disposition, vacuous without both. */}
          {(event.mealOptions.length > 0 || seatingNow) && (
            <section
              id="settings-deadline"
              className="mt-6 rounded-2xl border p-5"
              style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
            >
              <span className="eyebrow opacity-70">{dict.numbersDeadline}</span>
              <span className="mt-1 block text-xs opacity-60">{dict.numbersDeadlineWhy}</span>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-2 w-full rounded-xl border px-3 py-2 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              />
              {deadlineAffected.length > 0 && (
                <p className="mt-2 text-sm font-semibold">
                  {dict.deadlineAffected.replace("{names}", deadlineAffected.join(", "))}
                </p>
              )}
            </section>
          )}

        {/* Phase 3 (M5): the seating on/off toggle (Shady's locked
            decision 3). The host turns seating off later — full
            freedom — and the server enforces the refusals: OFF while
            seats are booked is refused (the button is disabled with
            the count while that holds), ON with no hall is refused
            (the button is not offered at all until a hall is added
            below). Two taps, like the venue change. Turning seating
            back on rebuilds the tables and seats from the hall. */}
        <section
          id="settings-seating"
          className="mt-6 rounded-2xl border p-5"
          style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
        >
          <h2 className="font-serif text-2xl font-semibold">{dict.seatingTitle}</h2>
          <p className="mt-1 text-sm opacity-70">
            {event.venueId === null
              ? dict.seatingNoHall
              : seatingNow
                ? dict.seatingOnWhat
                : dict.seatingOffWhat}
          </p>
          {event.venueId === null ? (
            <p className="mt-3 text-sm font-semibold">{dict.seatingNeedsHall}</p>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleSeating}
                disabled={seatingBusy || (seatingNow && bookedSeatCount > 0)}
                aria-busy={seatingBusy}
                className={`mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold ${seatingBusy ? "btn-shimmer" : "disabled:opacity-40"}`}
                style={{
                  borderColor: seatingArmedFor === !seatingNow ? "#B3261E88" : `${theme.gold}88`,
                  color: seatingArmedFor === !seatingNow ? "#B3261E" : undefined,
                }}
              >
                {seatingBusy ? (
                  <span className="inline-flex items-center gap-2">
                    <PendingSpinner />
                    {seatingNow ? dict.seatingTurnOff : dict.seatingTurnOn}
                  </span>
                ) : seatingArmedFor === !seatingNow ? (
                  seatingNow ? dict.seatingTurnOffConfirm : dict.seatingTurnOnConfirm
                ) : seatingNow ? (
                  dict.seatingTurnOff
                ) : (
                  dict.seatingTurnOn
                )}
              </button>
              {/* A disabled button must say why — while seats are
                  booked, seating cannot turn off until the host
                  removes them. */}
              {seatingNow && bookedSeatCount > 0 && (
                <p className="mt-2 text-sm opacity-70">
                  {dict.seatingOffRefused
                    .replace("{count}", String(bookedSeatCount))
                    .replace("{seatWord}", seatNoun(bookedSeatCount, lang))}
                </p>
              )}
            </>
          )}
        </section>

        {/* v2.5 (A12): the venue CAN change after creation now —
            Settings used to offer theme only. Booked guests keep
            their seats when the new hall has them; the rest go back
            to picking a seat, and the screen names them.
            Phase 3 (M5): a no-hall event shows this section as ADD
            A HALL instead — attaching a hall later is the same
            changeEventVenue call, and hiding the section outright
            would strand a no-hall event with no way to ever gain
            one. The photo and map sections below still hide without
            a venue (they belong to a venue that does not exist). */}
        <section
          id="settings-venue"
          className="mt-6 rounded-2xl border p-5"
          style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
        >
          <h2 className="font-serif text-2xl font-semibold">
            {event.venueId === null ? dict.addHallTitle : dict.venueChangeTitle}
          </h2>
          <p className="mt-1 text-sm opacity-70">
            {event.venueId === null ? dict.addHallWhat : dict.venueChangeWarning}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              value={newVenueId}
              onChange={(e) => {
                setNewVenueId(e.target.value);
                setVenueChangeArmed(false);
              }}
              className="min-w-0 flex-1 rounded-xl border px-3 py-2.5"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            >
              {event.venueId === null && (
                <option value="">{dict.chooseOption}</option>
              )}
              {/* v2.23: retired halls (cinema rows, Theatre 300)
                  are never offered as a NEW venue — but the event's
                  own venue stays listed, so an existing cinema /
                  theatre event keeps its venue and keeps working. */}
              {venues
                .filter(
                  (v) =>
                    v.id === event.venueId || !RETIRED_VENUE_IDS.includes(v.id),
                )
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {venueName(v, lang)}
                    {v.id === event.venueId ? ` (${dict.currentVenue})` : ""}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={changeVenue}
              disabled={venueChanging || !newVenueId || newVenueId === event.venueId}
              aria-busy={venueChanging}
              className={`rounded-full border px-4 py-2.5 text-sm font-semibold ${venueChanging ? "btn-shimmer" : "disabled:opacity-40"}`}
              style={{
                borderColor: venueChangeArmed ? "#B3261E88" : `${theme.gold}88`,
                color: venueChangeArmed ? "#B3261E" : undefined,
              }}
            >
              {venueChanging ? (
                <span className="inline-flex items-center gap-2">
                  <PendingSpinner />
                  {dict.pendingChangingVenue}
                </span>
              ) : venueChangeArmed ? (
                event.venueId === null ? dict.addHallConfirm : dict.venueChangeConfirm
              ) : (
                event.venueId === null ? dict.addHallTitle : dict.venueChangeTitle
              )}
            </button>
          </div>
          {/* v2.23 (F7): a disabled button must say why — while the
              current venue is still selected, the button is off
              because there is nothing to change to yet. */}
          {!venueChanging && newVenueId && newVenueId === event.venueId && (
            <p className="mt-2 text-sm opacity-70">{dict.venueChangePickFirst}</p>
          )}
        </section>

        {/* The place — the venue photo can be changed here (v2.3,
            §5.2). Stored in the database, so it survives on hosted.
            Phase 3 (M5): hidden without a venue — the photo belongs
            to a venue, and a no-hall event has none. */}
        {venue && (
          <section
            id="settings-place"
            className="mt-6 rounded-2xl border p-5"
            style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
          >
          <h2 className="font-serif text-2xl font-semibold">{dict.thePlace}</h2>
          <p className="mt-1 text-sm opacity-70">{dict.venuePhotoHint}</p>
          {photo ? (
            <div className="mt-3 flex items-center gap-3">
              <Image
                src={photo}
                alt={venue?.name ?? ""}
                width={192}
                height={128}
                loading="lazy"
                unoptimized={isDataPhoto(photo)}
                className="h-24 w-36 rounded-xl object-cover"
              />
              <button
                type="button"
                onClick={removePhoto}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: `${theme.gold}88` }}
              >
                {dict.remove}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => photoFileRef.current?.click()}
              disabled={uploadingPhoto}
              aria-busy={uploadingPhoto}
              className={`mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold ${uploadingPhoto ? "btn-shimmer" : "disabled:opacity-50"}`}
              style={{ borderColor: `${theme.gold}88` }}
            >
              {uploadingPhoto ? (
                <span className="inline-flex items-center gap-2">
                  <PendingSpinner />
                  {dict.pendingUploadingPhoto}
                </span>
              ) : (
                dict.addVenuePhoto
              )}
            </button>
          )}
          <input
            ref={photoFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => onPhoto(e.target.files?.[0])}
          />
          </section>
        )}

        {/* Custom hall map (v2.3, §3.3): editable here. v2.5 (A12):
            a booked map is no longer frozen — editing takes a second
            tap (the warning first), and booked guests keep their
            seats when the new map has them. */}
        {venue?.isCustom && tables && (
          <section
            id="settings-map"
            className="mt-6 rounded-2xl border p-5"
            style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
          >
            <h2 className="font-serif text-2xl font-semibold">{dict.editMap}</h2>
            {mapSaved && (
              <p className="mt-2 text-sm font-semibold">✓ {dict.settingsSaved}</p>
            )}
            {layoutLocked && !editingMap && (
              <p className="mt-2 text-sm opacity-70">{dict.mapLockedEdit}</p>
            )}
            {editingMap ? (
              <CustomVenueEditor
                initialTables={tables.map((t) => ({
                  label: t.label,
                  kind: t.kind,
                  x: t.x,
                  y: t.y,
                  vip: t.vip,
                  seats: t.seats.length,
                }))}
                spec={tablesToSpec(
                  tables.map((t) => ({
                    label: t.label,
                    kind: t.kind,
                    x: t.x,
                    y: t.y,
                    vip: t.vip,
                    seats: t.seats.length,
                  })),
                )}
                theme={theme}
                onDone={(layout) => saveMap(layout)}
                onCancel={() => setEditingMap(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (layoutLocked && !mapEditArmed) {
                    setMapEditArmed(true);
                    return;
                  }
                  setMapEditArmed(false);
                  setEditingMap(true);
                }}
                onMouseEnter={preloadVenueEditor}
                onFocus={preloadVenueEditor}
                onTouchStart={preloadVenueEditor}
                disabled={mapSaving}
                aria-busy={mapSaving}
                className={`mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold ${mapSaving ? "btn-shimmer" : "disabled:opacity-50"}`}
                style={{
                  borderColor:
                    layoutLocked && mapEditArmed ? "#B3261E88" : `${theme.gold}88`,
                  color: layoutLocked && mapEditArmed ? "#B3261E" : undefined,
                }}
              >
                {mapSaving ? (
                  <span className="inline-flex items-center gap-2">
                    <PendingSpinner />
                    {dict.pendingSavingMap}
                  </span>
                ) : layoutLocked && !mapEditArmed ? (
                  dict.editMap
                ) : (
                  dict.adjustMap
                )}
              </button>
            )}
          </section>
        )}

        {/* Step 8 (F P6): "The door" — how guests pick their
            seats, the door PIN, the door rule. */}
        <p className="eyebrow mt-8" style={{ color: theme.gold }}>
          {dict.settingsGroupDoor}
        </p>
        <div className="mt-4 space-y-6 rounded-2xl border p-5" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          {/* v2.8 Wave 2 (control dial, §c.1): one setting, two modes,
              named in plain words. Instant is the default and the
              product as it works today; Approval sends every pick to
              the queue. The helper line says the workload out loud.
              Phase 3 (M5): hidden without seating — the dial governs
              seat picks, and there are none to govern. The stored
              pickMode survives untouched and applies again if seating
              turns back on. */}
          {seatingNow && (
            <div id="settings-pick" className="block">
              <span className="eyebrow opacity-70">{dict.dialTitle}</span>
            <div className="mt-2 space-y-2">
              <label className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: `${theme.gold}44` }}>
                <input
                  type="radio"
                  name="pick-mode"
                  checked={pickMode === "instant"}
                  onChange={() => {
                    setPickMode("instant");
                    if (originalPickMode === "approval" && pendingRequests > 0) {
                      setDisposition("approve-clean");
                    }
                  }}
                  className="mt-1"
                />
                <span>
                  <span className="block font-semibold">{dict.dialInstant}</span>
                  <span className="block text-sm opacity-70">{dict.dialInstantHelp}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-xl border p-3" style={{ borderColor: `${theme.gold}44` }}>
                <input
                  type="radio"
                  name="pick-mode"
                  checked={pickMode === "approval"}
                  onChange={() => setPickMode("approval")}
                  className="mt-1"
                />
                <span>
                  <span className="block font-semibold">{dict.dialApproval}</span>
                  <span className="block text-sm opacity-70">{dict.dialApprovalHelp}</span>
                  {/* v2.23 (F12): at 0 guests the workload line is
                      silly ("expect up to 0 requests") — the zero
                      case gets its own line. */}
                  <span className="mt-1 block text-sm opacity-70">
                    {guestCount === 0
                      ? dict.dialWorkloadZero
                      : dict.dialWorkload
                          .replace("{count}", String(guestCount))
                          .replace("{count}", String(guestCount))}
                  </span>
                </span>
              </label>
            </div>
            {/* §c.4: Instant → Approval applies to new picks only —
                confirmed bookings stand untouched. */}
            {pickMode !== originalPickMode && pickMode === "approval" && (
              <p className="mt-2 text-sm font-semibold">
                {dict.dialSwitchInstantKeep.replace("{count}", String(confirmedCount))}
              </p>
            )}
            {/* §c.4: Approval → Instant asks what happens to the
                pending queue — there is no silent choice, and the
                queue is empty afterwards by construction. */}
            {pickMode !== originalPickMode && pickMode === "instant" && pendingRequests > 0 && (
              <div className="mt-2 rounded-xl border p-3" style={{ borderColor: `${theme.gold}66` }}>
                <p className="text-sm font-semibold">
                  {dict.dialSwitchToInstant.replace("{count}", String(pendingRequests))}
                </p>
                <div className="mt-2 space-y-1">
                  {(
                    [
                      ["approve-clean", dict.dialDispositionClean],
                      ["approve-all", dict.dialDispositionAll],
                      ["decline-all", dict.dialDispositionDecline],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-start gap-2 text-sm">
                      <input
                        type="radio"
                        name="pick-mode-disposition"
                        checked={disposition === key}
                        onChange={() => setDisposition(key)}
                        className="mt-1"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                {(disposition === "approve-clean" || disposition === "decline-all") && (
                  <label className="mt-2 block">
                    <span className="text-xs opacity-70">{dict.dialDispositionMessage}</span>
                    <input
                      value={dispositionMessage}
                      onChange={(e) => setDispositionMessage(e.target.value)}
                      placeholder={dict.dialDispositionMessagePlaceholder}
                      maxLength={200}
                      className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                    />
                  </label>
                )}
              </div>
            )}
            <label className="mt-3 block">
              <span className="text-xs opacity-70">{dict.dialExpectation}</span>
              <span className="mt-1 block text-xs opacity-60">{dict.dialExpectationHint}</span>
              <input
                value={approvalExpectation}
                onChange={(e) => setApprovalExpectation(e.target.value)}
                placeholder={dict.dialExpectationPlaceholder}
                maxLength={200}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              />
            </label>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={autoApproveClean}
                onChange={(e) => setAutoApproveClean(e.target.checked)}
                className="mt-1"
              />
              <span>
                <span className="block font-semibold">{dict.dialAutoClean}</span>
                <span className="block text-sm opacity-70">{dict.dialAutoCleanHelp}</span>
              </span>
            </label>
            <p className="mt-2 text-xs opacity-60">{dict.dialDeadlineRule}</p>
            </div>
          )}

          {/* v2.5 (B): the door PIN — optional, off by default. When
              set, the door page asks for it before checking anyone
              in; the PIN itself is never shown back. */}
          <div id="settings-pin" className="block">
            <span className="eyebrow opacity-70">{dict.doorPinLabel}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.doorPinHint}</span>
            <div className="mt-2 flex items-center gap-2">
              <input
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8));
                  setClearPin(false);
                }}
                placeholder={pinSet ? "••••" : dict.doorPinPlaceholder}
                inputMode="numeric"
                dir="ltr"
                className="w-40 rounded-xl border px-3 py-2 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              />
              {pinSet && (
                <button
                  type="button"
                  onClick={() => {
                    setClearPin((v) => !v);
                    setPinInput("");
                  }}
                  className="rounded-full border px-3 py-2 text-xs font-semibold"
                  style={{
                    borderColor: clearPin ? "#B3261E88" : `${theme.gold}88`,
                    color: clearPin ? "#B3261E" : undefined,
                  }}
                >
                  {clearPin ? `${dict.remove} ✓` : dict.remove}
                </button>
              )}
            </div>
          </div>

          {/* Full-team round, Phase 2, door mode (design §1.2): the
              door rule lives in Settings, in the Door section
              directly under the door-PIN block — same two radio
              cards, same wording as the create-flow picker. It does
              NOT live on the dashboard or the door view: the door
              team does not choose the policy; the host does, before
              the night. The section shows the current mode, the
              mid-night lock once the door has started, and the
              re-open notice before (and after) a switch. */}
          <div id="settings-door">
          <DoorModeSection
            value={doorMode}
            savedValue={originalDoorMode}
            locked={doorStarted}
            justChanged={doorModeChanged}
            theme={theme}
            onChange={setDoorMode}
          />
          </div>

          {/* L-01: while saving the button keeps its colour, gains
              the sweep + spinner and names the verb; it is dimmed
              only when disabled for missing input, never while busy. */}
          <button
            type="button"
            onClick={save}
            disabled={saving || !name.trim() || !date}
            aria-busy={saving}
            className={`btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide ${saving ? "btn-shimmer" : "disabled:opacity-50"}`}
          >
            {saving ? (
              <span className="inline-flex items-center justify-center gap-2">
                <PendingSpinner />
                {dict.pendingSavingSettings}
              </span>
            ) : (
              dict.saveSettings
            )}
          </button>
          {!saving && (!name.trim() || !date) && (
            <p className="mt-2 text-center text-xs opacity-60">
              {dict.createNeedsDetails}
            </p>
          )}
        </div>

        {/* Step 8 (F P6): "After the night" — what happens to
            pending seat requests once the numbers deadline passes,
            and the danger zone. The disposition form used to be a
            sibling section in page.tsx; it moves here so the group
            is whole. */}
        <p className="eyebrow mt-8" style={{ color: theme.gold }}>
          {dict.settingsGroupAfter}
        </p>
        {event && (
          <div id="settings-disposition">
            <DeadlineDispositionForm
              eventId={eventId}
              initialValue={event.deadlineDisposition ?? "decline"}
              baseTheme={baseTheme}
            />
          </div>
        )}

        {/* Delete event (v2.2): a separate danger zone below the form —
            the host must not tap it by accident while saving settings. */}
        <section
          id="settings-delete"
          className="mt-6 rounded-2xl border p-5"
          style={{ background: theme.surface, borderColor: "#B3261E55" }}
        >
          <h2 className="font-serif text-2xl font-semibold">{dict.deleteEvent}</h2>
          <p className="mt-1 text-sm opacity-70">{dict.deleteEventWhat}</p>
          <button
            type="button"
            onClick={deleteThisEvent}
            disabled={deleting}
            aria-busy={deleting}
            className={`mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold ${deleting ? "btn-shimmer" : "disabled:opacity-50"} ${deleteArming ? "btn-danger-armed" : ""}`}
            style={deleteArming ? undefined : { borderColor: "#B3261E88", color: "#B3261E" }}
          >
            {deleting ? (
              <span className="inline-flex items-center gap-2">
                <PendingSpinner />
                {dict.pendingDeletingEvent}
              </span>
            ) : deleteArming ? (
              dict.deleteEventConfirm
            ) : (
              dict.deleteEvent
            )}
          </button>
        </section>
      </div>
    </main>
  );
}
