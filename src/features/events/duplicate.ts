/**
 * Duplicate an event (v1.4, Variant 1 from the creative-launch brief).
 *
 * Feature boundaries row 5, slice 5E: moved verbatim from
 * src/lib/duplicate.ts into the events feature, behind the public
 * index. Sibling wiring: createEventWithHostSecret / deleteEvent /
 * getEvent / updateEventSettings are events-feature siblings, and
 * R2 forbids a sibling value import, so they come through the
 * retained @/lib/events shim (settings.ts precedent); the guest
 * list comes through the retained @/lib/guests shim (R3). The
 * bindings resolve at call time, never at module load.
 *
 * Server-only: imports the database (via the shims) — client
 * components must never import the feature index that re-exports
 * this (1d lesson).
 *
 * One click copies a finished event into a NEW event: the setup carries
 * over (venue shape + theme, meal options EN+AR, invitation text, RSVP
 * questions, link mode, seat cap, general-link open/closed), and the
 * guest list carries over ONLY when the host ticks the box — names and
 * party sizes only.
 *
 * What NEVER carries over, by construction (the new event is built
 * fresh, nothing is copied row-for-row):
 * - bookings, holds, check-ins, guest statuses — copied guests are
 *   created INVITED with no seats and no check-in time (saveGuests
 *   only ever creates fresh guests);
 * - invitation tokens and entry codes — saveGuests mints new ones;
 * - the host secret — createEventWithHostSecret provisions a fresh
 *   256-bit secret for the new event; the old hash stays with the old
 *   event;
 * - the recovery code and the deputy (v2.6, P0-1) — the copy gets a
 *   FRESH recovery code; the old code and the old deputy stay with the
 *   old event. The numbers deadline (v2.6, P1-4) does not carry over
 *   either: a new event gets a new deadline.
 * - Phase 4 (O3, decision D6): pickMode, autoApproveClean and
 *   approvalExpectation DO carry over now — Templates always carried
 *   them, Duplicate dropped them (the copy silently got the
 *   'instant' default), and the home surfaces Duplicate on every
 *   card, so the gap became visible on every reuse. The never-carry
 *   list below is unchanged: bookings, holds, check-ins, statuses,
 *   tokens, codes, host secret, recovery, deputy, deadline.
 * - v2.12 (Wave 3, Worker C): the VIP flag DOES carry over, with
 *   the guest row (is_vip, migration 007) — a VIP stays a VIP next
 *   year; their seat does not, because no seat carries over.
 * - the date-bound film phase (slice D1): ceremony/film settings
 *   DO carry as a deep copy (design, showInCeremony, photos,
 *   programme, music, practical rows, gifts, hall choice — see
 *   filmForDuplicate), never by reference, but phaseMode resets to
 *   auto and saveTheDateUntil clears, so the copy cannot open as
 *   last year's thank-you. No guest data, secret or door
 *   credential lives in the film shape, so none can carry.
 * - the old date and the old name — both must be supplied new, and
 *   this function refuses an empty name or an unreadable date, so a
 *   copy can never go live still saying last year's date.
 *
 * The copy itself is the draft: no event row exists until the host has
 * supplied a new name and date (the duplicate screen holds the
 * pre-filled setup until then). There is deliberately no stored
 * "draft" status — an event with no name and no date cannot be
 * created, so nothing can go live unreviewed.
 */
import {
  createEventWithHostSecret,
  deleteEvent,
  getEvent,
  updateEventSettings,
} from "@/lib/events";
import { listGuests, saveGuests } from "@/lib/guests";
// Slice D1: ceremony/film settings copy through the retained shim
// (R3 forbids importing the wedding-film feature index here).
import { getWeddingFilm, saveWeddingFilm } from "@/lib/wedding-film-store";
import { filmForDuplicate } from "@/lib/shared/wedding-film";
import { cleanText, isRealDateTime } from "@/lib/sanitize";
import type { Event } from "@/lib/types";

export interface DuplicateEventInput {
  /** The new name — required, never the old one. */
  name: string;
  /** The new date — required, never the old one. */
  date: string;
  /** Copy the guest list too (names + party sizes only). */
  withGuests?: boolean;
  /** An AI-approved invitation draft overrides the source's
   * invite text for the copy only — the source event is untouched
   * (Direction 3, shell: the duplicate page has no invite field,
   * so the approved draft rides the duplicate POST instead). */
  inviteText?: string;
}

export function duplicateEvent(
  sourceId: string, input: DuplicateEventInput, opts: { issueHostSecret: false },
): Promise<{ event: Event; hostSecret: null; recoveryCode: null }>;
export function duplicateEvent(
  sourceId: string, input: DuplicateEventInput, opts?: { issueHostSecret?: true },
): Promise<{ event: Event; hostSecret: string; recoveryCode: string }>;
export async function duplicateEvent(
  sourceId: string,
  input: DuplicateEventInput,
  opts?: { issueHostSecret?: boolean },
): Promise<{ event: Event; hostSecret: string | null; recoveryCode: string | null }> {
  const source = await getEvent(sourceId);
  if (!source) throw new Error("Event not found");
  const name = cleanText(input.name);
  if (!name) throw new Error("Name is required");
  if (!isRealDateTime(input.date)) {
    throw new Error("That date could not be read — pick it from the calendar");
  }
  // A copy with a past date would be "finished" the moment it is
  // created — the review step would have failed silently. The duplicate
  // flow's whole point is a NEW upcoming event, so the service refuses
  // a past date here (the plain create route keeps its own behaviour).
  if (new Date(input.date).getTime() < Date.now()) {
    throw new Error("That date is in the past.");
  }
  // The setup is copied field by field — never the whole row, so the
  // new event gets its own id, its own hall (fresh FREE seats) and its
  // own host secret, and nothing else can leak across.
  const copyInput = {
    name,
    date: input.date,
    venueId: source.venueId,
    linkMode: source.linkMode,
    generalOpen: source.generalOpen,
    // Door mode (full-team round, Phase 2, design §7): the mode is
    // a setting, not a booking — a duplicated event inherits it,
    // like pickMode. Bookings, holds, check-ins, tokens and codes
    // never carry over (existing duplicate rule, unchanged).
    doorMode: source.doorMode,
    // Phase 4 (O3, D6): pickMode carries too — Templates always
    // carried it, Duplicate dropped it and the copy silently got
    // the 'instant' default. insertEventRows writes
    // input.pickMode ?? "instant", so passing the source value is
    // the whole fix for this one.
    pickMode: source.pickMode,
    // Phase 3 (M2): the preset label carries over (a label only —
    // behaviour follows the data). A hall-less source duplicates
    // hall-less: venueId null now flows through creation.
    eventType: source.eventType,
    seatCap: source.seatCap,
    mealOptions: source.mealOptions,
    mealOptionsAr: source.mealOptionsAr,
    // An AI-approved draft (duplicate page) replaces the source's
    // invitation text for the copy; otherwise the source's carries.
    inviteText: input.inviteText?.trim() ? input.inviteText.trim() : source.inviteText ?? undefined,
    customQuestions: source.customQuestions,
    themeOverride: source.themeOverride,
  };
  const { event, hostSecret, recoveryCode } = opts?.issueHostSecret === false
    ? await createEventWithHostSecret(copyInput, { issueHostSecret: false })
    : await createEventWithHostSecret(copyInput);
  // Phase 4 (O3, D6): autoApproveClean + approvalExpectation are
  // settings, not creation fields — the same split as the template
  // client fill, so the same all-or-nothing rule: they land
  // right after creation, and if the patch fails the half-copied
  // event is deleted instead of going live with the wrong rules.
  try {
    await updateEventSettings(
      event.id,
      {
        autoApproveClean: source.autoApproveClean,
        approvalExpectation: source.approvalExpectation,
      },
      "host",
    );
  } catch (err) {
    await deleteEvent(event.id);
    throw err;
  }
  // Slice D1: the ceremony/film setup carries as a deep copy on
  // the NEW event (re-validated + EXIF-stripped by the store, like
  // a host save). All-or-nothing, same rule as the settings patch
  // above: a refused film copy deletes the half-made event rather
  // than going live silently missing the host's photos/programme.
  const sourceFilm = await getWeddingFilm(sourceId);
  if (sourceFilm) {
    try {
      const saved = await saveWeddingFilm(event.id, filmForDuplicate(sourceFilm));
      if (!saved.ok) throw new Error(`Ceremony copy refused: ${saved.reason}`);
    } catch (err) {
      await deleteEvent(event.id);
      throw err;
    }
  }
  if (input.withGuests) {
    // Living Demo (migration 020): sample guests are demo fixtures,
    // not a guest list — they never carry to a copy. A duplicated
    // demo starts with a real, empty guest list.
    const guests = (await listGuests(sourceId)).filter((g) => !g.isSample);
    try {
      await saveGuests(
        event.id,
        guests.map((g) => ({
          name: g.name,
          partySize: g.partySize,
          // v2.5: phone + group carry over with the guest list — they
          // are contact details, not bookings. Tokens, codes, statuses
          // and seats never carry over (see the header comment).
          phone: g.phone,
          group: g.group,
          // v2.12 (Wave 3, Worker C): the VIP flag carries with the
          // guest row — a VIP stays a VIP on the copy.
          isVip: g.isVip,
        })),
      );
    } catch (err) {
      // Access slice 3: the copy is a new draft — a guest list
      // crossing the draft hard cap refuses by name inside
      // saveGuests, and the half-made copy is removed rather
      // than left as an orphan draft (all-or-nothing, as above).
      await deleteEvent(event.id);
      throw err;
    }
  }
  // The creation-time object predates the settings patch above, so
  // it still reads the defaults — re-read, like the template client
  // fill does, so the caller (and the duplicate route's response)
  // sees the carried pickMode / autoApproveClean /
  // approvalExpectation.
  const fresh = await getEvent(event.id);
  return { event: fresh ?? event, hostSecret, recoveryCode };
}
