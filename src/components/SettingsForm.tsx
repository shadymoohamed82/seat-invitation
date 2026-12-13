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
import { useLang } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { PendingSpinner, Skeleton } from "@/components/ui";
import HostGate from "@/components/dashboard/HostGate";
import IdentityOverridesSection from "@/components/settings/IdentityOverridesSection";
import SettingsHeaderSection from "@/components/settings/SettingsHeaderSection";
import SettingsDetailsSection from "@/components/settings/SettingsDetailsSection";
import SettingsHallSection from "@/components/settings/SettingsHallSection";
import WeddingFilmSettingsSection from "@/components/settings/WeddingFilmSection";
import SettingsGroup from "@/components/settings/SettingsGroup";
import SettingsGuestsSection from "@/components/settings/SettingsGuestsSection";
import SettingsDoorSection from "@/components/settings/SettingsDoorSection";
import SettingsAccessSection from "@/components/settings/SettingsAccessSection";
import { createSettingsActions } from "@/components/settings/settings-actions";
import DeadlineDispositionForm from "@/components/DeadlineDispositionForm";
import WalkinPolicyForm from "@/components/settings/WalkinPolicyForm";
import { getHostSecret, hostFetch } from "@/lib/host-client";
import {
  registerAiPanelApproveHandler,
  registerAiPanelViewHandler,
} from "@/lib/ai-panel-bridge";
import { hasSeating, toDarkTheme, type DoorMode, type Event, type TableWithSeats, type Venue, type VenueTheme } from "@/lib/types";

/** ISO date-time → the "YYYY-MM-DDTHH:mm" a datetime-local input needs. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

  // AI assistant (Direction 3, shell): an approved invitation /
  // thank-you draft lands in the invite field — the normal save
  // flow carries it, with aiApproved for the audit row. A reminder
  // has no field here; the panel's composer handles it.
  useEffect(() => {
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
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.querySelector<HTMLInputElement>("input, textarea")?.focus({ preventScroll: true });
      return true;
    });
    return () => {
      unregisterApprove();
      unregisterView();
    };
  }, []);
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

  const {
    deleteThisEvent,
    save,
    changeVenue,
    toggleSeating,
    saveMap,
    onPhoto,
    removePhoto,
  } = createSettingsActions({
    eventId, venues, dict, lang, event, seatingNow, load,
    name, date, meals, inviteText, aiApproved, setAiApproved,
    questions, themeKey, setSaving, setSaved, clearPin, pinInput,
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
  });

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
      <main className="mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8" aria-busy="true">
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
      className="min-h-screen px-4 ai-icon-safe-area pt-6"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-3xl">
        <SettingsHeaderSection
          eventId={eventId}
          eventName={event.name}
          theme={theme}
          notice={notice}
          onDismissNotice={() => setNotice(null)}
          saved={saved}
          dateChangedNote={dateChangedNote}
          movedGuests={movedGuests}
        />
        {/* Details Wave 2 slice 6: settings groups under four
            headings — Event · Guests · Door · Access — delete
            alone at the bottom. Division only: every field, gate
            and save path is the one it was before. */}
        <SettingsGroup groupId="event" theme={theme}>
        <SettingsDetailsSection
          theme={theme}
          venue={venue}
          venues={venues}
          tables={tables}
          previewTheme={previewTheme}
          name={name}
          setName={setName}
          date={date}
          setDate={setDate}
          originalDate={originalDate}
          meals={meals}
          setMeals={setMeals}
          mealCounts={mealCounts}
          mealDeleteArmed={mealDeleteArmed}
          setMealDeleteArmed={setMealDeleteArmed}
          setRemovedMealNames={setRemovedMealNames}
          seatingNow={seatingNow}
          inviteText={inviteText}
          setInviteText={setInviteText}
          questions={questions}
          setQuestions={setQuestions}
          themeKey={themeKey}
          setThemeKey={setThemeKey}
        />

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

        <SettingsHallSection
          theme={theme}
          event={event}
          venues={venues}
          venue={venue}
          seatingNow={seatingNow}
          seatingArmedFor={seatingArmedFor}
          seatingBusy={seatingBusy}
          bookedSeatCount={bookedSeatCount}
          toggleSeating={toggleSeating}
          newVenueId={newVenueId}
          setNewVenueId={setNewVenueId}
          setVenueChangeArmed={setVenueChangeArmed}
          venueChangeArmed={venueChangeArmed}
          venueChanging={venueChanging}
          changeVenue={changeVenue}
          photo={photo}
          uploadingPhoto={uploadingPhoto}
          photoFileRef={photoFileRef}
          onPhoto={onPhoto}
          removePhoto={removePhoto}
          tables={tables}
          layoutLocked={layoutLocked}
          editingMap={editingMap}
          setEditingMap={setEditingMap}
          mapSaving={mapSaving}
          mapSaved={mapSaved}
          mapEditArmed={mapEditArmed}
          setMapEditArmed={setMapEditArmed}
          saveMap={saveMap}
        />
        {/* Wave 4 W4-04: the wedding film — optional for every
            event, the couple's one-link invitation content. */}
        <WeddingFilmSettingsSection eventId={eventId} theme={theme} hasVenue={event.venueId !== null} venuePhoto={photo} />
        </SettingsGroup>

        <SettingsGroup groupId="guests" theme={theme}>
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

        <SettingsGuestsSection
          theme={theme}
          seatingNow={seatingNow}
          pickMode={pickMode}
          setPickMode={setPickMode}
          originalPickMode={originalPickMode}
          pendingRequests={pendingRequests}
          disposition={disposition}
          setDisposition={setDisposition}
          dispositionMessage={dispositionMessage}
          setDispositionMessage={setDispositionMessage}
          approvalExpectation={approvalExpectation}
          setApprovalExpectation={setApprovalExpectation}
          autoApproveClean={autoApproveClean}
          setAutoApproveClean={setAutoApproveClean}
          guestCount={guestCount}
          confirmedCount={confirmedCount}
        />

        {/* What happens to pending seat requests once the numbers
            deadline passes — a guest rule, so it sits with the
            deadline and the dial under Guests (it used to sit
            under "After the night" with the delete zone). Its own
            save is unchanged. */}
        {event && (
          <div id="settings-disposition">
            <DeadlineDispositionForm
              eventId={eventId}
              initialValue={event.deadlineDisposition ?? "decline"}
              baseTheme={baseTheme}
            />
          </div>
        )}
        </SettingsGroup>

        <SettingsGroup groupId="door" theme={theme}>
        <SettingsDoorSection
          theme={theme}
          doorMode={doorMode}
          setDoorMode={setDoorMode}
          originalDoorMode={originalDoorMode}
          doorStarted={doorStarted}
          doorModeChanged={doorModeChanged}
        />
        <WalkinPolicyForm eventId={eventId}
          initialValue={event.walkinPolicy ?? "host-decides"} baseTheme={baseTheme} />
        </SettingsGroup>

        <SettingsGroup groupId="access" theme={theme}>
        <SettingsAccessSection
          theme={theme}
          pinInput={pinInput}
          setPinInput={setPinInput}
          pinSet={pinSet}
          clearPin={clearPin}
          setClearPin={setClearPin}
          save={save}
          saving={saving}
          name={name}
          date={date}
        />
        </SettingsGroup>

        {/* Delete event (v2.2): alone below every group, in
            burgundy — the host must not tap it by accident while
            saving settings. */}
        <section
          id="settings-delete"
          className="mt-10 rounded-2xl border p-5"
          style={{ background: theme.surface, borderColor: `${theme.burgundy}55` }}
        >
          <h2 className="font-serif text-2xl font-semibold">{dict.deleteEvent}</h2>
          <p className="mt-1 text-sm opacity-70">{dict.deleteEventWhat}</p>
          <button
            type="button"
            onClick={deleteThisEvent}
            disabled={deleting}
            aria-busy={deleting}
            className={`mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold ${deleting ? "btn-shimmer" : "disabled:opacity-50"} ${deleteArming ? "btn-danger-armed" : ""}`}
            style={deleteArming ? undefined : { borderColor: `${theme.burgundy}88`, color: theme.burgundy }}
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
