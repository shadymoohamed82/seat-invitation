/** Read-only seating suggestions (verbatim from booking.ts). */
import { getDb, rows, type DbAdapter } from "@/lib/db";
import { getEvent } from "@/lib/events";
import { keptApartFrom, mustSitWith, tableViolatesKeepApart } from "./seating-rules";
import { sweepExpiredHolds } from "./booking-core";

/**
 * One-click seating suggestions (v2.5 — rewritten).
 *
 * The v1 rule said "emptiest first" but measured "most free seats",
 * so the 20-seat long tables were always the emptiest — and every
 * suggestion landed on the same long table, groups split across it.
 * The rule now is, in order:
 * 1. Keep a group together: a group is placed as ONE unit on a table
 *    that fits its TOTAL size — its booked table when it fits, else
 *    the best-fit round table, else a long table. Placing guests one
 *    at a time let an unrelated party take the rest of a group's
 *    table between its members (v2.5.1: Alpha 3+3 split).
 * 2. Best fit: among the tables that fit the whole unit, the one
 *    with the FEWEST free seats — a table fills up instead of every
 *    party spreading onto the emptiest one.
 * 3. Long tables are a last resort: they only take a party that does
 *    not fit any round table (a party over 12), or when no round
 *    table fits at all. A party of 2 never gets a 20-seat long table
 *    while a round table has room.
 * A unit that fits on no table falls back to per-guest placement.
 * VIP/front tables are suggested for VIP guests only (unchanged).
 * Returns at most one suggestion per unseated party.
 */
/**
 * Suggestion context (row 3 (g) split): the shared working state of
 * one suggestSeating run — the event's tables, where each group
 * already sits, the suggestions made so far this run, and how many
 * free seats on each table those suggestions already consumed.
 * suggestSeating is read-only (it never holds or books — the sweep
 * it runs first is its only write), so no transaction is involved
 * here and the split cannot change hold timing; holdSeat /
 * confirmBooking below are untouched.
 */
interface SuggestContext {
  db: DbAdapter;
  eventId: string;
  tables: Record<string, unknown>[];
  groupTable: Map<string, string>;
  suggestedOnTable: Map<string, string[]>;
  usedFree: Map<string, number>;
  suggestions: Suggestion[];
  /** REC-3C: separated hall (E11) — suggestions obey it like
   * every seating path; guestId → section id (null = unassigned). */
  sectionsOn: boolean;
  guestSection: Map<string, string | null>;
}

interface Suggestion {
  guestId: string;
  guestName: string;
  group: string | null;
  tableLabel: string;
  seatLabels: string[];
}

type SuggestUnit = { group: string | null; guests: Record<string, unknown>[]; total: number };

/** Free seats left on a table after this run's suggestions consumed some. */
function remainingSeats(ctx: SuggestContext, t: Record<string, unknown>): number {
  return (t.free as number) - (ctx.usedFree.get(t.id as string) ?? 0);
}

// Load the run's inputs: the unseated choose-mode guests, the
// non-VIP tables with their free counts, and where each group
// already sits (booked seats), so the next member of the group
// joins them instead of starting a new table.
async function loadSuggestInputs(
  db: DbAdapter,
  eventId: string,
): Promise<{
  unseated: Record<string, unknown>[];
  tables: Record<string, unknown>[];
  groupTable: Map<string, string>;
}> {
  const unseated = rows<Record<string, unknown>>(
    await db
      .prepare(
        // Tenant-scoped: only a seat in THIS event booked by the
        // guest excludes them — a corrupt foreign seat naming
        // them must not silently drop them from suggestions.
        // Projection: buildUnits/placeUnit consume only
        // id/name/party_size/group_name/access_request — SELECT *
        // also loaded every unseated guest's token, entry code,
        // phone and answers. group_name/access_request are
        // baseline-repair columns, already named in projections
        // elsewhere (guests/bulk.ts, host-calm/store.ts).
        `SELECT id, name, party_size, group_name, access_request FROM guests
         WHERE event_id = ? AND status = 'INVITED' AND mode = 'choose'
           AND (source != 'general' OR approved = 1)
           AND NOT EXISTS (SELECT 1 FROM seats
                           WHERE seats.event_id = guests.event_id
                             AND seats.booked_by_guest_id = guests.id)
         ORDER BY created_at`,
      )
      .all(eventId),
  );
  const tables = rows<Record<string, unknown>>(
    await db
      .prepare(
        // Seat side bound to the table's event: corrupt foreign
        // seats pointing at this table inflate neither total nor
        // free, so best-fit never promises seats that are not
        // this event's. (Inner join as before: a table with no
        // own-event seats is simply not a candidate.)
        `SELECT t.*, t.accessible AS accessible, COUNT(s.id) AS total,
                SUM(CASE WHEN s.status = 'FREE' THEN 1 ELSE 0 END) AS free
         FROM tables t JOIN seats s ON s.table_id = t.id AND s.event_id = t.event_id
         WHERE t.event_id = ? AND t.vip = 0
         GROUP BY t.id ORDER BY t.label`,
      )
      .all(eventId),
  );
  const groupTable = new Map<string, string>();
  const seatedGroups = rows<{ group_name: string | null; label: string }>(
    await db
      .prepare(
        // Tenant-scoped joins: bound on BOTH sides, so a corrupt
        // or pre-composite-FK booking on a foreign seat/table
        // never steers this event's group suggestion by a foreign
        // table label. bookings.event_id is not named (pre-010).
        `SELECT g.group_name, t.label FROM bookings b
         JOIN guests g ON g.id = b.guest_id
         JOIN seats s ON s.id = b.seat_id AND s.event_id = g.event_id
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE g.event_id = ? AND g.group_name IS NOT NULL AND g.group_name != ''
         ORDER BY b.created_at`,
      )
      .all(eventId),
  );
  for (const sg of seatedGroups) {
    if (sg.group_name && !groupTable.has(sg.group_name)) {
      groupTable.set(sg.group_name, sg.label);
    }
  }
  return { unseated, tables, groupTable };
}

// Free seat labels on a table, skipping the ones already suggested
// on it this run (suggestions consume the lowest labels first).
async function takeFreeSeats(
  db: DbAdapter,
  eventId: string,
  tableId: string,
  offset: number,
  n: number,
): Promise<string[]> {
  const labels = rows<{ label: string }>(
    await db
      .prepare(
        // Event-bound: a corrupt foreign seat pointing at this
        // table contributes no label to the suggestion.
        `SELECT label FROM seats WHERE table_id = ? AND event_id = ? AND status = 'FREE' ORDER BY CAST(label AS INTEGER)`,
      )
      .all(tableId, eventId),
  ).map((s) => s.label);
  return labels.slice(offset, offset + n);
}

// A table is only a candidate when it fits the whole unit AND breaks
// no keep-apart rule for any guest in it.
// v2.6 (P1-3 + P0-4): the keep-apart checks are async, so `fits` is
// an async function with explicit loops — `.some()` / `.filter()` /
// `.find()` with an async predicate would be silently always-truthy
// (a Promise is truthy), which would seat kept-apart guests
// together. Every candidate is checked sequentially here; the
// candidate set is one event's tables, so this stays fast.
async function tableFits(
  ctx: SuggestContext,
  t: Record<string, unknown>,
  size: number,
  guestIds: string[],
): Promise<boolean> {
  if (remainingSeats(ctx, t) < size) return false;
  if (ctx.sectionsOn) {
    // Same rule assertSeatEligible enforces on assign/hold/change:
    // a guest sits only in their own hall, and an unassigned guest
    // has no hall to suggest yet (the host assigns one first).
    // Before, suggestions proposed the other hall and applying
    // them then refused WRONG_HALL.
    const tableSection = (t.section_id as string | null) ?? null;
    for (const gid of guestIds) {
      if (!tableSection || ctx.guestSection.get(gid) !== tableSection) return false;
    }
  }
  for (const gid of guestIds) {
    if (await tableViolatesKeepApart(ctx.eventId, t.id as string, gid)) return false;
  }
  // Nobody already suggested onto this table may be kept apart
  // from anyone in this unit.
  for (const suggestedId of ctx.suggestedOnTable.get(t.id as string) ?? []) {
    for (const gid of guestIds) {
      if ((await keptApartFrom(ctx.eventId, gid)).includes(suggestedId)) return false;
      if ((await keptApartFrom(ctx.eventId, suggestedId)).includes(gid)) return false;
    }
  }
  return true;
}

/** Best fit first: fewest free seats, then label order. Sorts in place. */
function sortTablesBestFit(ctx: SuggestContext, list: Record<string, unknown>[]): Record<string, unknown>[] {
  return list.sort(
    (a, b) =>
      remainingSeats(ctx, a) - remainingSeats(ctx, b) ||
      String(a.label).localeCompare(String(b.label)),
  );
}

/** For a guest with an access request, accessible tables first. */
function accessibleFirst(
  ctx: SuggestContext,
  list: Record<string, unknown>[],
  preferAccessible: boolean,
): Record<string, unknown>[] {
  return preferAccessible
    ? [...list].sort(
        (a, b) =>
          Number(b.accessible ?? 0) - Number(a.accessible ?? 0) ||
          remainingSeats(ctx, a) - remainingSeats(ctx, b) ||
          String(a.label).localeCompare(String(b.label)),
      )
    : list;
}

// Pick a table for `size` seats, in order: the group's booked
// table, best-fit round table, best-fit long table. Returns the
// table or undefined when nothing fits the whole size.
// Long tables are not "round": kind is "long" or "row" (cinema).
async function pickTable(
  ctx: SuggestContext,
  size: number,
  group: string | null,
  guestIds: string[] = [],
  preferAccessible = false,
): Promise<Record<string, unknown> | undefined> {
  const { tables } = ctx;
  if (group) {
    const gt = ctx.groupTable.get(group);
    if (gt) {
      for (const x of tables) {
        if (x.label === gt && (await tableFits(ctx, x, size, guestIds))) return x;
      }
    }
  }
  const bestFit = async (kind: string): Promise<Record<string, unknown> | undefined> => {
    const candidates: Record<string, unknown>[] = [];
    for (const t of tables) {
      if ((t.kind as string) === kind && (await tableFits(ctx, t, size, guestIds))) candidates.push(t);
    }
    return accessibleFirst(ctx, sortTablesBestFit(ctx, candidates), preferAccessible)[0];
  };
  const round = await bestFit("round");
  if (round) return round;
  const others: Record<string, unknown>[] = [];
  for (const t of tables) {
    if ((t.kind as string) !== "round" && (await tableFits(ctx, t, size, guestIds))) others.push(t);
  }
  return accessibleFirst(ctx, sortTablesBestFit(ctx, others), preferAccessible)[0];
}

// Place ONE guest on a table that fits their whole party, using the
// group's table first. Used as the fallback when a whole unit does
// not fit anywhere (better a split suggestion than none).
async function placeGuest(ctx: SuggestContext, guest: Record<string, unknown>): Promise<void> {
  const partySize = guest.party_size as number;
  const group = (guest.group_name as string | null) ?? null;
  const table = await pickTable(
    ctx,
    partySize,
    group,
    [guest.id as string],
    !!(guest.access_request as string | null),
  );
  if (!table) return;
  const offset = ctx.usedFree.get(table.id as string) ?? 0;
  const freeSeats = await takeFreeSeats(ctx.db, ctx.eventId, table.id as string, offset, partySize);
  if (freeSeats.length < partySize) return;
  ctx.usedFree.set(table.id as string, offset + partySize);
  if (group) ctx.groupTable.set(group, table.label as string);
  ctx.suggestedOnTable.set(table.id as string, [
    ...(ctx.suggestedOnTable.get(table.id as string) ?? []),
    guest.id as string,
  ]);
  ctx.suggestions.push({
    guestId: guest.id as string,
    guestName: guest.name as string,
    group,
    tableLabel: table.label as string,
    seatLabels: freeSeats,
  });
}

// v2.5.1 (item 3): place a GROUP as one unit. The v2.5 code placed
// guests one at a time, so between Alpha's first 3 seats and its
// second 3, an unrelated party could take the rest of Alpha's
// best-fit table (best fit = fewest free seats) — and Alpha's second
// member was then suggested onto another table: "we keep groups
// together" while splitting one. A unit is placed only on a table
// that fits its TOTAL size, so a group lands together whenever any
// table fits it. Groups go first (largest first) so a solo party
// can never steal the table a group needs; solos follow in
// creation order. A unit that fits nowhere falls back to
// per-guest placement — a split suggestion beats no suggestion.
function buildUnits(unseated: Record<string, unknown>[]): SuggestUnit[] {
  const units: SuggestUnit[] = [];
  for (const guest of unseated) {
    const group = (guest.group_name as string | null) ?? null;
    if (group) {
      const unit = units.find((u) => u.group === group);
      if (unit) {
        unit.guests.push(guest);
        unit.total += guest.party_size as number;
      } else {
        units.push({ group, guests: [guest], total: guest.party_size as number });
      }
    } else {
      units.push({ group: null, guests: [guest], total: guest.party_size as number });
    }
  }
  return units;
}

// v2.7 (rules engine): must_together pairs are one unit even when
// they share no group name. Union-find over the unseated guests,
// then merge units that share a root — a pair the host said must
// sit together is never suggested onto two tables. (must_apart is
// already enforced by pickTable via keep_apart; vip_near_stage is
// evaluation-only — see evaluateSeatingRules.)
async function mergeMustTogetherUnits(
  units: SuggestUnit[],
  unseated: Record<string, unknown>[],
  eventId: string,
): Promise<SuggestUnit[]> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    parent.set(x, parent.get(x) ?? x);
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const union = (a: string, b: string) => {
    parent.set(find(a), find(b));
  };
  for (const guest of unseated) {
    for (const other of await mustSitWith(eventId, guest.id as string)) {
      union(guest.id as string, other);
    }
  }
  const merged: SuggestUnit[] = [];
  for (const unit of units) {
    const root = find(unit.guests[0].id as string);
    const existing = merged.find(
      (u) => find(u.guests[0].id as string) === root,
    );
    if (existing) {
      existing.guests.push(...unit.guests);
      existing.total += unit.total;
      // A merged unit keeps the first group's name (or null) — the
      // group name is a label for the dashboard, not a constraint.
    } else {
      merged.push(unit);
    }
  }
  return merged;
}

function sortUnits(units: SuggestUnit[]): void {
  units.sort((a, b) => {
    // v2.6 (P0-4): guests with an access request are placed first,
    // so an accessible table is never taken by a party that does not
    // need it before they are seated.
    const aAccess = a.guests.some((g) => g.access_request) ? 0 : 1;
    const bAccess = b.guests.some((g) => g.access_request) ? 0 : 1;
    if (aAccess !== bAccess) return aAccess - bAccess;
    const aGrouped = a.group !== null ? 0 : 1;
    const bGrouped = b.group !== null ? 0 : 1;
    if (aGrouped !== bGrouped) return aGrouped - bGrouped;
    return b.total - a.total;
  });
}

/** Place one unit on a table that fits its total size, or fall back
 * to per-guest placement when nothing fits the whole unit. */
async function placeUnit(ctx: SuggestContext, unit: SuggestUnit): Promise<void> {
  const table = await pickTable(
    ctx,
    unit.total,
    unit.group,
    unit.guests.map((g) => g.id as string),
    unit.guests.some((g) => g.access_request),
  );
  if (!table) {
    for (const guest of unit.guests) await placeGuest(ctx, guest);
    return;
  }
  const offset = ctx.usedFree.get(table.id as string) ?? 0;
  const labels = await takeFreeSeats(ctx.db, ctx.eventId, table.id as string, offset, unit.total);
  if (labels.length < unit.total) {
    for (const guest of unit.guests) await placeGuest(ctx, guest);
    return;
  }
  ctx.usedFree.set(table.id as string, offset + unit.total);
  if (unit.group) ctx.groupTable.set(unit.group, table.label as string);
  ctx.suggestedOnTable.set(table.id as string, [
    ...(ctx.suggestedOnTable.get(table.id as string) ?? []),
    ...unit.guests.map((g) => g.id as string),
  ]);
  let at = 0;
  for (const guest of unit.guests) {
    const partySize = guest.party_size as number;
    ctx.suggestions.push({
      guestId: guest.id as string,
      guestName: guest.name as string,
      group: unit.group,
      tableLabel: table.label as string,
      seatLabels: labels.slice(at, at + partySize),
    });
    at += partySize;
  }
}

export async function suggestSeating(eventId: string): Promise<{
  guestId: string;
  guestName: string;
  group: string | null;
  tableLabel: string;
  seatLabels: string[];
}[]> {
  const db = await getDb();
  await sweepExpiredHolds(eventId);
  const { unseated, tables, groupTable } = await loadSuggestInputs(db, eventId);
  // Separated hall only: one extra scoped read of the unseated
  // guests' sections (the main projection stays lean, and a
  // pre-043 database with sections off never names the column).
  const sectionsOn = !!(await getEvent(eventId))?.hallSections;
  const guestSection = new Map<string, string | null>();
  if (sectionsOn && unseated.length > 0) {
    const marks = unseated.map(() => "?").join(",");
    for (const r of rows<{ id: string; section_id: string | null }>(
      await db
        .prepare(`SELECT id, section_id FROM guests WHERE event_id = ? AND id IN (${marks})`)
        .all(eventId, ...unseated.map((g) => g.id as string)),
    )) {
      guestSection.set(r.id, r.section_id ?? null);
    }
  }
  const ctx: SuggestContext = {
    db,
    eventId,
    tables,
    groupTable,
    suggestedOnTable: new Map(),
    usedFree: new Map(),
    suggestions: [],
    sectionsOn,
    guestSection,
  };
  // v2.6 (P1-3): guests already SUGGESTED onto a table this run. The
  // DB check (tableViolatesKeepApart) only sees booked/held seats —
  // a suggestion is neither — so without this, two kept-apart guests
  // could both be suggested onto the same table in one run.
  // (Tracked in ctx.suggestedOnTable above.)
  let units = buildUnits(unseated);
  units = await mergeMustTogetherUnits(units, unseated, eventId);
  sortUnits(units);
  for (const unit of units) await placeUnit(ctx, unit);
  return ctx.suggestions;
}

/**
 * v2.6 (P0-3) — a confirmed guest changes their seat and/or meal.
 *
 * The common real case ("my friend booked table 6, I'm on table 9")
 * used to become an HR support ticket; now the guest moves in
 * seconds, without the host. Rules, all server-side:
 * - Only a CONFIRMED (or ARRIVED) guest, with a booking to change.
 * - Same seat count as they hold (changing seats, not party size —
 *   a shortfall still goes through confirm's partyComing path).
 * - New seats must be FREE (or their own), pass keep-apart, and
 *   pass the accessible hold-back, exactly like a fresh hold.
 * - The meal must be one of the event's options (the route checks
 *   this too; defense in depth here).
 * - After the numbers deadline the change is REFUSED with FROZEN
 *   and a reason pointing at the host — the kitchen's number is
 *   frozen. A meal-only change (newSeatIds empty) follows the same
 *   freeze.
 * Atomic: old bookings die and new ones are written in ONE
 * transaction — a half-moved guest is impossible.
 */
