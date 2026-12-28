/**
 * Settings actions (row 5, slice 5G): delete, save, venue change,
 * seating toggle, map save, photo upload/remove — extracted verbatim
 * from SettingsForm as a per-render factory (row-4 invite-actions
 * precedent). SettingsForm owns every piece of state and the load;
 * this factory only closes over the current values + setters, so
 * hook order and the save path are unchanged. Client-only module:
 * never import it from a server component.
 */
import type { Dispatch, SetStateAction } from "react";
import { hostFetch } from "@/lib/host-client";
import { resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import type { DoorMode, Event, TableSpec, Venue } from "@/lib/types";
import { translateKnownMessage, seatNoun, guestNoun, type Dict, type Lang } from "@/lib/i18n-client";
import { noticeForCode } from "@/lib/error-ui";
import { hasArabicScript, hasLatinLetters } from "@/lib/sanitize";
import { INVITATION_LOOKS } from "@/lib/shared/hall-identity";
import { isSameEventInstant } from "@/lib/shared/settings-date";
import { buildSettingsPatch, mealsChanged } from "./settings-patch";

type Notice = { title: string; reason?: string; action?: string } | null;

export interface SettingsActionsDeps {
  eventId: string;
  ownVenue: Venue | null;
  dict: Dict;
  lang: Lang;
  event: Event | null;
  seatingNow: boolean;
  load: () => Promise<void>;
  name: string;
  date: string;
  meals: { en: string; ar: string }[];
  inviteText: string;
  aiApproved: boolean;
  setAiApproved: Dispatch<SetStateAction<boolean>>;
  questions: string[];
  themeKey: string;
  setSaving: Dispatch<SetStateAction<boolean>>;
  setSaved: Dispatch<SetStateAction<boolean>>;
  removedMealNames: string[];
  setRemovedMealNames: Dispatch<SetStateAction<string[]>>;
  deadline: string;
  originalDeadline: string;
  setDeadlineAffected: Dispatch<SetStateAction<string[]>>;
  doorMode: DoorMode;
  originalDoorMode: DoorMode;
  setDoorModeChanged: Dispatch<
    SetStateAction<{ from: DoorMode; to: DoorMode } | null>
  >;
  pickMode: "instant" | "approval";
  originalPickMode: "instant" | "approval";
  approvalExpectation: string;
  originalExpectation: string;
  autoApproveClean: boolean;
  originalAutoClean: boolean;
  pendingRequests: number;
  setPendingRequests: Dispatch<SetStateAction<number>>;
  disposition: "approve-clean" | "approve-all" | "decline-all" | null;
  setDisposition: Dispatch<
    SetStateAction<"approve-clean" | "approve-all" | "decline-all" | null>
  >;
  dispositionMessage: string;
  setDateChangedNote: Dispatch<SetStateAction<boolean>>;
  mealCounts: Record<string, number>;
  deleteArming: boolean;
  setDeleteArming: Dispatch<SetStateAction<boolean>>;
  setDeleting: Dispatch<SetStateAction<boolean>>;
  newVenueId: string;
  venueChangeArmed: boolean;
  setVenueChangeArmed: Dispatch<SetStateAction<boolean>>;
  setVenueChanging: Dispatch<SetStateAction<boolean>>;
  layoutLocked: boolean;
  setMovedGuests: Dispatch<SetStateAction<string[]>>;
  seatingArmedFor: boolean | null;
  setSeatingArmedFor: Dispatch<SetStateAction<boolean | null>>;
  setSeatingBusy: Dispatch<SetStateAction<boolean>>;
  setMapSaving: Dispatch<SetStateAction<boolean>>;
  setMapSaved: Dispatch<SetStateAction<boolean>>;
  setEditingMap: Dispatch<SetStateAction<boolean>>;
  setPhoto: Dispatch<SetStateAction<string | null>>;
  setUploadingPhoto: Dispatch<SetStateAction<boolean>>;
  setNotice: Dispatch<SetStateAction<Notice>>;
  /** Loaded originals — the save sends only what moved. */
  original: {
    name: string;
    meals: { en: string; ar: string }[];
    inviteText: string;
    questions: string[];
    themeKey: string;
  };
}

export function createSettingsActions(deps: SettingsActionsDeps) {
  const {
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
    setEditingMap, setPhoto, setUploadingPhoto, setNotice, original,
  } = deps;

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
      const data = await res.json().catch(() => ({})) as { ok?: unknown };
      if (!res.ok || data.ok !== true) {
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

  // v2.8 Wave 2 (§c.4) disposition, split from save() at its
  // natural seam (row 5, slice 5G): runs only after a successful
  // Approval -> Instant save with a pending queue.
  async function applyPendingDisposition() {
    // v2.8 Wave 2 (§c.4): Approval → Instant with a pending queue —
    // the host picked a disposition on the switch screen, and the
    // queue is empty afterwards by construction. "Approve the clean
    // ones" approves clean picks, then declines the rest with the
    // host's message; "approve all" approves every non-blocked pick
    // (blocked ones are declined with the rule reason); "decline
    // all" declines every pending request with the message.
    if (originalPickMode === "approval" && pickMode === "instant" && pendingRequests > 0 && disposition) {
      const reason = dispositionMessage.trim() || null;
      const bulks = disposition === "approve-clean"
        ? [{ bulk: "approve-clean" }, { bulk: "decline-all", reason }]
        : disposition === "approve-all"
          ? [{ bulk: "approve-all" }]
          : [{ bulk: "decline-all", reason }];
      // Every bulk answer is checked: a refused/malformed answer
      // must never zero the queue on screen while requests still
      // wait. The disposition stays chosen, so saving again is
      // the in-place retry; the count shown is the server's own
      // leftPending when it gave one.
      let leftPending: number | null = null;
      for (const body of bulks) {
        const res = await hostFetch(`/api/events/${eventId}/approvals`, eventId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => null) as
          { leftPending?: unknown } | null;
        if (!res.ok || typeof data?.leftPending !== "number") {
          if (typeof data?.leftPending === "number") {
            setPendingRequests(data.leftPending);
          }
          setNotice({
            title: dict.errorTitle,
            reason: dict.errorWhy,
            action: dict.errorNext,
          });
          return;
        }
        leftPending = data.leftPending;
      }
      setPendingRequests(leftPending ?? 0);
      if (leftPending === 0) setDisposition(null);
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
    const patchInput = () => ({
      name, dateMoved: Boolean(date && event && !isSameEventInstant(date, event.date)), date,
      meals, inviteText, aiApproved, questions, themeKey,
      themeOverride: null, confirmMealRemoval: removedMealNames.length > 0,
      deadline, originalDeadline, doorMode, originalDoorMode,
      pickMode, originalPickMode, approvalExpectation, originalExpectation,
      autoApproveClean, originalAutoClean, original,
    });
    if (mealsChanged(patchInput()) && meals.some((m) => hasArabicScript(m.en.trim()))) {
      setNotice({
        title: dict.errorTitle,
        reason: dict.mealNameEnScript,
        action: dict.errorNext,
      });
      return;
    }
    if (mealsChanged(patchInput()) && meals.some((m) => m.ar.trim() !== "" && hasLatinLetters(m.ar.trim()))) {
      setNotice({
        title: dict.errorTitle,
        reason: dict.mealNameArScript,
        action: dict.errorNext,
      });
      return;
    }
    // Month-later rule: only a date MOVED to the past is refused.
    // A finished night's stored date is past by definition — the
    // host fixing its name or thank-you words must not be blocked
    // by a field they never touched (server enforces the same).
    const dateMoved = Boolean(date && event && !isSameEventInstant(date, event.date));
    // Numbers-deadline lifecycle (D3): a moved deadline after the
    // event is refused in the host's language first; the server
    // enforces the same verdict before writing. Wall-time compare.
    const deadlineNotice = { title: dict.numbersDeadline,
      reason: dict.deadlineAfterEventWhy, action: dict.errorNext };
    if (deadline && deadline !== originalDeadline && date &&
        deadline.slice(0, 16) > date.slice(0, 16)) {
      setNotice(deadlineNotice);
      return;
    }
    if (dateMoved && new Date(date).getTime() < Date.now() - 60_000) {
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
      // R2-3 H1: themeKey is "venue" (hall's own), a named
      // invitation-look id, or "custom" (an unknown stored
      // override, preserved exactly). Legacy venue-id keys still
      // resolve so no stored choice is silently cleared.
      const themeOverride =
        themeKey === "venue"
          ? null
          : themeKey === "custom"
            ? (event?.themeOverride ?? null)
            : (INVITATION_LOOKS.find((l) => l.id === themeKey)?.theme ??
              // Legacy venue-id key: only the own venue's theme is
              // at hand (picker options carry id+name only).
              (ownVenue?.id === themeKey ? ownVenue.theme : null));
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // Transform4: only changed fields ride (settings-patch) —
        // a room instance can never clobber another room's edit.
        body: JSON.stringify(
          buildSettingsPatch({ ...patchInput(), themeOverride }),
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Door mode (design §7): the door has started, so the rule
        // is frozen — the server refused with 409 DOOR_MODE_LOCKED.
        // Say so plainly (the lock reason, in the host's language)
        // and re-read, so the control shows the locked state; this
        // is NOT the meal-removal 409 below.
        if ((data as { code?: string }).code === "DEADLINE_AFTER_EVENT") {
          setNotice(deadlineNotice);
          return;
        }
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
      if (!data || typeof data !== "object" ||
          !(data as { event?: unknown }).event ||
          typeof (data as { event?: unknown }).event !== "object") {
        // A 200 without the saved event proves nothing was saved.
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
      await applyPendingDisposition();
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
      if (!Array.isArray(data.moved) ||
          !(data as { event?: unknown }).event) {
        setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
        await load();
        return;
      }
      setMovedGuests(
        (data.moved as { guestName: string }[]).map((m) => m.guestName),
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
      if (!Array.isArray((data as { unseated?: unknown }).unseated) ||
          (data as { seating?: unknown }).seating !== target) {
        // Malformed 200: do not claim the toggle landed (the
        // unseated list would read as "nobody lost a seat").
        setNotice(noticeForCode(dict, undefined, 0));
        await load();
        return;
      }
      const unseated = (data as { unseated: { guestName: string }[] })
        .unseated.map((u) => u.guestName);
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
        return null;
      }
      if (!Array.isArray(data.moved) || !Array.isArray(data.released) ||
          !Array.isArray(data.previousLayout)) {
        setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
        await load();
        return null;
      }
      setMovedGuests(
        (data.moved as { guestName: string }[]).map((m) => m.guestName),
      );
      setEditingMap(false);
      setMapSaved(true);
      await load();
      // Wave 4 W4-03: undo facts for the consequence sheet.
      return {
        previousLayout: data.previousLayout as TableSpec[],
        released: (data.released as {
          guestId: string; guestName: string; tableLabel: string;
          seatLabel: string; meal: string | null;
        }[]),
      };
    } catch {
      setNotice({ title: dict.errorTitle, reason: dict.errorWhy, action: dict.errorNext });
      return null;
    } finally {
      setMapSaving(false);
    }
  }

  async function onPhoto(file: File | undefined) {
    const venue = ownVenue;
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
      // Event context + CSRF (hostFetch): the venue-photo gate
      // refuses a bare call — shared hall needs the event to attach
      // its copy-on-write clone, account path needs the CSRF header.
      const res = await hostFetch(`/api/venues/${venue.id}/photo?eventId=${eventId}`, eventId, {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(
        typeof data.error === "string" ? data.error : dict.error);
      if (typeof data.photo !== "string" || !data.photo) {
        throw new Error(dict.error);
      }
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
    const venue = ownVenue;
    if (!venue) return;
    setNotice(null);
    try {
      const res = await hostFetch(`/api/venues/${venue.id}/photo?eventId=${eventId}`, eventId, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      // A refused removal is not a removal: guests keep seeing the
      // photo until the server confirms, so the screen must too.
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : dict.error);
      if (data.photo !== null) throw new Error(dict.error);
      setPhoto(null);
    } catch (err) {
      setNotice({
        title: dict.errorTitle,
        reason: err instanceof Error ? translateKnownMessage(err.message, dict) : dict.errorWhy,
        action: dict.errorNext,
      });
    }
  }

  return {
    deleteThisEvent,
    save,
    changeVenue,
    toggleSeating,
    saveMap,
    onPhoto,
    removePhoto,
  };
}
