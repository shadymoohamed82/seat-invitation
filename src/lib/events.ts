/**
 * Events and the hall layout.
 *
 * The hall is a plan: tables have (x, y) positions in a 100 × 128 plan
 * (stage at the top, entrance at the bottom), so the on-screen twin map is
 * drawn from the same data the booking engine uses. The layout itself
 * lives in ./layout.ts (single source of truth, with a geometry check);
 * this file only turns it into database rows.
 */
import crypto from "node:crypto";
import { getDb, row, rows, withTransaction, nowIso, type DbAdapter } from "./db";
import { hasSeating } from "./types";
import { newId } from "./tokens";
import { getVenue, cloneCustomVenue, updateCustomVenueLayout } from "./venues";
import { provisionHostSecret, DEMO_EVENT_ID } from "./host-auth";
import { provisionRecoveryCode } from "./host-recovery";
import { DEMO_LAYOUT, LAYOUTS, LEGACY_CINEMA_LAYOUT } from "./shared/demo-layout";
import { validateCustomLayout, layoutTablesToPreview, HALL_TYPE_DEFAULTS } from "./shared/layout-generation";
import { recordAudit, type AuditEntry } from "./audit";
import { getTableColumns } from "./migrations";
import type { CheckInMethod, DoorMode, Event, HallTable, LayoutKind, LinkMode, Seat, SeatView, StoredLayoutKind, TableSpec, TableWithSeats, VenueTheme } from "./types";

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

async function resolveEventCreation(input: CreateEventInput): Promise<ResolvedEventCreation> {
  // Phase 3 (M2): a null venue is a no-hall event — no venue to
  // look up, no hall-type defaults, an empty layout (so
  // insertEventRows fans out zero tables/seats). The link defaults
  // are the plain ones (private, open) — the creation FORM fills
  // preset defaults (wedding → general, name-list door); the
  // service never guesses a type from a missing hall.
  if (input.venueId == null) {
    const eventId = input.id ?? newId();
    const linkMode = input.linkMode ?? "private";
    const generalOpen = input.generalOpen ?? true;
    // Meals: an EXPLICIT [] means "no meals" — it must survive
    // here, not silently become the default two. Only an OMITTED
    // mealOptions (undefined) falls back to the defaults. A caller
    // passing [] before M2 could never reach this branch (the route
    // refused it with min(1)), so no existing caller changes meaning.
    const mealOptions =
      input.mealOptions !== undefined
        ? input.mealOptions
        : ["Meat dish", "Vegetarian dish"];
    const mealOptionsAr = (input.mealOptionsAr ?? []).slice(0, mealOptions.length);
    while (mealOptionsAr.length < mealOptions.length) mealOptionsAr.push("");
    for (let i = 0; i < mealOptions.length; i++) {
      if (!mealOptionsAr[i]) mealOptionsAr[i] = DEFAULT_MEAL_AR[mealOptions[i]] ?? "";
    }
    return { eventId, layout: [], linkMode, generalOpen, mealOptions, mealOptionsAr };
  }
  const venue = await getVenue(input.venueId);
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
  // Phase 3 (M2): an EXPLICIT [] means "no meals", on a hall event
  // exactly as on a no-hall one — only an omitted mealOptions falls
  // back to the defaults (same rule as the no-hall branch above).
  const mealOptions =
    input.mealOptions !== undefined
      ? input.mealOptions
      : ["Meat dish", "Vegetarian dish"];
  // Arabic meal names ride alongside the English ones, same order;
  // a missing entry ("") falls back to the English name at display time.
  const mealOptionsAr = (input.mealOptionsAr ?? []).slice(0, mealOptions.length);
  while (mealOptionsAr.length < mealOptions.length) mealOptionsAr.push("");
  // A meal stored in one language only would show English in the
  // Arabic UI (v1.3.1): the built-in defaults carry their Arabic name,
  // so an event created without Arabic names still reads Arabic.
  for (let i = 0; i < mealOptions.length; i++) {
    if (!mealOptionsAr[i]) mealOptionsAr[i] = DEFAULT_MEAL_AR[mealOptions[i]] ?? "";
  }
  // The hall shape comes from the VENUE (v1.2): the venue changes the
  // shape, not just the theme — a round-tables venue builds round
  // tables. A stored "cinema" venue (pre-retirement, v2.23) builds
  // its legacy rows A–H, so duplicating an existing cinema event
  // keeps its rows; no picker offers that shape any more. A custom
  // venue (v2.3) carries its own generated map on the venue row: use
  // it instead, after validating it server-side (never trust stored
  // coordinates blindly — a corrupt layout_json must fail creation,
  // not draw a broken map).
  //
  // Step 6 (integration round, D5): seatingOff keeps the venue but
  // fans out ZERO tables — the event is born the way setEventSeating
  // (seating OFF) leaves one: venue_id set, no tables, hasSeating
  // false by data. The venue's stored layout is still validated
  // above (the hall design stays honest), and turning seating back
  // on later rebuilds exactly that layout.
  const layout = input.seatingOff
    ? []
    : (venue.layoutJson ??
      (venue.layout === "cinema" ? LEGACY_CINEMA_LAYOUT : LAYOUTS[venue.layout]));
  if (venue.layoutJson) {
    const problems = validateCustomLayout(venue.layoutJson);
    if (problems.length > 0) {
      throw new Error(`This hall cannot be drawn — ${problems[0]}`);
    }
  }
  return { eventId, layout, linkMode, generalOpen, mealOptions, mealOptionsAr };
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
 * even when no AsyncLocalStorage context is active.
 */
async function insertEventRows(
  tx: DbAdapter,
  input: CreateEventInput,
  resolved: ResolvedEventCreation,
): Promise<Event> {
  const { eventId, layout, linkMode, generalOpen, mealOptions, mealOptionsAr } = resolved;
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
  // The mode is NOT in the INSERT above: a database that has not
  // run migration 013 yet has no door_mode column, and creating an
  // event on it must still work (the migration-upgrade tests build
  // events on a 000-only database — same reason the VIP flag is a
  // separate UPDATE in guests.ts). When the column exists the mode
  // is written here; when it does not, the default 'qr' is what 013
  // backfills, and a requested 'name-list' is refused loudly instead
  // of silently becoming 'qr'.
  if (input.doorMode !== undefined) {
    const cols = await getTableColumns(tx, "events");
    if (cols.includes("door_mode")) {
      await tx.prepare(`UPDATE events SET door_mode = ? WHERE id = ?`).run(input.doorMode, eventId);
    } else if (input.doorMode !== "qr") {
      throw new Error("doorMode needs migration 013 — run the migrations first.");
    }
  }
  // Phase 3 (M2): the preset label rides the same pattern as
  // doorMode — a separate UPDATE when the column exists (migration
  // 016), never in the INSERT above: a database that has not run
  // 016 yet has no event_type column, and creating an event on it
  // must still work (the migration-upgrade tests build events on a
  // 000-only database). A requested label on such a database is
  // refused loudly instead of silently becoming null.
  if (input.eventType !== undefined && input.eventType !== null) {
    const cols = await getTableColumns(tx, "events");
    if (cols.includes("event_type")) {
      await tx.prepare(`UPDATE events SET event_type = ? WHERE id = ?`).run(input.eventType, eventId);
    } else {
      throw new Error("eventType needs migration 016 — run the migrations first.");
    }
  }
  const insertTable = tx.prepare(
    `INSERT INTO tables (id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertSeat = tx.prepare(
    `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
  );
  for (const spec of layout) {
    const tableId = newId();
    await insertTable.run(
      tableId,
      eventId,
      spec.label,
      spec.kind,
      spec.x,
      spec.y,
      spec.vip ? 1 : 0,
      spec.scale ?? null,
      spec.hPct ?? null,
      spec.orient ?? null,
      spec.accessible ? 1 : 0,
      spec.displayName ?? null,
    );
    for (let i = 1; i <= spec.seats; i++) {
      await insertSeat.run(newId(), tableId, eventId, String(i));
    }
  }
  const createdRow = row<Record<string, unknown>>(
    await tx.prepare(`SELECT * FROM events WHERE id = ?`).get(eventId),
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
export async function createEventWithHostSecret(
  input: CreateEventInput,
  opts?: { tx?: DbAdapter },
): Promise<{
  event: Event;
  hostSecret: string;
  recoveryCode: string;
}> {
  // Fail before ANY write: a bad venue or layout refuses here, with
  // no row created at any stage.
  const resolved = await resolveEventCreation(input);
  const run = async (tx: DbAdapter) => {
    const event = await insertEventRows(tx, input, resolved);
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

export async function getEvent(id: string): Promise<Event | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM events WHERE id = ?`).get(id),
  );
  if (!r) return undefined;
  return mapEvent(r);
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
export type PublicEvent = Omit<Event, "doorPin"> & { doorPinSet: boolean };

export function publicEvent(event: Event): PublicEvent {
  const { doorPin, ...rest } = event;
  return { ...rest, doorPinSet: doorPin !== null };
}

/** Store a door PIN as `sha256:<hex>` — never plaintext (v2.5.1). */
export function hashDoorPin(pin: string): string {
  return `sha256:${crypto.createHash("sha256").update(pin, "utf8").digest("hex")}`;
}

/**
 * Does this PIN open the door? Accepts the hashed form, and — for
 * rows written before v2.5.1 — the legacy plaintext PIN, so a PIN set
 * before this deploy keeps working until the host next saves Settings
 * (which re-hashes it). The hashed comparison is constant-time.
 */
export function doorPinMatches(stored: string | null, pin: string | undefined): boolean {
  if (!stored || !pin) return false;
  if (stored.startsWith("sha256:")) {
    const a = Buffer.from(hashDoorPin(pin), "utf8");
    const b = Buffer.from(stored, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return stored === pin;
}

export async function listEvents(): Promise<(PublicEvent & { guestCount: number })[]> {
  return listEventsWhere("", []);
}

/**
 * The SCOPED listing — the only listing the public API route serves
 * (P0-1, Wave 5). The old listEvents() returned EVERY event to
 * anyone; live /api/events exposed the demo + Shady's event + 2
 * foreign events. The rule, decided here and enforced in SQL (not
 * filtered in code after the fact, so a row outside the scope never
 * leaves the database):
 *
 *   - anonymous (accountId null): the DEMO event only. The demo is
 *     the product's front door — every visitor may explore it (v2.2)
 *     — and it is the only event a stranger may discover.
 *   - a signed-in account: the demo PLUS the events it owns
 *     (events.owner_account_id = account id). Never anyone else's.
 *   - a secret-link event owned by nobody is visible to NO ONE in
 *     this list. A host secret (?host=) is NOT accepted here at all:
 *     it opens its own event through its own route, never by
 *     expanding this list — a forwarded secret must not become a
 *     way to enumerate other events.
 *
 * listEvents() above stays unscoped for trusted server-side callers
 * only (the home page, which renders just the demo out of it, and
 * the door picker) — the public route must never call it.
 */
export async function listVisibleEvents(
  accountId: string | null,
): Promise<(PublicEvent & { guestCount: number })[]> {
  if (accountId) {
    return listEventsWhere(`WHERE id = ? OR owner_account_id = ?`, [
      DEMO_EVENT_ID,
      accountId,
    ]);
  }
  return listEventsWhere(`WHERE id = ?`, [DEMO_EVENT_ID]);
}

/**
 * Shared listing query behind listEvents() and listVisibleEvents().
 *
 * Two queries, joined in code — NOT a correlated subquery: pg-mem
 * cannot resolve the outer table inside a correlated subquery
 * ("Unknown alias"), the same limitation eventStats' shortfall
 * query already works around, and buildGuestCsv states the same
 * rule ("the join happens in code, the same on both stores"). The
 * shape is identical on SQLite and Postgres: one events scan in
 * created_at order, one grouped guest count, merged by event id.
 */
async function listEventsWhere(
  whereSql: string,
  params: unknown[],
): Promise<(PublicEvent & { guestCount: number })[]> {
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM events ${whereSql} ORDER BY created_at DESC`)
      .all(...params),
  );
  const counts = rows<{ event_id: string; n: number }>(
    await db
      .prepare(`SELECT event_id, COUNT(*) AS n FROM guests GROUP BY event_id`)
      .all(),
  );
  const byEvent = new Map(counts.map((c) => [c.event_id, Number(c.n)]));
  return found.map((r) => ({
    ...publicEvent(mapEvent(r)),
    guestCount: byEvent.get(r.id as string) ?? 0,
  }));
}

export async function listTables(eventId: string): Promise<HallTable[]> {
  const db = await getDb();
  return rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM tables WHERE event_id = ? ORDER BY label`)
      .all(eventId),
  ).map((r) => ({
    id: r.id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    kind: r.kind as "round" | "long" | "row" | "square" | "oval",
    x: r.x as number,
    y: r.y as number,
    vip: (r.vip as number) === 1,
    scale: (r.scale as number | null) ?? undefined,
    hPct: (r.h_pct as number | null) ?? undefined,
    orient: r.orient ? (r.orient as "v" | "h") : undefined,
    accessible: (r.accessible as number | null) === 1,
    displayName: (r.display_name as string | null) ?? undefined,
  }));
}

/** Tables with their seats attached — what the twin map renders. */
export async function listTablesWithSeats(eventId: string): Promise<TableWithSeats[]> {  const tables = await listTables(eventId);
  const seats = await listSeats(eventId);
  const byTable = new Map<string, SeatView[]>();
  for (const seat of seats) {
    const list = byTable.get(seat.tableId) ?? [];
    list.push(seat);
    byTable.set(seat.tableId, list);
  }
  return tables.map((t) => ({ ...t, seats: byTable.get(t.id) ?? [] }));
}

/**
 * A venue's layout as preview tables with all seats FREE — what the
 * picker draws. Built-in venues use their shape's canonical layout;
 * a custom venue (v2.3) draws its stored generated map.
 */
export function layoutTablesForVenue(venue: {
  layout: StoredLayoutKind;
  layoutJson?: import("./types").TableSpec[] | null;
}): TableWithSeats[] {
  if (venue.layoutJson) {
    return layoutTablesToPreview(venue.layoutJson);
  }
  // A stored "cinema" venue (pre-retirement) previews its legacy
  // rows — the picker never asks for one, but the preview must
  // still draw what the venue IS if it is ever rendered.
  if (venue.layout === "cinema") {
    return specsToPreviewTables(LEGACY_CINEMA_LAYOUT);
  }
  return demoLayoutTables(venue.layout);
}

/** Table specs as preview tables with all seats FREE. */
function specsToPreviewTables(specs: TableSpec[]): TableWithSeats[] {
  return specs.map((spec, ti) => ({
    id: `demo-${spec.label}`,
    eventId: "",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `demo-${spec.label}-${i + 1}`,
      tableId: `demo-${spec.label}`,
      eventId: "",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })),
  }));
}

/**
 * A layout as tables with all seats FREE — used by the venue picker so
 * the host sees the LAYOUT he is choosing (tables, stage, dance floor,
 * entrance), drawn from the same data the booking engine uses. No
 * photo is involved: the layout is the venue. The picker passes one
 * preview per venue, so the cards show genuinely different maps.
 */
export function demoLayoutTables(layout: LayoutKind = "round"): TableWithSeats[] {
  return specsToPreviewTables(LAYOUTS[layout]);
}

/**
 * Cheap change fingerprint for an event, for lightweight live polling.
 *
 * BEST PRACTICE (performance budget): the dashboard and the guest map
 * used to re-download the whole hall (~50 KB: 120 seats + guests) every
 * 3 seconds. Instead, clients poll this tiny fingerprint and only
 * re-fetch the full payload when it changes. The fingerprint is an
 * aggregate of indexed COUNTs — it moves whenever anything the screens
 * show changes (guest funnel, approvals, seat states, meal counts,
 * check-ins) and it costs a few indexed queries, no extra writes and no
 * version column that can drift out of sync.
 *
 * S-17 (full-team round, Phase 2): the hold-request fingerprint
 * (requestsVersion, below) folds in here, so the dashboard's ONE
 * 3 s version tick also learns about request decisions — a denial
 * changes no seat, so without this the dashboard would never notice
 * it. The approval queue refreshes off the same tick instead of its
 * own 3 s interval (see ApprovalQueue refreshSignal). The frozen
 * flag (f) is in here for the same reason: the approvals GET sweeps
 * deadline-passed requests, and the sweep used to be triggered by
 * that 3 s interval — without a fingerprint move at the deadline,
 * a dashboard left open across the deadline would never sweep.
 * Both additions ride on reads the fingerprint already makes (one
 * indexed COUNT + one column on the event row it already fetches).
 */
export async function eventVersion(eventId: string): Promise<string> {
  const db = await getDb();
  const guestCounts = rows<{ status: string; n: number }>(
    await db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM guests WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const approved = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND approved = 1`)
      .get(eventId),
  );
  const seatCounts = rows<{ status: string; n: number }>(
    await db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM seats WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const meals = rows<{ meal: string | null; n: number }>(
    await db
      .prepare(
        `SELECT meal, COUNT(*) AS n FROM guests
         WHERE event_id = ? AND status IN ('CONFIRMED', 'ARRIVED') AND meal IS NOT NULL
         GROUP BY meal`,
      )
      .all(eventId),
  );
  const checkins = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  // v2.12 (Wave 3, Worker C): the general-link open count is shown
  // on the dashboard (LinksPanel), so the fingerprint must move when
  // it moves — otherwise the host's count only updates after a manual
  // reload. One scalar read on the event row. S-17: the same row
  // also carries numbers_deadline — the frozen flag (f) below moves
  // the fingerprint the moment the deadline passes, so the
  // dashboard reloads and the approval queue's deadline sweep runs
  // (see the eventVersion header comment).
  const eventRow = row<{ n: number; deadline: string | null }>(
    await db
      .prepare(`SELECT general_link_opens AS n, numbers_deadline AS deadline FROM events WHERE id = ?`)
      .get(eventId),
  );
  const fingerprint = JSON.stringify({
    g: guestCounts,
    a: approved?.n ?? 0,
    s: seatCounts,
    m: meals,
    c: checkins?.n ?? 0,
    o: eventRow?.n ?? 0,
    r: await requestsVersion(eventId),
    f: isNumbersFrozen({ numbersDeadline: eventRow?.deadline ?? null }) ? 1 : 0,
  });
  // Small FNV-1a hash — the version only needs to change when data does.
  let h = 0x811c9dc5;
  for (let i = 0; i < fingerprint.length; i++) {
    h ^= fingerprint.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Change fingerprint for this event's seat requests — count + latest
 * decision time. Moved here from hold-requests.ts in S-17 (full-team
 * round, Phase 2): it now folds into eventVersion above, so one
 * fingerprint covers requests too — a denial changes NO seat (so the
 * seat/guest COUNTs do not move), but it moves this fingerprint, so
 * the waiting guest AND the host dashboard learn approval AND denial
 * within one 3 s poll cycle without re-downloading the hall on every
 * tick. The invite version route still returns it alongside `version`
 * for the guest's own poller. One indexed COUNT (idx_hold_requests_event).
 */
export async function requestsVersion(eventId: string): Promise<string> {
  const db = await getDb();
  const found = row<{ n: number; latest: string | null }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n, MAX(decided_at) AS latest FROM seat_hold_requests WHERE event_id = ?`,
      )
      .get(eventId),
  );
  return `${found?.n ?? 0}:${found?.latest ?? ""}`;
}

export async function listSeats(eventId: string): Promise<SeatView[]> {
  const db = await getDb();
  return rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT s.*, t.label AS table_label, t.kind AS table_kind,
                t.vip AS table_vip, t.x AS table_x, t.y AS table_y
         FROM seats s JOIN tables t ON t.id = s.table_id
         WHERE s.event_id = ? ORDER BY t.label, CAST(s.label AS INTEGER)`,
      )
      .all(eventId),
  ).map(mapSeatView);
}

export interface EventStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
  /** General-link requests still waiting for the host's approval —
   * NOT counted in `invited` (v2.5, B). */
  pendingApproval: number;
  /** Confirmed guests holding fewer seats than their party (v2.5,
   * A2): the host sees the shortfall per guest, in people. */
  shortfalls: {
    guestId: string;
    guestName: string;
    partySize: number;
    bookedSeats: number;
    missing: number;
  }[];
  /**
   * Living Demo (migration 020): how many of this event's guests
   * are the demo's labelled samples. 12 on the demo, 0 everywhere
   * else. The dashboard's counts note reads this — never a
   * hardcoded 12 — so the note stays honest if the seed ever
   * changes size. Per-event demo counts INCLUDE samples by design
   * (that is the point); cross-event totals never see them, because
   * the organizer home drops the demo entirely.
   */
  sampleGuests: number;
}

/**
 * Dashboard numbers: funnel counts, meal counts, attendance %.
 *
 * v2.5 (A2/A3/B): the dashboard counts PEOPLE, not groups.
 * - invited/pending/declined are sums of party sizes — a party of 4
 *   is 4 invited people, not 1.
 * - attendancePct is arrived / (invited - declined) (v2.5.1, 5d):
 *   decliners are out of the denominator — they can never attend.
 * - confirmed/arrived are BOOKED SEATS: a confirmed party of 4 is 4
 *   confirmed people. (A confirmed guest with no seats cannot exist
 *   any more — confirm requires the full party or a declared
 *   shortfall — but the count stays seat-based so it can never lie.)
 * - meals are counted PER SEAT from the bookings table: a 4-seat
 *   booking that chose "Meat dish" is "Meat dish" × 4, not × 1.
 * - invited counts only APPROVED guests: a general-link request
 *   waiting for approval is `pendingApproval`, not an invitation.
 */
export async function eventStats(eventId: string): Promise<EventStats> {
  const db = await getDb();
  const byStatus = rows<{ status: string; people: number }>(
    await db
      .prepare(
        `SELECT status, SUM(party_size) AS people FROM guests
         WHERE event_id = ? AND approved = 1 GROUP BY status`,
      )
      .all(eventId),
  );
  const people = new Map(byStatus.map((c) => [c.status, c.people]));
  // Phase 3 (M5): whether this event has seats at all — seating
  // exists exactly when tables exist (a hall event always fans its
  // layout out into tables at creation; a no-hall event, and a hall
  // event with seating turned off, have zero). The seat-based
  // counting below applies ONLY when seats exist; a seatless event
  // counts by guest STATUS instead (R2). Seated counting is
  // untouched — see tests/event-stats-seated-pinned.test.ts.
  const tableCountRow = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`)
      .get(eventId),
  );
  const hasSeats = (tableCountRow?.n ?? 0) > 0;
  // C#10: seat-based counts are approved-only, like the
  // people counts above. An unapproved guest cannot hold a seat
  // (hold gate), but a host-assigned VIP booking could still put
  // them on a seat — without this filter the dashboard would count
  // a guest the door refuses as confirmed/arrived.
  const confirmedSeats = rows<{ status: string; seats: number }>(
    await db
      .prepare(
        `SELECT g.status, COUNT(*) AS seats FROM bookings b
         JOIN guests g ON g.id = b.guest_id
         WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1
         GROUP BY g.status`,
      )
      .all(eventId),
  );
  const seatsByStatus = new Map(
    confirmedSeats.map((c) => [c.status, c.seats]),
  );
  // Seatless: confirmed/arrived count PEOPLE by status (SUM of
  // party_size, already in `people`) — a confirmed guest with no
  // seats cannot exist on a seated event, but IS the normal case
  // here. Seated: booked seats, exactly as before.
  const confirmed = hasSeats
    ? (seatsByStatus.get("CONFIRMED") ?? 0) + (seatsByStatus.get("ARRIVED") ?? 0)
    : (people.get("CONFIRMED") ?? 0) + (people.get("ARRIVED") ?? 0);
  const arrived = hasSeats
    ? (seatsByStatus.get("ARRIVED") ?? 0)
    : (people.get("ARRIVED") ?? 0);
  const invited =
    (people.get("INVITED") ?? 0) +
    (people.get("CONFIRMED") ?? 0) +
    (people.get("ARRIVED") ?? 0) +
    (people.get("DECLINED") ?? 0);
  const declined = people.get("DECLINED") ?? 0;
  const pending = people.get("INVITED") ?? 0;
  // Fix round (verifier low-severity note): the count uses the SAME
  // filter as the still-outside pending list (checkin.ts) — status IN
  // ('INVITED','CONFIRMED') AND approved = 0. The old query counted
  // every approved = 0 guest, so a guest who DECLINED before the host
  // approved them was counted in the dashboard's pendingApproval
  // number (NeedsYou) while appearing in no pending list. A declined
  // guest is not waiting for approval any more — they are counted in
  // `declined` above, nowhere else.
  const pendingApprovalRow = row<{ people: number }>(
    await db
      .prepare(
        `SELECT SUM(party_size) AS people FROM guests WHERE event_id = ? AND approved = 0 AND status IN ('INVITED', 'CONFIRMED')`,
      )
      .get(eventId),
  );
  const pendingApproval = pendingApprovalRow?.people ?? 0;
  // Meals per SEAT (A3): one bookings row is one seat — seated
  // events only. A seatless event has no bookings, so its meals
  // count per GUEST by status: one choice per party, times the
  // party size (the guest picks one meal for the whole party, the
  // same choice the seated path spreads across that party's seats).
  const mealRows = rows<{ meal: string | null; n: number }>(
    await db
      .prepare(
        hasSeats
          ? `SELECT b.meal, COUNT(*) AS n FROM bookings b
             JOIN guests g ON g.id = b.guest_id
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1 AND b.meal IS NOT NULL
             GROUP BY b.meal`
          : `SELECT g.meal, SUM(g.party_size) AS n FROM guests g
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1 AND g.meal IS NOT NULL
             GROUP BY g.meal`,
      )
      .all(eventId),
  );
  const meals: Record<string, number> = {};
  for (const m of mealRows) {
    if (m.meal) meals[m.meal] = m.n;
  }
  // Shortfalls (A2): confirmed guests whose booked seats are fewer
  // than their party — only possible after a declared shortfall
  // (partyComing) or a venue change that moved seats. The shortfall
  // is filtered in code, not in SQL: a correlated subquery in the
  // WHERE clause is valid Postgres but pg-mem cannot resolve the
  // outer alias there (v2.5 — the test path died on "column g.id
  // does not exist"). A LEFT JOIN + GROUP BY works on both.
  const shortfallRows = hasSeats
    ? rows<{
        id: string;
        name: string;
        party_size: number;
        booked: number;
      }>(
        await db
          .prepare(
            `SELECT g.id, g.name, g.party_size, COUNT(b.id) AS booked
             FROM guests g
             LEFT JOIN bookings b ON b.guest_id = g.id
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1
             GROUP BY g.id, g.name, g.party_size`,
          )
          .all(eventId),
      )
    : [];
  // Phase 3 (M5): shortfalls are a seating concept — with no seats
  // every confirmed guest would "shortfall" by their whole party.
  // The block hides when there are no seats, so the list is empty
  // here by construction, never by filtering.
  const shortfalls = shortfallRows
    .filter((r) => r.party_size > Number(r.booked))
    .map((r) => ({
      guestId: r.id,
      guestName: r.name,
      partySize: r.party_size,
      bookedSeats: Number(r.booked),
      missing: r.party_size - Number(r.booked),
    }));
  // v2.4 (item 6): attendance is ARRIVED / invited — actual attendance.
  // v2.5.1 (5d): the denominator excludes DECLINED guests — a guest
  // who said they are not coming can never attend, so counting them
  // caps the percentage below 100% for a full house. Formula:
  // attendancePct = arrived / (invited - declined), 0 when nobody
  // was invited or everyone declined.
  const attendingBase = invited - declined;
  const attendancePct =
    attendingBase === 0 ? 0 : Math.round((arrived / attendingBase) * 100);
  // Living Demo (migration 020): the sample count, read live — the
  // dashboard note renders it, never a hardcoded number. A database
  // migrated with only 019 or earlier has no is_sample column, so
  // the query throws and the honest read is 0 (the same try/catch
  // shape listGuests uses for the pre-013 method column).
  let sampleGuests = 0;
  try {
    const sampleRow = row<{ n: number }>(
      await db
        .prepare(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND is_sample = 1`,
        )
        .get(eventId),
    );
    sampleGuests = sampleRow?.n ?? 0;
  } catch {
    sampleGuests = 0;
  }
  return {
    invited,
    confirmed,
    declined,
    pending,
    arrived,
    meals,
    attendancePct,
    pendingApproval,
    shortfalls,
    sampleGuests,
  };
}

export async function getSeat(seatId: string): Promise<Seat | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM seats WHERE id = ?`).get(seatId),
  );
  if (!r) return undefined;
  return {
    id: r.id as string,
    tableId: r.table_id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    status: r.status as Seat["status"],
    heldByGuestId: (r.held_by_guest_id as string | null) ?? null,
    holdExpiresAt: (r.hold_expires_at as string | null) ?? null,
    bookedByGuestId: (r.booked_by_guest_id as string | null) ?? null,
  };
}

export async function updateEventSettings(
  eventId: string,
  patch: {
    name?: string;
    date?: string;
    linkMode?: LinkMode;
    generalOpen?: boolean;
    seatCap?: number | null;
    mealOptions?: string[];
    mealOptionsAr?: string[];
    customQuestions?: string[];
    inviteText?: string | null;
    themeOverride?: VenueTheme | null;
    /** v2.5 (B): door PIN — a string sets it, null clears it. */
    doorPin?: string | null;
    /** v2.6 (P1-4): venue-numbers deadline (ISO date-time, null clears it). */
    numbersDeadline?: string | null;
    /** v2.7 (control dial): "instant" or "approval". */
    pickMode?: "instant" | "approval";
    /**
     * Per-event door mode (full-team round, Phase 2, door mode —
     * design §1 + §7). 'qr' or 'name-list'. Changeable until the
     * first check-in of the event, then locked (see the lock below):
     * a mid-night switch would leave the door team working one rule
     * while guests arrive under another. Entry codes never change
     * on a mode switch — the mode is a door rule, not a credential
     * rotation — so no guest loses their seat or link.
     */
    doorMode?: DoorMode;
    /** v2.7 (door tool): host-set approval expectation, free text. */
    approvalExpectation?: string | null;
    /** v2.8 Wave 2 (control dial): auto-approve clean picks. */
    autoApproveClean?: boolean;
    /**
     * Full-team round, Phase 2, feature #3: what the numbers
     * deadline does to still-waiting seat requests — "decline"
     * (default) or "approve-clean". Any other value is refused
     * here, never stored.
     */
    deadlineDisposition?: "decline" | "approve-clean";
  },
  actor: AuditEntry["actor"] = "host",
): Promise<Event> {
  const db = await getDb();
  const current = await getEvent(eventId);
  if (!current) throw new Error("Event not found");
  // Only the fields the caller actually sent are updated — everything
  // else keeps its current value. Every value is a bound parameter.
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    values.push(patch.name);
  }
  if (patch.date !== undefined) {
    sets.push("date = ?");
    values.push(patch.date);
  }
  if (patch.linkMode !== undefined) {
    sets.push("link_mode = ?");
    values.push(patch.linkMode);
  }
  if (patch.generalOpen !== undefined) {
    sets.push("general_open = ?");
    values.push(patch.generalOpen ? 1 : 0);
  }
  if (patch.seatCap !== undefined) {
    sets.push("seat_cap = ?");
    values.push(patch.seatCap);
  }
  // Meal options and their Arabic names are one list: the Arabic names
  // ride in the same order, padded with "" so the two never drift apart.
  const mealOptions = patch.mealOptions ?? current.mealOptions;
  if (patch.mealOptions !== undefined || patch.mealOptionsAr !== undefined) {
    const ar = (patch.mealOptionsAr ?? current.mealOptionsAr).slice(0, mealOptions.length);
    while (ar.length < mealOptions.length) ar.push("");
    sets.push("meal_options = ?", "meal_options_ar = ?");
    values.push(JSON.stringify(mealOptions), JSON.stringify(ar));
  }
  if (patch.customQuestions !== undefined) {
    sets.push("custom_questions = ?");
    values.push(JSON.stringify(patch.customQuestions));
  }
  if (patch.inviteText !== undefined) {
    sets.push("invite_text = ?");
    values.push(patch.inviteText);
  }
  if (patch.themeOverride !== undefined) {
    sets.push("theme_override = ?");
    values.push(patch.themeOverride ? JSON.stringify(patch.themeOverride) : null);
  }
  if (patch.numbersDeadline !== undefined) {
    sets.push("numbers_deadline = ?");
    values.push(patch.numbersDeadline);
  }
  if (patch.doorPin !== undefined) {
    // v2.5.1 (P0): hash the PIN at rest — never store it plaintext.
    sets.push("door_pin = ?");
    values.push(patch.doorPin === null ? null : hashDoorPin(patch.doorPin));
  }
  if (patch.pickMode !== undefined) {
    if (patch.pickMode !== "instant" && patch.pickMode !== "approval") {
      throw new Error("pickMode must be instant or approval.");
    }
    sets.push("pick_mode = ?");
    values.push(patch.pickMode);
  }
  if (patch.doorMode !== undefined) {
    if (patch.doorMode !== "qr" && patch.doorMode !== "name-list") {
      throw new Error("doorMode must be qr or name-list.");
    }
    // Mid-night lock (design §7): once the first guest has entered,
    // the rule is frozen — the door team must not work one rule
    // while guests arrive under another. A host who truly must
    // switch mid-night calls the operator; it is a human decision,
    // not a button. The check runs inside this same call, before
    // any write, so a direct API call cannot bypass the UI either.
    // A no-op write (same mode again) is never locked.
    if (patch.doorMode !== current.doorMode && (await hasDoorCheckins(eventId))) {
      throw new Error(DOOR_MODE_LOCKED_MESSAGE);
    }
    sets.push("door_mode = ?");
    values.push(patch.doorMode);
  }
  if (patch.approvalExpectation !== undefined) {
    sets.push("approval_expectation = ?");
    values.push(patch.approvalExpectation);
  }
  if (patch.autoApproveClean !== undefined) {
    sets.push("auto_approve_clean = ?");
    values.push(patch.autoApproveClean ? 1 : 0);
  }
  if (patch.deadlineDisposition !== undefined) {
    if (patch.deadlineDisposition !== "decline" && patch.deadlineDisposition !== "approve-clean") {
      throw new Error("deadlineDisposition must be decline or approve-clean.");
    }
    sets.push("deadline_disposition = ?");
    values.push(patch.deadlineDisposition);
  }
  if (sets.length > 0) {
    await db.prepare(`UPDATE events SET ${sets.join(", ")} WHERE id = ?`).run(
      ...values,
      eventId,
    );
    // v2.7: settings changes are audited (who + what changed). The
    // detail names the fields, never a secret value.
    const changed = Object.keys(patch).filter((k) => patch[k as keyof typeof patch] !== undefined);
    await recordAudit(eventId, "settings_changed", actor, `Changed: ${changed.join(", ")}`);
    if (patch.doorPin !== undefined) {
      await recordAudit(eventId, "door_pin_changed", actor, patch.doorPin === null ? "PIN cleared" : "PIN set");
    }
    if (patch.doorMode !== undefined && patch.doorMode !== current.doorMode) {
      await recordAudit(eventId, "door_mode_changed", actor, `${current.doorMode} → ${patch.doorMode}`);
    }
  }
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return updated;
}

/**
 * Has any guest entered this event yet? (Full-team round, Phase 2,
 * door mode — design §7: the mode-change lock.) A checkin_events
 * row joined to the event's guests is the record — a guest whose
 * status flipped to ARRIVED always has one, and a second scan of
 * the same guest writes another row, so the count is never 0 after
 * the first entry. Read-only, no write.
 */
export async function hasDoorCheckins(eventId: string): Promise<boolean> {
  const db = await getDb();
  const found = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  return (found?.n ?? 0) > 0;
}

/** The door rule is frozen once the first guest has entered. */
export const DOOR_MODE_LOCKED_MESSAGE =
  "The door has started — changing the rule mid-night would confuse the door team.";

/** Phase 3 (M5): the seating toggle refusals — exact strings, so
 * the API maps them to stable codes (see KNOWN_PLAIN_ERRORS). */
export const SEATING_HAS_BOOKINGS_MESSAGE =
  "Guests already have seats — remove their seats first, then turn seating off.";
export const SEATING_NEEDS_HALL_MESSAGE =
  "Seating needs a hall — add a hall first.";

/**
 * Phase 3 (M5): the ONE place a venue layout becomes tables + seats
 * rows. changeEventVenue and setEventSeating (seating ON) share it,
 * so "rebuild from the venue's layout" is the same path in both —
 * never two copies that can drift. Returns "tableLabel:seatLabel" →
 * seat id, which changeEventVenue needs to re-book guests.
 */
async function insertLayoutTables(
  tx: DbAdapter,
  eventId: string,
  layout: TableSpec[],
): Promise<Map<string, string>> {
  const insertTable = tx.prepare(
    `INSERT INTO tables (id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertSeat = tx.prepare(
    `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
  );
  const seatIds = new Map<string, string>();
  for (const spec of layout) {
    const tableId = newId();
    await insertTable.run(
      tableId,
      eventId,
      spec.label,
      spec.kind,
      spec.x,
      spec.y,
      spec.vip ? 1 : 0,
      spec.scale ?? null,
      spec.hPct ?? null,
      spec.orient ?? null,
      spec.accessible ? 1 : 0,
      spec.displayName ?? null,
    );
    for (let i = 1; i <= spec.seats; i++) {
      const seatId = newId();
      await insertSeat.run(seatId, tableId, eventId, String(i));
      seatIds.set(`${spec.label}:${i}`, seatId);
    }
  }
  return seatIds;
}

/**
 * Is this event's map locked? (v2.3, §3.3) Locked once any guest has
 * booked — or holds — a seat: the map must not move under them. The
 * host can still change the event's name, date, meals and text.
 */
export async function isVenueLayoutLocked(eventId: string): Promise<boolean> {
  const db = await getDb();
  const bookings = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM bookings b JOIN guests g ON g.id = b.guest_id WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  if ((bookings?.n ?? 0) > 0) return true;
  const held = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status != 'FREE'`)
      .get(eventId),
  );
  return (held?.n ?? 0) > 0;
}

export const VENUE_LAYOUT_LOCKED_MESSAGE =
  "Seats are already booked — the map is locked so nobody's seat moves.";

/**
 * Replace an event's twin map (v2.3, §3 — the correction editor).
 * Only for custom-venue events, and only with a layout that passes
 * checkLayout at every rendered width. The old tables + seats are
 * deleted and re-inserted fresh (all FREE) in one transaction, and the
 * venue row keeps the edited map so Duplicate and later events reuse
 * it. Copy-on-write (Step 9 item 7 fix): when the venue row is shared
 * by more than one event, the edit clones the row first and repoints
 * only this event at the clone — the other events keep their stored
 * hall; a sole-owned row is still mutated in place.
 * Throws on an invalid layout (400).
 *
 * v2.5 (A12): the map is no longer hard-locked after the first
 * booking. Editing a locked map needs `confirmLocked: true` — the
 * host has seen the warning — and booked guests KEEP their seats
 * wherever the new map still has the same table label + seat number:
 * their bookings are re-pointed at the new seats in the same
 * transaction. A booking the new map has no seat for is released and
 * its guest goes back to INVITED (their link still works — they pick
 * again); those guests are returned as `moved` so the UI can name
 * them. Delete order matters on Postgres (v2.2.1 lesson): bookings
 * first (they reference seats, no cascade), then seats, then tables.
 */
export async function updateVenueLayout(
  eventId: string,
  layout: TableSpec[],
  opts?: { confirmLocked?: boolean },
): Promise<{ event: Event; moved: { guestId: string; guestName: string }[] }> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const venue = await getVenue(event.venueId);
  if (!venue || !venue.isCustom) {
    throw new Error("Only a custom hall's map can be changed.");
  }
  const locked = await isVenueLayoutLocked(eventId);
  if (locked && !opts?.confirmLocked) {
    throw new Error(
      "Seats are already booked — confirm the change to move the map. Booked guests keep their seats where the new map still has them.",
    );
  }
  const problems = validateCustomLayout(layout);
  if (problems.length > 0) {
    throw new Error(`This hall cannot be drawn — ${problems[0]}`);
  }
  const moved: { guestId: string; guestName: string }[] = [];
  await withTransaction(async (tx) => {
    // Snapshot every booking BEFORE deleting anything: guest, table
    // label, seat number, meal. Bookings go first (FK, no cascade).
    const booked = rows<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT b.guest_id, b.meal, t.label AS table_label, s.label AS seat_label, g.name AS guest_name
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN tables t ON t.id = s.table_id
           JOIN guests g ON g.id = b.guest_id
           WHERE s.event_id = ?`,
        )
        .all(eventId),
    );
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(eventId);
    await tx.prepare(`DELETE FROM seats WHERE event_id = ?`).run(eventId);
    await tx.prepare(`DELETE FROM tables WHERE event_id = ?`).run(eventId);
    const insertTable = tx.prepare(
      `INSERT INTO tables (id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertSeat = tx.prepare(
      `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
    );
    const seatIds = new Map<string, string>(); // "T-01:3" -> seat id
    for (const spec of layout) {
      const tableId = newId();
      await insertTable.run(
        tableId,
        eventId,
        spec.label,
        spec.kind,
        spec.x,
        spec.y,
        spec.vip ? 1 : 0,
        spec.scale ?? null,
        spec.hPct ?? null,
        spec.orient ?? null,
        spec.accessible ? 1 : 0,
        spec.displayName ?? null,
      );
      for (let i = 1; i <= spec.seats; i++) {
        const seatId = newId();
        await insertSeat.run(seatId, tableId, eventId, String(i));
        seatIds.set(`${spec.label}:${i}`, seatId);
      }
    }
    // Re-point bookings where the new map still has the seat.
    const rebook = tx.prepare(
      `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`,
    );
    // S-10: the re-inserted booking carries its event_id, so 010's
    // composite FKs check it instead of skipping the row as NULL
    // (MATCH SIMPLE). Same 000-only tolerance as booking.ts: the
    // column may not exist yet on a pre-010 database.
    const hasEventId = (await getTableColumns(tx, "bookings")).includes("event_id");
    const reinsertBooking = tx.prepare(
      hasEventId
        ? `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`
        : `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
    );
    const unseat = tx.prepare(
      `UPDATE guests SET status = 'INVITED' WHERE id = ?`,
    );
    const unseated = new Set<string>();
    for (const b of booked) {
      const seatId = seatIds.get(
        `${b.table_label as string}:${b.seat_label as string}`,
      );
      if (!seatId) {
        // The new map has no such seat: release the guest. They keep
        // their invitation link and pick again.
        if (!unseated.has(b.guest_id as string)) {
          await unseat.run(b.guest_id as string);
          moved.push({
            guestId: b.guest_id as string,
            guestName: b.guest_name as string,
          });
          unseated.add(b.guest_id as string);
        }
        continue;
      }
      await rebook.run(b.guest_id as string, seatId);
      await reinsertBooking.run(
        newId(),
        b.guest_id as string,
        seatId,
        (b.meal as string | null) ?? null,
        nowIso(),
        ...(hasEventId ? [eventId] : []),
      );
    }
    // Copy-on-write (Step 9 item 7 fix): the venue row may be SHARED
    // — the dedupe reuse leaves two events on one row, and Duplicate
    // carries the source event's venueId — so mutating it in place
    // would reshape the other events' stored hall (their rebuilds
    // read it: duplicate, seating OFF→ON). Count the events on this
    // row INSIDE this transaction: SQLite serialises writers
    // (BEGIN IMMEDIATE) and Postgres runs every statement here on
    // the one tx client, so a concurrent edit cannot slip between
    // the count and the clone + repoint + mutate below.
    // Shared (>1): clone the row, repoint ONLY this event at the
    // clone, mutate the clone. Sole owner (1): mutate in place, as
    // today — no extra row, no behaviour change. Built-in venues
    // never reach here: the isCustom guard above refuses them, and
    // cloneCustomVenue itself throws for a non-custom row.
    const refs = row<{ n: number }>(
      await tx
        .prepare(`SELECT COUNT(*) AS n FROM events WHERE venue_id = ?`)
        .get(venue.id),
    );
    let venueId = venue.id;
    if ((refs?.n ?? 0) > 1) {
      const clone = await cloneCustomVenue(venue.id);
      await tx
        .prepare(`UPDATE events SET venue_id = ? WHERE id = ?`)
        .run(clone.id, eventId);
      venueId = clone.id;
    }
    // getDb() joins this transaction, so the layout update lands on
    // the clone (or the sole-owned row) atomically with the rebuild
    // above — the edit is all-or-nothing with the clone + repoint.
    await updateCustomVenueLayout(venueId, layout);
  });
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, moved };
}

/**
 * Change an event's venue after creation (v2.5, A12). Settings used
 * to offer theme only — the venue was frozen at creation. The new
 * venue's layout replaces the map; booked guests keep their seats
 * wherever the new layout still has the same table label + seat
 * number (same remap as updateVenueLayout), and guests whose seat
 * disappears go back to INVITED. Returns the moved guests so the UI
 * can name them. The venue row itself is untouched.
 */
export async function changeEventVenue(
  eventId: string,
  venueId: string,
  opts?: { confirmLocked?: boolean },
): Promise<{ event: Event; moved: { guestId: string; guestName: string }[] }> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const venue = await getVenue(venueId);
  if (!venue) throw new Error("Venue not found");
  if (venue.id === event.venueId) return { event, moved: [] };
  // v2.23: a stored "cinema" venue rebuilds its legacy rows, so an
  // existing cinema event can still change venue back and forth.
  const layout =
    venue.layoutJson ??
    (venue.layout === "cinema" ? LEGACY_CINEMA_LAYOUT : LAYOUTS[venue.layout]);
  if (venue.layoutJson) {
    const problems = validateCustomLayout(venue.layoutJson);
    if (problems.length > 0) {
      throw new Error(`This hall cannot be drawn — ${problems[0]}`);
    }
  }
  const locked = await isVenueLayoutLocked(eventId);
  if (locked && !opts?.confirmLocked) {
    throw new Error(
      "Seats are already booked — confirm the change to move the venue. Booked guests keep their seats where the new hall still has them.",
    );
  }
  const moved: { guestId: string; guestName: string }[] = [];
  await withTransaction(async (tx) => {
    const booked = rows<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT b.guest_id, b.meal, t.label AS table_label, s.label AS seat_label, g.name AS guest_name
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id
           JOIN tables t ON t.id = s.table_id
           JOIN guests g ON g.id = b.guest_id
           WHERE s.event_id = ?`,
        )
        .all(eventId),
    );
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(eventId);
    await tx.prepare(`DELETE FROM seats WHERE event_id = ?`).run(eventId);
    await tx.prepare(`DELETE FROM tables WHERE event_id = ?`).run(eventId);
    await tx.prepare(`UPDATE events SET venue_id = ? WHERE id = ?`).run(
      venueId,
      eventId,
    );
    // Phase 3 (M5): the layout fan-out is insertLayoutTables now —
    // the same rebuild setEventSeating (seating ON) uses.
    const seatIds = await insertLayoutTables(tx, eventId, layout);
    const rebook = tx.prepare(
      `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`,
    );
    // S-10: the re-inserted booking carries its event_id (see
    // updateVenueLayout above for the 000-only tolerance).
    const hasEventId = (await getTableColumns(tx, "bookings")).includes("event_id");
    const reinsertBooking = tx.prepare(
      hasEventId
        ? `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`
        : `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
    );
    const unseat = tx.prepare(
      `UPDATE guests SET status = 'INVITED' WHERE id = ?`,
    );
    const unseated = new Set<string>();
    for (const b of booked) {
      const seatId = seatIds.get(
        `${b.table_label as string}:${b.seat_label as string}`,
      );
      if (!seatId) {
        if (!unseated.has(b.guest_id as string)) {
          await unseat.run(b.guest_id as string);
          moved.push({
            guestId: b.guest_id as string,
            guestName: b.guest_name as string,
          });
          unseated.add(b.guest_id as string);
        }
        continue;
      }
      await rebook.run(b.guest_id as string, seatId);
      await reinsertBooking.run(
        newId(),
        b.guest_id as string,
        seatId,
        (b.meal as string | null) ?? null,
        nowIso(),
        ...(hasEventId ? [eventId] : []),
      );
    }
  });
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, moved };
}

/**
 * The seating on/off toggle (Phase 3, M5 — Shady's locked decision
 * 3). The host turns seating off in Settings; behaviour follows the
 * DATA, never a flag: seating exists exactly when the event has a
 * venue AND tables (hasSeating), so the toggle only ever adds or
 * removes the tables/seats rows — there is no column to disagree
 * with the data.
 *
 * - OFF is REFUSED while any booking exists (409
 *   SEATING_HAS_BOOKINGS): a hall with guests seated in it cannot
 *   silently lose its seats. The host removes the seats first.
 *   Allowed with zero bookings: tables + seats are deleted in one
 *   transaction (hold requests cascade off the deleted seats, 010
 *   FK; seating rules and keep-apart stay stored — they reference
 *   guests, not seats, and apply again if seating turns back on).
 *   Confirmed guests keep their status: with no seats, CONFIRMED
 *   with no bookings IS the seatless state.
 * - ON rebuilds tables/seats from the venue's layout through the
 *   SAME insertLayoutTables path changeEventVenue uses. It needs a
 *   hall (409 SEATING_NEEDS_HALL without one). Confirmed guests
 *   with no seats go back to INVITED so they pick a seat from their
 *   link — the same rule changeEventVenue applies to guests whose
 *   seat disappears. ARRIVED guests keep their status: they already
 *   entered, and no seat assignment can un-enter them.
 * - A no-op (already in the requested state) succeeds unchanged.
 */
export async function setEventSeating(
  eventId: string,
  seatingOn: boolean,
  actor: AuditEntry["actor"] = "host",
): Promise<{
  event: Event;
  seating: boolean;
  changed: boolean;
  /** Confirmed guests sent back to INVITED so they pick a seat (ON only). */
  unseated: { guestId: string; guestName: string }[];
}> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const current = hasSeating(event, await listTables(eventId));
  if (seatingOn === current) {
    return { event, seating: current, changed: false, unseated: [] };
  }
  if (!seatingOn) {
    const booked = row<{ n: number }>(
      await (await getDb())
        .prepare(
          `SELECT COUNT(*) AS n FROM bookings b JOIN guests g ON g.id = b.guest_id WHERE g.event_id = ?`,
        )
        .get(eventId),
    );
    if ((booked?.n ?? 0) > 0) throw new Error(SEATING_HAS_BOOKINGS_MESSAGE);
    await withTransaction(async (tx) => {
      await tx.prepare(`DELETE FROM seats WHERE event_id = ?`).run(eventId);
      await tx.prepare(`DELETE FROM tables WHERE event_id = ?`).run(eventId);
    });
    await recordAudit(eventId, "settings_changed", actor, "Seating turned off");
    const updated = await getEvent(eventId);
    if (!updated) throw new Error("Event update failed");
    return { event: updated, seating: false, changed: true, unseated: [] };
  }
  if (event.venueId === null) throw new Error(SEATING_NEEDS_HALL_MESSAGE);
  const venue = await getVenue(event.venueId);
  if (!venue) throw new Error("Venue not found");
  const layout =
    venue.layoutJson ??
    (venue.layout === "cinema" ? LEGACY_CINEMA_LAYOUT : LAYOUTS[venue.layout]);
  if (venue.layoutJson) {
    const problems = validateCustomLayout(venue.layoutJson);
    if (problems.length > 0) {
      throw new Error(`This hall cannot be drawn — ${problems[0]}`);
    }
  }
  const unseated: { guestId: string; guestName: string }[] = [];
  await withTransaction(async (tx) => {
    await tx.prepare(`DELETE FROM seats WHERE event_id = ?`).run(eventId);
    await tx.prepare(`DELETE FROM tables WHERE event_id = ?`).run(eventId);
    await insertLayoutTables(tx, eventId, layout);
    const confirmed = rows<{ id: string; name: string }>(
      await tx
        .prepare(
          `SELECT g.id, g.name FROM guests g
           LEFT JOIN bookings b ON b.guest_id = g.id
           WHERE g.event_id = ? AND g.status = 'CONFIRMED' AND b.id IS NULL
           GROUP BY g.id, g.name`,
        )
        .all(eventId),
    );
    for (const g of confirmed) {
      await tx
        .prepare(`UPDATE guests SET status = 'INVITED' WHERE id = ?`)
        .run(g.id);
      unseated.push({ guestId: g.id, guestName: g.name });
    }
  });
  await recordAudit(eventId, "settings_changed", actor, "Seating turned on");
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, seating: true, changed: true, unseated };
}

/** Bookings per meal option, by seat (v2.5, A9): deleting a meal
 * option the guests already chose must warn first — this is the count
 * the warning shows. */
export async function mealBookingCounts(eventId: string): Promise<Record<string, number>> {
  const db = await getDb();
  // Phase 3 (M5): a seatless event has no bookings, so the per-seat
  // count below would read 0 for every meal and the delete warning
  // would never fire. With no seats, count per GUEST by status —
  // one choice per party, times the party size — the same rule
  // eventStats uses for seatless meals.
  const tableCountRow = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`)
      .get(eventId),
  );
  const hasSeats = (tableCountRow?.n ?? 0) > 0;
  // The meal is qualified (b.meal): BOTH bookings and guests carry a
  // `meal` column, and a bare `meal` is ambiguous on Postgres — the
  // live A9 guard 400'd with "column reference \"meal\" is ambiguous"
  // while SQLite resolved it silently (v2.5 live verification caught
  // it). Same qualified shape as eventStats' per-seat meal count.
  const rows_ = rows<{ meal: string | null; n: number }>(
    await db
      .prepare(
        hasSeats
          ? `SELECT b.meal, COUNT(*) AS n FROM bookings b
             JOIN guests g ON g.id = b.guest_id
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1 AND b.meal IS NOT NULL
             GROUP BY b.meal`
          : `SELECT g.meal, SUM(g.party_size) AS n FROM guests g
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1 AND g.meal IS NOT NULL
             GROUP BY g.meal`,
      )
      .all(eventId),
  );
  const out: Record<string, number> = {};
  for (const r of rows_) if (r.meal) out[r.meal] = r.n;
  return out;
}

/** Guest list / attendance as CSV (v2.5, A13). Host-gated at the route. */
export async function buildGuestCsv(eventId: string): Promise<string> {
  const db = await getDb();
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  // No GROUP_CONCAT: it is SQLite-only and the Postgres path has no
  // equivalent — the join happens in code, the same on both stores.
  const guests = rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM guests WHERE event_id = ? ORDER BY created_at`)
      .all(eventId),
  );
  const seatRows = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT b.guest_id, t.label AS table_label, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN tables t ON t.id = s.table_id
         WHERE s.event_id = ? ORDER BY t.label, CAST(s.label AS INTEGER)`,
      )
      .all(eventId),
  );
  const seatsByGuest = new Map<string, string[]>();
  for (const s of seatRows) {
    const list = seatsByGuest.get(s.guest_id as string) ?? [];
    list.push(`${s.table_label as string} ${s.seat_label as string}`);
    seatsByGuest.set(s.guest_id as string, list);
  }
  // CSV FORMULA INJECTION (P2-11, Wave 5): quoting a cell does NOT
  // stop Excel / Sheets from executing it — `"=2+5"` still runs as a
  // formula. Any cell whose first non-whitespace character can start
  // a formula is therefore neutralised OWASP-style: a single quote
  // is prepended, which spreadsheets treat as a text marker and hide,
  // so the host sees the value exactly as typed and nothing executes.
  // The quote is prepended at the very start of the cell, AHEAD of
  // any leading whitespace: a value like "  =2+5" or "\t=2+5" (only
  // reachable from a legacy row — cleanText trims / strips those on
  // the write path) is still safe, because the cell starts with `'`.
  // Trigger characters, per the OWASP CSV Injection cheat sheet:
  // `= + - @`, tab / CR as leading characters, plus `|` and `%`,
  // which some spreadsheet parsers also treat as formula starters.
  // `+` / `-` are the one exception: a phone number legitimately
  // starts with `+` ("+201001234567"), and a bare signed number
  // ("-5") evaluates to itself — no command can run from digits
  // alone. So `+` / `-` are neutralised UNLESS the rest of the cell
  // is a plain number / phone (digits, spaces, dashes, parens, dots):
  // `+2+5+cmd|...`, `+SUM(...)` and `-2+3+cmd|...` are still caught,
  // while real phone numbers export byte-for-byte as before.
  const isFormulaCell = (s: string): boolean => {
    const first = s.replace(/^[\s\uFEFF]+/, "")[0];
    if (first === undefined) return false;
    if (first === "=" || first === "@" || first === "|" || first === "%") return true;
    if (first === "+" || first === "-") {
      const rest = s.replace(/^[\s\uFEFF]+/, "").slice(1).trim();
      return !/^[0-9][0-9\s\-().]*$/.test(rest);
    }
    return false;
  };
  const esc = (v: string | number | null): string => {
    const s = v === null || v === undefined ? "" : String(v);
    // Neutralise first, then quote: a dangerous cell that also holds
    // a comma / quote / newline / CR needs both defences at once.
    const safe = isFormulaCell(s) ? `'${s}` : s;
    // \r joins the quote set: a bare CR inside an unquoted cell is a
    // row break to a spreadsheet, so it would corrupt the row layout.
    // A tab inside a cell is harmless (not a delimiter here) and is
    // left unquoted; a LEADING tab is caught by isFormulaCell above.
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [
    ["Name", "Party size", "Status", "Phone", "Group", "Meal", "Seats", "Note", "Answers", "Entry code", "Checked in at"].join(","),
  ];
  for (const g of guests) {
    // v2.5.1 (final regression): the custom-question ANSWERS were
    // missing from the export — the note was there, but the answer
    // to "Any allergies?" (the point of asking) never left the app.
    // "Q: A; Q2: A2", empty when the guest answered nothing.
    let answers = "";
    const rawAnswers = g.answers as string | null;
    if (rawAnswers) {
      try {
        answers = Object.entries(JSON.parse(rawAnswers) as Record<string, string>)
          .map(([q, a]) => `${q}: ${a}`)
          .join("; ");
      } catch {
        answers = "";
      }
    }
    lines.push(
      [
        esc(g.name as string),
        esc(g.party_size as number),
        esc(g.status as string),
        esc((g.phone as string | null) ?? ""),
        esc((g.group_name as string | null) ?? ""),
        esc((g.meal as string | null) ?? ""),
        esc((seatsByGuest.get(g.id as string) ?? []).join("; ")),
        esc((g.note as string | null) ?? ""),
        esc(answers),
        esc((g.entry_code as string | null) ?? ""),
        esc((g.checked_in_at as string | null) ?? ""),
      ].join(","),
    );
  }
  return lines.join("\r\n");
}

/**
 * Delete an event and everything in it (v2.2). Returns false when the
 * event does not exist. Tables, seats and keep-apart rules die with
 * the event row (ON DELETE CASCADE); check-in events reference guests
 * WITHOUT a cascade, so they go first — and guests go next, because
 * bookings cascade off guests while bookings.seat_id has NO cascade:
 * deleting the event row first would cascade to the seats while a
 * booking still referenced one, and Postgres refuses with a
 * foreign-key violation (v2.2 live bug — the booked "Live
 * Verification Dinner" survived the startup cleanup that way;
 * SQLite never enforces FKs, so the SQLite suite passed while live
 * Neon failed). One transaction: a half-deleted event is impossible.
 * The caller (the DELETE route) is host-gated.
 */
export async function deleteEvent(id: string): Promise<boolean> {
  let deleted = false;
  await withTransaction(async (tx) => {
    // Tombstones FIRST (v2.4, item 5): the event's name and every
    // guest's invitation token, written in the SAME transaction as the
    // delete — a half-deleted event can never leave a link pointing
    // at nothing. The rows let every surface that knew the event
    // answer 410 "deleted by the host" instead of a generic 404.
    const eventRow = row<{ name: string }>(
      await tx.prepare(`SELECT name FROM events WHERE id = ?`).get(id),
    );
    if (eventRow) {
      const deletedAt = nowIso();
      await tx.prepare(
        `INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at) VALUES (?, ?, ?)`,
      ).run(id, eventRow.name, deletedAt);
      const tokens = rows<{ token: string | null }>(
        await tx
          .prepare(`SELECT token FROM guests WHERE event_id = ? AND token IS NOT NULL`)
          .all(id),
      );
      const insertInvite = tx.prepare(
        `INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at) VALUES (?, ?, ?, ?)`,
      );
      for (const t of tokens) {
        if (t.token) await insertInvite.run(t.token, id, eventRow.name, deletedAt);
      }
    }
    await tx.prepare(
      `DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(id);
    // S-10 (migration 011): seats.booked_by / held_by now carry
    // composite FKs to guests, so the seats must be RELEASED before
    // the guests are deleted — deleting the guests first would hit
    // the FK while seats still reference them. The release is
    // idempotent (already-free seats match nothing) and the event
    // delete below still cascades the seats/tables away.
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL WHERE event_id = ?`,
    ).run(id);
    await tx.prepare(`DELETE FROM guests WHERE event_id = ?`).run(id);
    deleted =
      (await tx.prepare(`DELETE FROM events WHERE id = ?`).run(id)).changes > 0;
  });
  if (deleted) await recordAudit(id, "event_deleted", "host");
  return deleted;
}

export interface DeletedEvent {
  eventId: string;
  eventName: string;
  deletedAt: string;
}

/** The tombstone for a deleted event id (general link, dashboard). */
export async function getDeletedEvent(eventId: string): Promise<DeletedEvent | undefined> {
  const r = row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM deleted_events WHERE event_id = ?`)
      .get(eventId),
  );
  if (!r) return undefined;
  return {
    eventId: r.event_id as string,
    eventName: r.event_name as string,
    deletedAt: r.deleted_at as string,
  };
}

/** The tombstone for a deleted guest's invitation token. */
export async function getDeletedEventByToken(token: string): Promise<DeletedEvent | undefined> {
  const r = row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM deleted_event_invites WHERE token = ?`)
      .get(token),
  );
  if (!r) return undefined;
  return {
    eventId: r.event_id as string,
    eventName: r.event_name as string,
    deletedAt: r.deleted_at as string,
  };
}

export function mapEvent(r: Record<string, unknown>): Event {
  const mealOptions: string[] = JSON.parse(
    (r.meal_options as string) || '["Meat dish","Vegetarian dish"]',
  );
  const mealOptionsAr: string[] = JSON.parse(
    (r.meal_options_ar as string) || "[]",
  );
  while (mealOptionsAr.length < mealOptions.length) mealOptionsAr.push("");
  // One-time repair for events created before v1.3.1 (v1.4): an old
  // event whose Arabic meal name is blank reads the built-in default
  // ("Meat dish" → طبق لحم; the pre-v2.23 "Meat" → لحوم keys stay in
  // DEFAULT_MEAL_AR for the same reason) instead of falling back to
  // English in the Arabic UI. ONLY blanks are filled — a host-entered
  // Arabic name is never overwritten. Read-time only, so the stored
  // row is untouched until the host next saves Settings (which then
  // persists the repaired values naturally).
  for (let i = 0; i < mealOptions.length; i++) {
    if (!mealOptionsAr[i]) mealOptionsAr[i] = DEFAULT_MEAL_AR[mealOptions[i]] ?? "";
  }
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
  };
}

/** The general link was opened (one page load from a browser that
 * has not opened it before — the beacon route dedups repeats with a
 * marker cookie, so this counts distinct browsers, not raw loads
 * and not unique people; see the route and the LinksPanel copy). */
export async function recordGeneralLinkOpen(eventId: string): Promise<number> {
  await (await getDb()).prepare(`UPDATE events SET general_link_opens = general_link_opens + 1 WHERE id = ?`)
    .run(eventId);
  const found = row<{ n: number }>(
    await (await getDb()).prepare(`SELECT general_link_opens AS n FROM events WHERE id = ?`).get(eventId),
  );
  return found?.n ?? 0;
}

export function mapSeatView(r: Record<string, unknown>): SeatView {
  return {
    id: r.id as string,
    tableId: r.table_id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    status: r.status as Seat["status"],
    heldByGuestId: (r.held_by_guest_id as string | null) ?? null,
    holdExpiresAt: (r.hold_expires_at as string | null) ?? null,
    bookedByGuestId: (r.booked_by_guest_id as string | null) ?? null,
    tableLabel: r.table_label as string,
    tableKind: r.table_kind as "round" | "long" | "row" | "square" | "oval",
    tableVip: (r.table_vip as number) === 1,
    tableX: r.table_x as number,
    tableY: r.table_y as number,
  };
}

/* ==================================================================
 * v2.6 (P1-4) — numbers deadline + freeze.
 *
 * After the deadline the product itself freezes meal options and
 * guest seat/meal changes: the kitchen's number is the number the
 * product froze, not a sentence in a handover. The host can move the
 * deadline in Settings — setNumbersDeadline names the confirmed
 * guests the move affects, so the warning in Settings is specific.
 * ================================================================== */

/** True when the event's numbers deadline has passed. Null deadline = never frozen. */
export function isNumbersFrozen(event: { numbersDeadline: string | null }): boolean {
  if (!event.numbersDeadline) return false;
  const t = new Date(event.numbersDeadline).getTime();
  return !Number.isNaN(t) && Date.now() >= t;
}

/** Confirmed guests whose seat/meal a deadline move would affect. */
export async function confirmedGuests(eventId: string): Promise<{ guestId: string; guestName: string }[]> {
  const db = await getDb();
  return rows<{ id: string; name: string }>(
    await db
      .prepare(
        `SELECT id, name FROM guests WHERE event_id = ? AND status IN ('CONFIRMED', 'ARRIVED') ORDER BY created_at`,
      )
      .all(eventId),
  ).map((g) => ({ guestId: g.id, guestName: g.name }));
}

/**
 * Move (or clear) the numbers deadline. Returns the event and the
 * confirmed guests affected — the Settings screen names them in its
 * warning. Moving the deadline EARLIER freezes changes sooner; the
 * caller shows the affected names before the host confirms.
 */
export async function setNumbersDeadline(
  eventId: string,
  deadline: string | null,
  actor: AuditEntry["actor"] = "host",
): Promise<{ event: Event; affected: { guestId: string; guestName: string }[] }> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  if (deadline !== null) {
    const t = new Date(deadline).getTime();
    if (Number.isNaN(t)) throw new Error("That deadline is not a valid date and time.");
  }
  const affected = await confirmedGuests(eventId);
  const updated = await updateEventSettings(eventId, { numbersDeadline: deadline }, actor);
  await recordAudit(eventId, "numbers_deadline_changed", actor, deadline ?? "deadline cleared");
  return { event: updated, affected };
}
