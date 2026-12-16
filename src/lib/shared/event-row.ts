/**
 * Event row shaping (feature boundaries row 5, slice 5B; D-5-6
 * shared piece, pulled forward from 5C because D-5-4's shared
 * event-listing core maps rows through here and shared code may
 * never import the events feature — R5).
 *
 * Pure, client-safe leaf: DEFAULT_MEAL_AR + the meal-AR repair,
 * mapEvent (stored row -> Event) and publicEvent (Event ->
 * PublicEvent, the PIN-stripping shape). Moved verbatim from
 * src/lib/events.ts; the only change is the repair loop split into
 * repairMealArabic (plan E4 dedupe seam — settings adopted it
 * in 5C, creation in 5F). The events index re-exports
 * these names so shim/app/test callers keep one surface; feature
 * callers that cannot import the index (R3) keep the shim, and
 * shared callers import this leaf directly.
 */
import type { Event, LinkMode, VenueTheme } from "@/lib/types";
import { parseHallSections } from "@/lib/shared/hall-sections";

/**
 * The built-in meals carry their Arabic name (v1.3.1). Used at creation
 * AND at read time: events created before v1.3.1 can carry a blank
 * Arabic name, and the read-time repair in mapEvent fills it here —
 * only where the Arabic field is blank, never over host-entered data.
 * v2.23 (F9): the defaults are dishes now ("Meat dish" / "طبق لحم"),
 * not ingredients. The old "Meat" / "Vegetarian" keys stay: events
 * created before v2.23 stored those names, and their blank Arabic
 * names still repair through this table (meal-repair.test.ts).
 */
export const DEFAULT_MEAL_AR: Record<string, string> = {
  "Meat dish": "طبق لحم",
  "Vegetarian dish": "طبق نباتي",
  Meat: "لحوم",
  Vegetarian: "نباتي",
};

/**
 * Pad + repair the Arabic meal names alongside the English ones:
 * missing entries pad to "", then a blank Arabic name reads the
 * built-in default ("Meat dish" → طبق لحم; the pre-v2.23 "Meat" →
 * لحوم keys stay in DEFAULT_MEAL_AR for the same reason) instead of
 * falling back to English in the Arabic UI. ONLY blanks are filled
 * — a host-entered Arabic name is never overwritten. Read-time
 * only, so the stored row is untouched until the host next saves
 * Settings (which then persists the repaired values naturally).
 * Mutates and returns mealOptionsAr, exactly as the inline loop in
 * mapEvent did (v1.3.1/v1.4 repair).
 */
export function repairMealArabic(
  mealOptions: string[],
  mealOptionsAr: string[],
): string[] {
  while (mealOptionsAr.length < mealOptions.length) mealOptionsAr.push("");
  for (let i = 0; i < mealOptions.length; i++) {
    if (!mealOptionsAr[i]) mealOptionsAr[i] = DEFAULT_MEAL_AR[mealOptions[i]] ?? "";
  }
  return mealOptionsAr;
}

export function mapEvent(r: Record<string, unknown>): Event {
  const mealOptions: string[] = JSON.parse(
    (r.meal_options as string) || '["Meat dish","Vegetarian dish"]',
  );
  const mealOptionsAr: string[] = repairMealArabic(
    mealOptions,
    JSON.parse((r.meal_options_ar as string) || "[]"),
  );
  return {
    id: r.id as string,
    name: r.name as string,
    date: r.date as string,
    venueId: (r.venue_id as string | null) ?? null,
    // Phase 3 (M1, migration 016): the preset label, null for every
    // existing event (the column arrives with 016; a database
    // migrated with only 000 has no such column — SELECT * simply
    // omits it, so null is the honest read there, same pattern as
    // ownerAccountId above).
    eventType: (r.event_type as string | null) ?? null,
    linkMode: r.link_mode as LinkMode,
    generalOpen: (r.general_open as number) === 1,
    seatCap: (r.seat_cap as number | null) ?? null,
    mealOptions,
    mealOptionsAr: mealOptionsAr.slice(0, mealOptions.length),
    inviteText: (r.invite_text as string | null) ?? null,
    themeOverride: r.theme_override
      ? (JSON.parse(r.theme_override as string) as VenueTheme)
      : null,
    customQuestions: JSON.parse((r.custom_questions as string) || "[]"),
    doorPin: (r.door_pin as string | null) ?? null,
    status: r.status as string,
    createdAt: r.created_at as string,
    numbersDeadline: (r.numbers_deadline as string | null) ?? null,
    pickMode: (r.pick_mode as string) === "approval" ? "approval" : "instant",
    // Door mode (full-team round, Phase 2): the column arrives with
    // migration 013; a database migrated with only 000 has no such
    // column — SELECT * simply omits it, so 'qr' is the honest read
    // there (same pattern as ownerAccountId above). 'qr' is also the
    // safe read for any unrecognised stored value.
    doorMode: (r.door_mode as string) === "name-list" ? "name-list" : "qr",
    // Wave 4 Slice 4 (migration 032): absent column / unknown value
    // reads 'host-decides' — the safe default, never door-admits.
    walkinPolicy:
      r.walkin_policy === "door-admits" || r.walkin_policy === "closed"
        ? r.walkin_policy
        : "host-decides",
    approvalExpectation: (r.approval_expectation as string | null) ?? null,
    generalLinkOpens: (r.general_link_opens as number | null) ?? 0,
    autoApproveClean: (r.auto_approve_clean as number | null) === 1,
    // Full-team round, Phase 2, feature #3 (migration 014): what
    // the numbers deadline does to still-waiting requests.
    // Normalised — only 'approve-clean' opts in; anything else
    // (including a hand-edited value) reads as 'decline', the safe
    // default. A database migrated with only 000 has no such
    // column — SELECT * simply omits it, so null reads 'decline'.
    deadlineDisposition:
      (r.deadline_disposition as string | null) === "approve-clean"
        ? "approve-clean"
        : "decline",
    // v2.11: the column arrives with migration 001; a database
    // migrated with only 000 (migration tests) has no such column —
    // SELECT * simply omits it, so null is the honest read there.
    ownerAccountId: (r.owner_account_id as string | null) ?? null,
    // E11 (043): absent column / corrupt JSON reads null = one hall.
    hallSections: parseHallSections(r.hall_sections ?? null),
  };
}

/**
 * The shape of an event that may leave the server (v2.5.1, P0).
 *
 * The v2.5 door PIN leaked because every route returned the internal
 * Event verbatim: GET /api/events (listEvents), GET /api/events/[id],
 * GET /api/events/[id]/public, GET /api/invite/[token], and the
 * Duplicate page's server component (which passes its event prop to
 * a client component, so the PIN rode in the RSC flight payload).
 * Every one of those paths now goes through publicEvent(): the PIN
 * value is replaced by a boolean — the door page only ever needs to
 * know a PIN IS set, never what it is. A host-authenticated request
 * gets the same shape: no UI needs the PIN value itself.
 */
export type PublicEvent = Omit<Event, "doorPin" | "ownerAccountId"> & { doorPinSet: boolean };

export function publicEvent(event: Event): PublicEvent {
  // Eng-B: ownerAccountId is organizer identity, not guest data —
  // it rode every public/invite payload. No client reads it from
  // this shape (server pages use the internal Event), so strip it
  // beside the PIN.
  const { doorPin, ownerAccountId: _ownerAccountId, ...rest } = event;
  return { ...rest, doorPinSet: doorPin !== null };
}

