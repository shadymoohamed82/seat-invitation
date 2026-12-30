"use client";

/**
 * Event settings (v1.2 — P0-4): everything a buyer used to need code
 * for, editable after creation — event name and date, meal options
 * (English + Arabic name each), invitation text, extra RSVP questions,
 * and the theme. No code, no redeploy.
 *
 * Host-only: the page shows the HostGate without a valid host secret,
 * and saving sends the secret as ?host=.
 *
 * Row 5, slice 5G: split by section in place (D-5-1/D-5-11) —
 * header/details/hall/door sections under components/settings/,
 * actions in settings/settings-actions.ts. This form still owns
 * every piece of state, the load, and the save path; HostGate
 * placement is unchanged (D-5-5, not inverted).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { scrollBehavior } from "@/components/shared/room-state";
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { LoadFailedNotice, PendingSpinner, Skeleton } from "@/components/ui";
import IdentityOverridesSection from "@/components/settings/IdentityOverridesSection";
import SettingsHeaderSection from "@/components/settings/SettingsHeaderSection";
import { SettingsNameDateSection, SettingsInvitationLookSection, SettingsInviteTextSection, SettingsMealsSection, SettingsQuestionsSection } from "@/components/settings/SettingsDetailsSection";
import type { SettingsRoomId } from "@/components/settings/settingsGroups";
import { EditAnytimeNote } from "@/components/SelfServeJourney";
import SettingsSaveBar from "@/components/settings/SettingsSaveBar";
import { invitationLookForTheme } from "@/lib/shared/hall-identity";
import { venueName } from "@/lib/i18n-client";
import SettingsHallSection from "@/components/settings/SettingsHallSection";
import WeddingFilmSettingsSection from "@/components/settings/WeddingFilmSection";
import SettingsGuestsSection from "@/components/settings/SettingsGuestsSection";
import SettingsDoorSection from "@/components/settings/SettingsDoorSection";
import { createSettingsActions } from "@/components/settings/settings-actions";
import { optionalArrayOk, pendingRequestCount, settingsEventShapeOk } from "@/components/settings/settings-load";
import DeadlineDispositionForm from "@/components/DeadlineDispositionForm";
import WalkinPolicyForm from "@/components/settings/WalkinPolicyForm";
import SeparateHallsSection from "@/components/settings/SeparateHallsSection";
import { hostFetch } from "@/lib/host-client";
import {
  registerAiPanelApproveHandler,
  registerAiPanelViewHandler,
} from "@/lib/ai-panel-bridge";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { DEFAULT_EVENT_THEME, hasSeating, toDarkTheme, type DoorMode, type Event, type TableWithSeats, type Venue, type VenuePickerOption, type VenueTheme } from "@/lib/types";

/** ISO date-time → the "YYYY-MM-DDTHH:mm" a datetime-local input needs. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SettingsForm({
  eventId,
  isDemo = false,
  room,
}: {
  eventId: string;
  /** R2-7: hosted demo — hall/seating locked with reason. */
  isDemo?: boolean;
  /** Transform4: the one room this instance serves. The dashboard
   * mounts one per room on first visit; fields render only in
   * their home room (settingsGroups), save sends only changes. */
  room: SettingsRoomId;
}) {
  const { dict, lang } = useLang();
  const [event, setEvent] = useState<Event | null>(null);
  // Review defect 1: venues never arrive as props (the page is
  // unauthenticated). The own venue rides the host GET below;
  // picker options (id+name) are asked for only by the Night
  // instance — first open of Night / the optional line.
  const [ownVenue, setOwnVenue] = useState<Venue | null>(null);
  const [pickerVenues, setPickerVenues] = useState<VenuePickerOption[]>([]);
  const [host, setHost] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [meals, setMeals] = useState<{ en: string; ar: string }[]>([]);
  const [inviteText, setInviteText] = useState("");
  // Direction 3, stage 1: the host approved an AI draft into the
  // invitation field (carried to the PATCH for the audit row), and
  // whether this caller is the host (deputies never see the button).
  const [aiApproved, setAiApproved] = useState(false);

  // AI assistant (Direction 3, shell): an approved invitation /
  // thank-you draft lands in the invite field — the normal save
  // flow carries it, with aiApproved for the audit row. A reminder
  // has no field here; the panel's composer handles it.
  useEffect(() => {
    if (room !== "invitation") return;
    const unregisterApprove = registerAiPanelApproveHandler((kind, text) => {
      if (kind !== "invitation" && kind !== "thank-you") return false;
      setInviteText(text);
      setAiApproved(true);
      return true;
    });
    const unregisterView = registerAiPanelViewHandler((kind) => {
      if (kind !== "invitation" && kind !== "thank-you") return false;
      const el = document.querySelector<HTMLElement>("#settings-invite");
      if (!el) return false;
      el.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
      el.querySelector<HTMLInputElement>("input, textarea")?.focus({ preventScroll: true });
      return true;
    });
    return () => {
      unregisterApprove();
      unregisterView();
    };
  }, [room]);
  const [questions, setQuestions] = useState<string[]>([]);
  const [themeKey, setThemeKey] = useState<string>("venue");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // v2.5 (A10): the date the event had when the form opened — a
  // change shows the "guests are not told automatically" notice.
  const [originalDate, setOriginalDate] = useState("");
  // Transform3: door PIN + credential live in the Night room
  // only — no state, no ghost card, no second save path here.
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
  // R2-3: loaded snapshot for the sticky save bar's changed count.
  const [snapshot, setSnapshot] = useState<string[]>([]);

  // Phase 3 (M5): whether this event has seating right now — the
  // data decides (venue AND tables). The deadline, the pick-mode
  // dial, the meal-count noun and the seating toggle all read this
  // one value. False while the event is still loading (the form
  // shows its skeleton then, so nothing reads it).
  const seatingNow = event !== null && hasSeating(event, tables);
  // A failed load is not an endless skeleton and not an empty
  // form: before the first load lands it replaces the skeleton
  // with the load-failed notice + retry; after one lands, a
  // failed reload keeps the known values and says so above them.
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);
  // Approvals sub-load failed: the pending count is unknown, so
  // the pick-mode dial (which acts on that count) is not offered
  // until a retry actually lands it — never a false zero.
  const [approvalsFailed, setApprovalsFailed] = useState(false);
  // Overlapping loads (retry vs a save's reload): only the latest
  // may write state or clear the busy flag; a stale response must
  // not overwrite newer values or clear a newer failure.
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const current = () => seq === loadSeq.current;
    setLoadBusy(true);
    try {
      const res = await hostFetch(
        `/api/events/${eventId}${room === "night" ? "?picker=1" : ""}`,
        eventId,
        { cache: "no-store" },
      );
      if (!current()) return;
      if (!res.ok) { setLoadFailed(true); return; }
      const data = await res.json().catch(() => null);
      if (!current()) return;
      // A 200 with the wrong shape is a failed load, not a crash
      // mid-load (busy stuck, partial form) or an empty picker.
      if (!data?.event || !settingsEventShapeOk(data.event) ||
          !optionalArrayOk(data.guests) || !optionalArrayOk(data.pickerVenues) ||
          !optionalArrayOk(data.tables)) {
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);
      const ev = data.event as Event;
      setEvent(ev);
      setHost(data.host === true);
      setTables((data.tables as TableWithSeats[]) ?? null);
      setLayoutLocked(data.layoutLocked === true);
      setOwnVenue((data.venue as Venue | null) ?? null);
      setPickerVenues((data.pickerVenues as VenuePickerOption[] | undefined) ?? []);
      setPhoto((data.venue?.photo as string | null) ?? null);
      setName(ev.name);
      setDate(toLocalInput(ev.date));
      setOriginalDate(toLocalInput(ev.date));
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
      // Pending-request count is a Guests-room field: no approvals
      // fetch from Home/Invitation/Night instances.
      if (room === "guests") try {
        const q = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
          cache: "no-store",
        });
        if (!current()) return;
        const count = q.ok ? pendingRequestCount(await q.json().catch(() => null)) : null;
        if (!current()) return;
        if (count === null) {
          // The pending count would read as zero — a lie the mode
          // switch acts on. Say the load failed, hide the dial;
          // retry reloads all and restores both.
          setApprovalsFailed(true);
          setLoadFailed(true);
        } else {
          setPendingRequests(count);
          setApprovalsFailed(false);
        }
    } catch {
      if (current()) { setApprovalsFailed(true); setLoadFailed(true); }
    }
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
    // R2-3 H1: which invitation look is active — named look,
    // hall's own, or an unknown stored override kept as "custom"
    // so saving never silently clears it.
    const lookKey = !ev.themeOverride
      ? "venue"
      : (invitationLookForTheme(ev.themeOverride)?.id ?? "custom");
    setThemeKey(lookKey);
    setSnapshot([
      ev.name, toLocalInput(ev.date),
      JSON.stringify(ev.mealOptions.map((en, i) => ({ en, ar: ev.mealOptionsAr[i] ?? "" }))),
      ev.inviteText ?? "", JSON.stringify(ev.customQuestions), lookKey,
      ev.numbersDeadline ? toLocalInput(ev.numbersDeadline) : "",
      ev.pickMode ?? "instant", ev.approvalExpectation ?? "",
      String(ev.autoApproveClean ?? false), ev.doorMode ?? "qr",
    ]);
    } catch {
      if (current()) setLoadFailed(true);
    } finally {
      if (current()) setLoadBusy(false);
    }
  }, [eventId, room]);

  useEffect(() => {
    load();
  }, [load]);

  const {
    deleteThisEvent,
    save,
    changeVenue,
    toggleSeating,
    saveMap,
    onPhoto,
    removePhoto,
  } = createSettingsActions({
    eventId, ownVenue, dict, lang, event, seatingNow, load,
    name, date, meals, inviteText, aiApproved, setAiApproved,
    questions, themeKey, setSaving, setSaved,
    removedMealNames, setRemovedMealNames, deadline, originalDeadline,
    setDeadlineAffected, doorMode, originalDoorMode, setDoorModeChanged,
    pickMode, originalPickMode, approvalExpectation, originalExpectation,
    autoApproveClean, originalAutoClean, pendingRequests,
    setPendingRequests, disposition, setDisposition, dispositionMessage,
    setDateChangedNote, mealCounts, deleteArming, setDeleteArming,
    setDeleting, newVenueId, venueChangeArmed, setVenueChangeArmed,
    setVenueChanging, layoutLocked, setMovedGuests, seatingArmedFor,
    setSeatingArmedFor, setSeatingBusy, setMapSaving, setMapSaved,
    setEditingMap, setPhoto, setUploadingPhoto, setNotice,
    original: {
      name: event?.name ?? "",
      meals: (event?.mealOptions ?? []).map((en, i) => ({
        en, ar: event?.mealOptionsAr[i] ?? "",
      })),
      inviteText: event?.inviteText ?? "",
      questions: event?.customQuestions ?? [],
      themeKey: snapshot[5] ?? "venue",
    },
  });

  // The dashboard room owns the host gate — one home. A form
  // instance that cannot read as host renders nothing.
  if (host === false) return null;
  if (!event && loadFailed) {
    return <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} />;
  }
  if (!event) {
    // Skeleton, shaped like the settings form — no blank page.
    return (
      <div className="mt-4" aria-busy="true">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="mt-4 h-14 w-full rounded-full" />
      </div>
    );
  }

  const venue = ownVenue ?? undefined;
  // R2-3 D4/D5: settings chrome is calm product chrome — it never
  // recolours with venue/look. Event colours live only in the
  // guest preview + look miniatures.
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const baseTheme: VenueTheme =
    event.themeOverride ?? venue?.theme ?? DEFAULT_EVENT_THEME;
  const theme = dark ? toDarkTheme(baseTheme) : baseTheme;
  const previewTheme = (t: VenueTheme) => (dark ? toDarkTheme(t) : t);
  const currentValues = [
    name, date, JSON.stringify(meals), inviteText, JSON.stringify(questions),
    themeKey, deadline, pickMode, approvalExpectation, String(autoApproveClean),
    doorMode,
  ];
  // Changed count is this room's fields only — another room's
  // unsaved edit is not this room's save bar to claim.
  const ROOM_FIELDS: Record<SettingsRoomId, number[]> = {
    home: [0, 1], night: [2, 10], invitation: [3, 5],
    guests: [4, 6, 7, 8, 9],
  };
  const changedCount = snapshot.length
    ? ROOM_FIELDS[room].filter((i) => currentValues[i] !== snapshot[i]).length
    : 0;

  const hallProps = {
    isDemo, theme, event, venues: pickerVenues, venue, seatingNow, seatingArmedFor,
    seatingBusy, bookedSeatCount, toggleSeating, newVenueId, setNewVenueId,
    setVenueChangeArmed, venueChangeArmed, venueChanging, changeVenue, photo,
    uploadingPhoto, photoFileRef, onPhoto, removePhoto, tables, layoutLocked,
    editingMap, setEditingMap, mapSaving, mapSaved, mapEditArmed,
    setMapEditArmed, saveMap,
  };
  const saveBar = (
    <SettingsSaveBar changedCount={changedCount} saving={saving} saved={saved}
      save={save} canSave={room !== "home" || Boolean(name.trim() && date)} />
  );
  const notices = (
    <>
    {loadFailed && <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} />}
    <SettingsHeaderSection notice={notice}
      onDismissNotice={() => setNotice(null)} saved={saved}
      dateChangedNote={dateChangedNote} movedGuests={movedGuests} />
    </>
  );

  // Transform4: one instance per room, only its own fields.
  if (room === "home") {
    return (
      <div data-settings-room="home">
        {notices}
        <SettingsNameDateSection name={name} setName={setName} date={date} setDate={setDate} originalDate={originalDate} />
        {saveBar}
        {/* Danger zone last, alone, in the occasion's home. */}
        <section id="settings-delete" className="chrome-border mt-16 scroll-mt-24 border-t pt-8">
          <p className="eyebrow chrome-danger-text">{dict.dangerZone}</p>
          <h2 className="chrome-title mt-1 text-xl">{dict.deleteEvent}</h2>
          <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{dict.deleteEventWhat}</p>
          <button type="button" onClick={deleteThisEvent} disabled={deleting} aria-busy={deleting}
            className={`pill-action mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold ${deleting ? "btn-shimmer" : "disabled:opacity-50"} ${deleteArming ? "btn-danger-armed" : ""}`}
            style={deleteArming ? undefined : { borderColor: "var(--chrome-danger)", color: "var(--chrome-danger)" }}>
            {deleting ? (
              <span className="inline-flex items-center gap-2"><PendingSpinner />{dict.pendingDeletingEvent}</span>
            ) : deleteArming ? dict.deleteEventConfirm : dict.deleteEvent}
          </button>
        </section>
      </div>
    );
  }
  if (room === "invitation") {
    return (
      <div data-settings-room="invitation">
        {notices}
        <section className="mt-6" aria-label={dict.journeyStepAnytime}>
          <EditAnytimeNote dict={dict} eventType={event.eventType} />
        </section>
        <SettingsInviteTextSection inviteText={inviteText} setInviteText={setInviteText} />
        <WeddingFilmSettingsSection eventId={eventId} theme={theme} hasVenue={event.venueId !== null} venuePhoto={photo}
          eventName={name} eventDate={date ? new Date(date).toISOString() : event.date}
          venueLine={venue ? venueName(venue, lang) : ""} eventType={event.eventType}
          previewEvent={event} previewVenue={venue ?? null}
          designExtras={<>
            <SettingsInvitationLookSection venue={venue} previewTheme={previewTheme}
              themeKey={themeKey} setThemeKey={setThemeKey} customTheme={event.themeOverride} />
            <div id="settings-identity" className="scroll-mt-24">
              <IdentityOverridesSection eventId={eventId} eventName={event?.name ?? name}
                hasLookOverride={themeKey !== "venue"} />
            </div>
          </>}
          onNameSaved={(savedName) => {
            setName(savedName);
            setEvent((e) => e ? { ...e, name: savedName } : e);
            setSnapshot((prev) => prev.map((v, i) => i === 0 ? savedName : v));
          }} />
        {saveBar}
      </div>
    );
  }
  if (room === "guests") {
    return (
      <div data-settings-room="guests">
        {notices}
        <SettingsQuestionsSection questions={questions} setQuestions={setQuestions} />
        {(event.mealOptions.length > 0 || seatingNow) && (
          <section id="settings-deadline" className="chrome-card mt-4 scroll-mt-24 p-5">
            <span className="eyebrow chrome-ink-2">{dict.numbersDeadline}</span>
            <span className="chrome-ink-3 mt-1 block text-xs">{dict.numbersDeadlineWhy}</span>
            <input type="datetime-local" value={deadline} aria-label={dict.numbersDeadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="chrome-input mt-2 w-full px-3 py-2 text-sm" />
            {deadlineAffected.length > 0 && (
              <p className="mt-2 text-sm font-semibold">
                {dict.deadlineAffected.replace("{names}", deadlineAffected.join(", "))}
              </p>
            )}
          </section>
        )}
        {!approvalsFailed && <SettingsGuestsSection seatingNow={seatingNow} generalLink={event.linkMode === "general"} pickMode={pickMode}
          setPickMode={setPickMode} originalPickMode={originalPickMode}
          pendingRequests={pendingRequests} disposition={disposition}
          setDisposition={setDisposition} dispositionMessage={dispositionMessage}
          setDispositionMessage={setDispositionMessage}
          approvalExpectation={approvalExpectation}
          setApprovalExpectation={setApprovalExpectation}
          autoApproveClean={autoApproveClean} setAutoApproveClean={setAutoApproveClean}
          guestCount={guestCount} confirmedCount={confirmedCount} />}
        <div id="settings-disposition" className="scroll-mt-24">
          <DeadlineDispositionForm eventId={eventId}
            initialValue={event.deadlineDisposition ?? "decline"} baseTheme={baseTheme} />
        </div>
        {saveBar}
      </div>
    );
  }
  return (
    <div data-settings-room="night">
      {notices}
      <SettingsHallSection {...hallProps} part="hall" />
      <SettingsMealsSection meals={meals} setMeals={setMeals}
        mealCounts={mealCounts} mealDeleteArmed={mealDeleteArmed}
        setMealDeleteArmed={setMealDeleteArmed} setRemovedMealNames={setRemovedMealNames}
        seatingNow={seatingNow} />
      <SettingsHallSection {...hallProps} part="place-map" />
      <SettingsDoorSection doorMode={doorMode} setDoorMode={setDoorMode}
        originalDoorMode={originalDoorMode} doorStarted={doorStarted}
        doorModeChanged={doorModeChanged}
        simpleConfirmation={isSimpleConfirmation({
          eventType: event.eventType, doorMode,
          hasSeating: seatingNow, mealCount: meals.length,
        })} />
      <WalkinPolicyForm eventId={eventId} initialValue={event.walkinPolicy ?? "host-decides"} />
      <SeparateHallsSection eventId={eventId} initialValue={event.hallSections ?? null} />
      {saveBar}
    </div>
  );
}
