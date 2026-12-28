/**
 * Event creation (feature boundaries row 5, slice 5F LAST; plan
 * E10, Group A) — extracted from the events hub (events.ts, now
 * dissolved) inside the feature, behind the public index.
 * createEvent / createEventWithHostSecret move VERBATIM: no rename,
 * no opts.tx contract change, the ambient-transaction verification
 * is byte-identical (R-4; atomicity pins green before and after).
 * resolveEventCreation splits into resolveNoHallCreation +
 * resolveHallCreation + resolveMealOptions (D4: one meal rule for
 * both branches, reusing shared repairMealArabic);
 * insertEventRows splits into insertEventRow +
 * applyMigrationTolerantColumns and reuses the seating engine's
 * insertLayoutTables (exported on the seating index, routed here
 * through the retained @/lib/venues shim — R3, D-5-8 mechanism).
 * The hall branch adopts shared resolveVenueLayout (D6 dedupe):
 * it validates the stored map even when seatingOff fans out zero
 * tables, exactly as the inline copy did.
 *
 * Server-only: imports the database — client components must
 * never import the feature index that re-exports this (1d lesson).
 *
 * The hall is a plan: tables have (x, y) positions in a 100 × 128
 * plan (stage at the top, entrance at the bottom), so the
 * on-screen twin map is drawn from the same data the booking
 * engine uses. The layout itself lives in shared/demo-layout.ts
 * (single source of truth, with a geometry check); this file only
 * turns it into database rows.
 */
import { getDb, row, withTransaction, nowIso, type DbAdapter } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { getVenue, insertLayoutTables } from "@/lib/venues";
import { provisionHostSecret } from "@/lib/host-auth";
import { provisionRecoveryCode } from "@/lib/host-recovery";
import { HALL_TYPE_DEFAULTS } from "@/lib/shared/layout-generation";
import { mapEvent, repairMealArabic } from "@/lib/shared/event-row";
import { resolveVenueLayout } from "@/lib/shared/venue-layout";
import { getTableColumns } from "@/lib/migrations";
import type { DoorMode, Event, HallSection, LinkMode, TableSpec, VenueTheme } from "@/lib/types";
import { validateHallSections } from "@/lib/shared/hall-sections";
import { validateNumbersDeadline } from "@/lib/shared/numbers-deadline";

export interface CreateEventInput {
  /** v2.6 (P1-4): the venue-numbers deadline (ISO date-time). */
  numbersDeadline?: string | null;
  /**
   * Fixed id for the event. Seeder-only (DEMO_EVENT_ID in ./demo.ts):
   * the hosted demo needs a stable id so its URL and the daily reset
   * target never move. Everything else — the seed script, the UI,
   * duplicate — generates a random id.
   */
  id?: string;
  name: string;
  date: string; // ISO
  /**
   * Phase 3 (M1, migration 016): optional / nullable at the TYPE
   * level only — the runtime still requires a venue in M1
   * (resolveEventCreation throws "Venue not found" for a missing
   * one, exactly as before). M2 relaxes the runtime to accept a
   * null venue for no-hall events; until then no caller may omit
   * it and no behaviour changes.
   *
   * Phase 3 (M2): a null venue IS a no-hall event — resolveEventCreation
   * branches on it (layout: [], no hall-type defaults). Seated callers
   * are untouched: they always pass a venue.
   */
  venueId?: string | null;
  /**
   * Step 6 (integration round, D5): a hall event born with seating
   * OFF — the venue is stored (venue_id set) but NO tables/seats
   * are fanned out, so hasSeating reads false by data, exactly as
   * if the host had created the event seated and then turned
   * seating off in Settings. Only the template client fill passes
   * it (a seating-off template applied through the picker); every
   * other caller omits it and keeps today's behaviour. A null
   * venue + seatingOff is the same as a null venue (no hall).
   */
  seatingOff?: boolean;
  /**
   * Phase 3 (M2): the preset label the event was created as
   * ('annual-dinner' | 'wedding' | 'standing-reception' |
   * 'conference' | 'open-house' | 'custom'). A label only — no
   * reader branches on it; behaviour follows the data (venue_id,
   * meal_options), never the type. Absent = unrecorded (null).
   */
  eventType?: string | null;
  linkMode?: LinkMode;
  /** v2.8 Wave 2 — control dial at creation (§c.1). */
  pickMode?: "instant" | "approval";
  /**
   * Per-event door mode (full-team round, Phase 2, door mode —
   * design §1). 'qr' (default) or 'name-list'. Absent = 'qr': every
   * existing caller keeps today's behaviour.
   */
  doorMode?: DoorMode;
  generalOpen?: boolean;
  seatCap?: number | null;
  mealOptions?: string[];
  mealOptionsAr?: string[];
  inviteText?: string;
  customQuestions?: string[];
  themeOverride?: VenueTheme | null;
  /** E11: opt into men/women separated halls at creation (null/absent = one hall). */
  hallSections?: unknown; // validated by validateHallSections
}

/**
 * Everything createEvent must resolve BEFORE any row is written
 * (P1-8, Wave 5): the venue must exist, its stored map must be
 * drawable, and the defaults (link mode, meals) must be computed.
 * Every failure here is a failure BEFORE a write — the caller can
 * still refuse the creation with nothing to clean up. The only
 * write this performs is the venue catalogue's own idempotent seed
 * (getVenue -> ensureVenues), never a creation row.
 */
interface ResolvedEventCreation {
  eventId: string;
  layout: TableSpec[];
  linkMode: LinkMode;
  generalOpen: boolean;
  mealOptions: string[];
  mealOptionsAr: string[];
}

/**
 * D4: the ONE meal-default rule, both branches. An EXPLICIT []
 * means "no meals" — it must survive here, not silently become
 * the default two; only an OMITTED mealOptions (undefined) falls
 * back to the defaults. Arabic names ride alongside, same order;
 * a missing entry ("") is repaired to the built-in default where
 * one exists (v1.3.1 — a meal stored in one language only would
 * show English in the Arabic UI), never over a host-entered name.
 */
function resolveMealOptions(input: CreateEventInput): {
  mealOptions: string[];
  mealOptionsAr: string[];
} {
  const mealOptions =
    input.mealOptions !== undefined
      ? input.mealOptions
      : ["Meat dish", "Vegetarian dish"];
  const mealOptionsAr = repairMealArabic(
    mealOptions,
    (input.mealOptionsAr ?? []).slice(0, mealOptions.length),
  );
  return { mealOptions, mealOptionsAr };
}

/**
 * Phase 3 (M2): a null venue is a no-hall event — no venue to
 * look up, no hall-type defaults, an empty layout (so
 * insertEventRows fans out zero tables/seats). The link defaults
 * are the plain ones (private, open) — the creation FORM fills
 * preset defaults (wedding → hall, private links, QR door); the
 * service never guesses a type from a missing hall.
 */
function resolveNoHallCreation(input: CreateEventInput): ResolvedEventCreation {
  const { mealOptions, mealOptionsAr } = resolveMealOptions(input);
  return {
    eventId: input.id ?? newId(),
    layout: [],
    linkMode: input.linkMode ?? "private",
    generalOpen: input.generalOpen ?? true,
    mealOptions,
    mealOptionsAr,
  };
}

async function resolveHallCreation(
  input: CreateEventInput,
): Promise<ResolvedEventCreation> {
  const venue = await getVenue(input.venueId as string);
  if (!venue) throw new Error("Venue not found");
  const eventId = input.id ?? newId();
  // v2.6 (P0-5): a hall type pre-fills segment-correct defaults when
  // the caller did not choose: gala/banquet/garden/cabaret stay
  // private. An explicit linkMode always wins over the default.
  // A retired hall type on an old venue row has no defaults entry —
  // the lookup below is undefined and the private default applies.
  const typeDefaults = venue.hallType
    ? HALL_TYPE_DEFAULTS[venue.hallType as keyof typeof HALL_TYPE_DEFAULTS]
    : undefined;
  const linkMode = input.linkMode ?? typeDefaults?.linkMode ?? "private";
  const generalOpen = input.generalOpen ?? typeDefaults?.generalOpen ?? true;
  const { mealOptions, mealOptionsAr } = resolveMealOptions(input);
  // The hall shape comes from the VENUE (v1.2): the venue changes
  // the shape, not just the theme — a round-tables venue builds
  // round tables. resolveVenueLayout (shared, D6) is the one
  // venue -> layout resolution: a stored "cinema" venue
  // (pre-retirement, v2.23) builds its legacy rows A–H, so
  // duplicating an existing cinema event keeps its rows; a custom
  // venue (v2.3) carries its own generated map on the venue row,
  // validated server-side (never trust stored coordinates blindly
  // — a corrupt layout_json must fail creation, not draw a broken
  // map).
  //
  // Step 6 (integration round, D5): seatingOff keeps the venue but
  // fans out ZERO tables — the event is born the way setEventSeating
  // (seating OFF) leaves one: venue_id set, no tables, hasSeating
  // false by data. The venue's stored layout is still validated
  // (resolveVenueLayout runs before the seatingOff branch, exactly
  // as the inline copy validated above its layout choice), and
  // turning seating back on later rebuilds exactly that layout.
  const venueLayout = resolveVenueLayout(venue);
  const layout = input.seatingOff ? [] : venueLayout;
  return { eventId, layout, linkMode, generalOpen, mealOptions, mealOptionsAr };
}

async function resolveEventCreation(input: CreateEventInput): Promise<ResolvedEventCreation> {
  // Numbers-deadline lifecycle (D3): an event is never born with a
  // deadline after itself — refused before any row is written,
  // the same verdict the settings PATCH enforces.
  const deadlineVerdict = validateNumbersDeadline(
    input.numbersDeadline ?? null,
    input.date,
  );
  if (!deadlineVerdict.ok) {
    throw new Error(
      "That deadline is after the event itself — pick a time before it.",
    );
  }
  if (input.venueId == null) return resolveNoHallCreation(input);
  return resolveHallCreation(input);
}

/**
 * The migration-tolerant columns (door_mode, event_type): NOT in
 * the event INSERT, because a database that has not run the
 * migration yet has no such column and creating an event on it
 * must still work (the migration-upgrade tests build events on a
 * 000-only database — same reason the VIP flag is a separate
 * UPDATE in guests.ts). When the column exists the value is
 * written here; when it does not, a requested non-default value
 * is refused loudly instead of silently becoming the default.
 * Statement order is the original insertEventRows order.
 */
async function applyMigrationTolerantColumns(
  tx: DbAdapter,
  input: CreateEventInput,
  eventId: string,
): Promise<void> {
  // Door mode (migration 013): when the column does not exist the
  // default 'qr' is what 013 backfills, and a requested
  // 'name-list' is refused loudly instead of silently becoming
  // 'qr'.
  if (input.doorMode !== undefined) {
    const cols = await getTableColumns(tx, "events");
    if (cols.includes("door_mode")) {
      await tx.prepare(`UPDATE events SET door_mode = ? WHERE id = ?`).run(input.doorMode, eventId);
    } else if (input.doorMode !== "qr") {
      throw new Error("doorMode needs migration 013 — run the migrations first.");
    }
  }
  // Phase 3 (M2): the preset label rides the same pattern as
  // doorMode (migration 016). A requested label on such a database
  // is refused loudly instead of silently becoming null.
  // Link lifetime (migration 037): an event created by this code
  // follows the stated lifetime policy (grandfathered = 0). The
  // column default 1 grandfathers every pre-existing event and
  // any writer that does not name the column. Absent column =
  // pre-037 database, nothing to write.
  {
    const cols = await getTableColumns(tx, "events");
    if (cols.includes("link_lifetime_grandfathered")) {
      await tx.prepare(`UPDATE events SET link_lifetime_grandfathered = 0 WHERE id = ?`).run(eventId);
    }
  }
  // E11 separated halls (migration 043), same tolerant pattern:
  // validated here so a direct caller cannot store a bad pair.
  if (input.hallSections) {
    const sections = validateHallSections(input.hallSections);
    const cols = await getTableColumns(tx, "events");
    if (!cols.includes("hall_sections")) {
      throw new Error("hallSections needs migration 043 — run the migrations first.");
    }
    await tx.prepare(`UPDATE events SET hall_sections = ? WHERE id = ?`).run(JSON.stringify(sections), eventId);
  }
  if (input.eventType !== undefined && input.eventType !== null) {
    const cols = await getTableColumns(tx, "events");
    if (cols.includes("event_type")) {
      await tx.prepare(`UPDATE events SET event_type = ? WHERE id = ?`).run(input.eventType, eventId);
    } else {
      throw new Error("eventType needs migration 016 — run the migrations first.");
    }
  }
}

/** The event row itself + its migration-tolerant columns. */
async function insertEventRow(
  tx: DbAdapter,
  input: CreateEventInput,
  resolved: ResolvedEventCreation,
): Promise<void> {
  const { eventId, linkMode, generalOpen, mealOptions, mealOptionsAr } = resolved;
  // Door mode (full-team round, Phase 2, design §1): the create
  // route's zod schema validates first, but the service refuses a
  // bad value too — a direct caller must never store a mode the
  // readers cannot understand. Same message as the settings path.
  if (input.doorMode !== undefined && input.doorMode !== "qr" && input.doorMode !== "name-list") {
    throw new Error("doorMode must be qr or name-list.");
  }
  await tx.prepare(
    `INSERT INTO events (id, name, date, venue_id, link_mode, general_open, seat_cap, meal_options, meal_options_ar, invite_text, custom_questions, theme_override, numbers_deadline, pick_mode, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    eventId,
    input.name,
    input.date,
    // Phase 3 (M2): a null venue IS the no-hall flag — the column
    // is nullable since migration 016. An undefined venueId reads
    // as null here (older callers omit it); a seated event always
    // passes a real id, so its row is byte-identical to before.
    input.venueId ?? null,
    linkMode,
    generalOpen ? 1 : 0,
    input.seatCap ?? null,
    JSON.stringify(mealOptions),
    JSON.stringify(mealOptionsAr),
    input.inviteText?.trim() ? input.inviteText.trim() : null,
    JSON.stringify(input.customQuestions ?? []),
    input.themeOverride ? JSON.stringify(input.themeOverride) : null,
    input.numbersDeadline ?? null,
    input.pickMode ?? "instant",
    nowIso(),
  );
  await applyMigrationTolerantColumns(tx, input, eventId);
}

/**
 * The event + tables + seats INSERTs, on a transaction the CALLER
 * owns. This is the body createEvent used to run inside its own
 * withTransaction — extracted (not duplicated) so one transaction
 * can cover more than the event alone: the create route runs the
 * custom venue, the event, the host secret and the recovery code in
 * a single transaction (P1-8), and withTransaction FORBIDS nesting,
 * so the inserts must be callable without opening a second one.
 * The final read uses the passed tx directly (not getEvent, which
 * reads through getDb()) so the row is read from this transaction
 * even when no AsyncLocalStorage context is active. Tables/seats
 * fan out through the seating engine's insertLayoutTables — the
 * one layout -> rows writer (its inline copy here was identical).
 */
async function insertEventRows(
  tx: DbAdapter,
  input: CreateEventInput,
  resolved: ResolvedEventCreation,
): Promise<Event> {
  await insertEventRow(tx, input, resolved);
  await insertLayoutTables(tx, resolved.eventId, resolved.layout);
  const createdRow = row<Record<string, unknown>>(
    await tx.prepare(`SELECT * FROM events WHERE id = ?`).get(resolved.eventId),
  );
  if (!createdRow) throw new Error("Event creation failed");
  return mapEvent(createdRow);
}

export async function createEvent(input: CreateEventInput): Promise<Event> {
  const resolved = await resolveEventCreation(input);
  return withTransaction((tx) => insertEventRows(tx, input, resolved));
}

/**
 * Create an event and its host secret in one step. The raw secret is
 * returned ONCE — the caller must show it to the host now (the creation
 * screen shows the host link; only the hash is stored). See host-auth.ts.
 * v2.6 (P0-1): a recovery code is provisioned at the same time and
 * returned ONCE with the secret — the handover checklist shows both,
 * and the code is the host's way back in when the link is lost.
 *
 * ATOMICITY (P1-8, Wave 5): the event + tables + seats, the host
 * secret hash and the recovery hash are written in ONE transaction,
 * so a failure at any of those steps rolls ALL of them back — an
 * event with no usable host setup (or a secret whose raw value was
 * lost to a 500) can no longer exist. The secret/recovery writes
 * join the transaction through getDb()'s AsyncLocalStorage binding
 * (provisionHostSecret / provisionRecoveryCode use getDb(), never
 * their own transaction), which is why they must run inside the
 * same withTransaction callback as the inserts.
 *
 * opts.tx — pass a transaction through (the create route's single
 * transaction, which also covers the custom venue). The caller MUST
 * be inside the withTransaction callback that owns that tx: the
 * secret/recovery writes join it via getDb(), and this function
 * VERIFIES that (getDb() must return the very tx passed in) instead
 * of silently writing outside it. Without opts.tx this function
 * opens its own transaction, exactly as before — every existing
 * caller (demo seed, duplicate, tests) keeps working unchanged.
 */
export function createEventWithHostSecret(
  input: CreateEventInput,
  opts: { tx?: DbAdapter; issueHostSecret: false },
): Promise<{ event: Event; hostSecret: null; recoveryCode: null }>;
export function createEventWithHostSecret(
  input: CreateEventInput,
  opts?: { tx?: DbAdapter; issueHostSecret?: true },
): Promise<{ event: Event; hostSecret: string; recoveryCode: string }>;
export async function createEventWithHostSecret(
  input: CreateEventInput,
  opts?: { tx?: DbAdapter; issueHostSecret?: boolean },
): Promise<{
  event: Event;
  hostSecret: string | null;
  recoveryCode: string | null;
}> {
  // Fail before ANY write: a bad venue or layout refuses here, with
  // no row created at any stage.
  const resolved = await resolveEventCreation(input);
  const run = async (tx: DbAdapter) => {
    const event = await insertEventRows(tx, input, resolved);
    // Slice 6 account authority: an account-born event gets NO
    // host secret and NO recovery code — hashes stay NULL, the
    // account is the only organizer authority. Default (flag off /
    // legacy callers: demo seed, duplicate) issues exactly as before.
    if (opts?.issueHostSecret === false) {
      return { event, hostSecret: null, recoveryCode: null };
    }
    const hostSecret = await provisionHostSecret(event.id);
    if (!hostSecret) throw new Error("Host secret could not be created");
    const recoveryCode = await provisionRecoveryCode(event.id);
    return { event, hostSecret, recoveryCode };
  };
  if (opts?.tx) {
    // The caller's transaction: prove the secret/recovery writes
    // will land in it (getDb() inside this callback must return
    // this same tx) — a tx passed from outside its withTransaction
    // callback would silently split the atomicity, so refuse loudly.
    const ambient = await getDb();
    if (ambient !== opts.tx) {
      throw new Error(
        "createEventWithHostSecret: the passed transaction is not the active one — call it inside that transaction's withTransaction callback.",
      );
    }
    return run(opts.tx);
  }
  return withTransaction(run);
}

