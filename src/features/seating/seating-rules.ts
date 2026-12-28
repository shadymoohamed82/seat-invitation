/**
 * Seating rules — the graded rules engine, data model + API layer (v2.7).
 *
 * Competitor lesson (PerfectTablePlan): seating is a rules engine,
 * not just a map. The host states constraints; the product evaluates
 * them against the current seating and warns when they cannot all
 * hold — it never silently seats two people together who must not be.
 *
 * Rule kinds (graded — the grade is what the engine does with a breach):
 * - `must_together` — these two guests sit at the SAME table. Hard:
 *   suggestions seat them as one unit, self-pick at a table without
 *   the other is warned, evaluation flags a breach.
 * - `prefer_near` — these two guests sit at the SAME table or a
 *   neighbouring table if possible. Soft: evaluation warns, nothing
 *   refuses.
 * - `must_apart` — these two guests never share a table. Hard:
 *   enforced on every seating path (this table duplicates the
 *   keep_apart table, which stays the enforcement source of truth —
 *   adding a must_apart rule here also writes a keep_apart row, and
 *   removing it removes the paired row, so the two can never drift).
 * - `vip_near_stage` — this VIP guest sits at a front table (the
 *   first two table rows). Soft-hard: suggestions prefer front
 *   tables for them; evaluation warns when they sit at the back.
 * NOTE (row 3, R2): keep-apart.ts is merged INTO this file
 * instead of living beside it — feature internals cannot import
 * each other (scripts/check-feature-boundaries.mjs, R2; the same
 * reason templates.ts is one file). The keep-apart engine is the
 * section below; the graded rules engine follows it. The public
 * API is unchanged (src/features/seating/index.ts).
 *
 * A rule is between guests of the same event, never a guest and
 * themselves, never duplicated (symmetric pairs are one rule).
 */
// Seating feature (row 3, feature boundaries): moved verbatim from
// src/lib/seating-rules.ts — the graded rules engine belongs to
// seating. Internal imports now point at shared (@/lib/*). The
// keep-apart engine is merged INTO this file (see NOTE below) —
// feature internals cannot import each other (R2), so the two
// engines share one module. The
// Hall reads are a sibling module (hall-reads.ts, row 5 5D): R2
// forbids the sibling import, so listTablesWithSeats routes
// through the venues shim re-export (D-5-8).
import { getDb, row, rows, withTransaction, nowIso, type DbAdapter } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { BookingError } from "@/lib/error-codes";
import { listTablesWithSeats } from "./hall-reads";
// Check7 slice B: rule types live in shared (seating-rule-types.ts);
// re-exported so the seating public surface is unchanged.
import type {
  RuleWarning,
  SeatingRule,
  SeatingRuleKind,
} from "@/lib/shared/seating-rule-types";
export type {
  RuleWarning,
  SeatingRule,
  SeatingRuleKind,
} from "@/lib/shared/seating-rule-types";

/**
 * Keep-apart rules (v2.6, P1-3).
 *
 * The host marks pairs of guests who must not share a table. The rule
 * is enforced on EVERY path that puts a guest at a table — suggestions,
 * auto-seat (suggestions), host assign, guest self-pick (hold), and
 * guest seat changes — never in just one of them. A refused pick says
 * why ("those two guests must not sit at the same table — ask the
 * host"), it never silently allows it. Rules are visible on the
 * dashboard (listKeepApart) and removable (removeKeepApart).
 *
 * Pairs are symmetric: (A, B) is the same rule as (B, A). A guest
 * cannot be kept apart from themselves, and the same pair cannot be
 * added twice.
 */
// seating-rules engine beside it is a sibling (./seating-rules).

export interface KeepApartRule {
  id: string;
  eventId: string;
  guestAId: string;
  guestAName: string;
  guestBId: string;
  guestBName: string;
}

/**
 * Atomicity (Lane A): every rule write is check-then-write, so it
 * runs in ONE transaction under the event-row lock — the
 * link-resends dedupe precedent. On Postgres the lock serialises
 * concurrent writers for the event (the second waits, then sees
 * the committed row and gets the duplicate/conflict answer);
 * SQLite serialises writers with BEGIN IMMEDIATE, so it needs no
 * lock clause. Without this, two concurrent adds could both pass
 * the check and insert duplicates — or a must_together +
 * must_apart contradiction — and a must_apart rule could land
 * while its keep_apart enforcement silently failed. Callers must
 * not already hold a transaction (the seating-rules / keep-apart
 * routes do not).
 */
async function lockEventRow(tx: DbAdapter, eventId: string): Promise<void> {
  if (tx.kind === "pg") {
    await tx.prepare(`SELECT id FROM events WHERE id = ? FOR UPDATE`).get(eventId);
  }
}

/** Tenant-scoped guest lookup: name only, only inside this event. */
async function guestNameInEvent(
  tx: DbAdapter,
  eventId: string,
  guestId: string,
): Promise<string | undefined> {
  const found = row<{ name: string }>(
    await tx
      .prepare(`SELECT name FROM guests WHERE id = ? AND event_id = ?`)
      .get(guestId, eventId),
  );
  return found?.name;
}

const PAIR_WHERE = `((guest_a_id = ? AND guest_b_id = ?) OR (guest_a_id = ? AND guest_b_id = ?))`;

async function keepApartPairExists(
  tx: DbAdapter,
  eventId: string,
  guestAId: string,
  guestBId: string,
): Promise<boolean> {
  const existing = row<{ id: string }>(
    await tx
      .prepare(`SELECT id FROM keep_apart WHERE event_id = ? AND ${PAIR_WHERE}`)
      .get(eventId, guestAId, guestBId, guestBId, guestAId),
  );
  return existing !== undefined;
}

async function insertKeepApartRow(
  tx: DbAdapter,
  eventId: string,
  guestAId: string,
  guestBId: string,
): Promise<string> {
  const id = newId();
  await tx
    .prepare(`INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`)
    .run(id, eventId, guestAId, guestBId);
  return id;
}

/** Does a graded rule of `kind` already pair these two guests? */
async function pairRuleExists(
  tx: DbAdapter,
  eventId: string,
  kind: SeatingRuleKind,
  guestAId: string,
  guestBId: string,
): Promise<boolean> {
  const found = row<{ id: string }>(
    await tx
      .prepare(`SELECT id FROM seating_rules WHERE event_id = ? AND kind = ? AND ${PAIR_WHERE}`)
      .get(eventId, kind, guestAId, guestBId, guestBId, guestAId),
  );
  return found !== undefined;
}

export async function addKeepApart(eventId: string, guestAId: string, guestBId: string): Promise<KeepApartRule> {
  if (guestAId === guestBId) {
    throw new Error("A guest cannot be kept apart from themselves.");
  }
  return withTransaction(async (tx) => {
    await lockEventRow(tx, eventId);
    const aName = await guestNameInEvent(tx, eventId, guestAId);
    const bName = await guestNameInEvent(tx, eventId, guestBId);
    if (aName === undefined || bName === undefined) {
      throw new Error("Both guests must belong to this event.");
    }
    if (await keepApartPairExists(tx, eventId, guestAId, guestBId)) {
      throw new Error("Those two guests are already kept apart.");
    }
    // REC-3C: the contradiction guard must hold on BOTH write
    // paths — addSeatingRule refused must_apart over must_together,
    // but this direct keep-apart path created the same contradiction
    // silently (evaluation then warned forever, suggestions could
    // never satisfy both).
    if (await pairRuleExists(tx, eventId, "must_together", guestAId, guestBId)) {
      throw new BookingError(
        "RULE_CONFLICT",
        "Those two guests already have a must together rule — remove it first.",
      );
    }
    const id = await insertKeepApartRow(tx, eventId, guestAId, guestBId);
    return { id, eventId, guestAId, guestAName: aName, guestBId, guestBName: bName };
  });
}

export async function removeKeepApart(eventId: string, ruleId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    await lockEventRow(tx, eventId);
    const found = row<{ guest_a_id: string; guest_b_id: string }>(
      await tx
        .prepare(`SELECT guest_a_id, guest_b_id FROM keep_apart WHERE id = ? AND event_id = ?`)
        .get(ruleId, eventId),
    );
    if (!found) return false;
    const deleted = await tx
      .prepare(`DELETE FROM keep_apart WHERE id = ? AND event_id = ?`)
      .run(ruleId, eventId);
    if (deleted.changes === 0) return false;
    // REC-3C: mirror removeSeatingRule — a paired must_apart rule
    // whose enforcement row just went must not stay displayed as
    // a rule nothing enforces. Removing keep-apart removes the pair.
    await tx
      .prepare(`DELETE FROM seating_rules WHERE event_id = ? AND kind = 'must_apart' AND ${PAIR_WHERE}`)
      .run(eventId, found.guest_a_id, found.guest_b_id, found.guest_b_id, found.guest_a_id);
    return true;
  });
}

export async function listKeepApart(eventId: string): Promise<KeepApartRule[]> {
  // Slice H: one JOIN, not 1 + 2N guest lookups fanned out with
  // Promise.all against the pg pool (max 2) on every dashboard load.
  // Joins are tenant-scoped: a corrupt cross-event row reads as
  // "Removed guest", never another event's guest name.
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT k.id, k.event_id, k.guest_a_id, k.guest_b_id,
                ga.name AS guest_a_name, gb.name AS guest_b_name
         FROM keep_apart k
         LEFT JOIN guests ga ON ga.id = k.guest_a_id AND ga.event_id = k.event_id
         LEFT JOIN guests gb ON gb.id = k.guest_b_id AND gb.event_id = k.event_id
         WHERE k.event_id = ? ORDER BY k.id`,
      )
      .all(eventId),
  );
  return found.map((r) => ({
    id: r.id as string,
    eventId: r.event_id as string,
    guestAId: r.guest_a_id as string,
    guestAName: (r.guest_a_name as string | null) ?? "Removed guest",
    guestBId: r.guest_b_id as string,
    guestBName: (r.guest_b_name as string | null) ?? "Removed guest",
  }));
}

/**
 * The guests `guestId` must not share a table with, in this event.
 * (Both directions of every pair, plus the guest's own id is never
 * in the set.)
 */
export async function keptApartFrom(eventId: string, guestId: string): Promise<string[]> {
  const db = await getDb();
  const found = rows<{ other: string }>(
    await db
      .prepare(
        `SELECT guest_b_id AS other FROM keep_apart WHERE event_id = ? AND guest_a_id = ?
         UNION SELECT guest_a_id AS other FROM keep_apart WHERE event_id = ? AND guest_b_id = ?`,
      )
      .all(eventId, guestId, eventId, guestId),
  );
  return found.map((r) => r.other);
}

/**
 * Would seating `guestId` at `tableId` break a keep-apart rule?
 * A table "holds" a guest when they have a BOOKED seat there, or a
 * live HELD seat there. Expired holds do not count (sweepExpiredHolds
 * runs on reads; the check also ignores expired holds explicitly).
 */
export async function tableViolatesKeepApart(eventId: string, tableId: string, guestId: string): Promise<boolean> {
  const others = await keptApartFrom(eventId, guestId);
  if (others.length === 0) return false;
  const db = await getDb();
  const placeholders = others.map(() => "?").join(",");
  const found = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM seats
         WHERE event_id = ? AND table_id = ?
           AND ((status = 'BOOKED' AND booked_by_guest_id IN (${placeholders}))
             OR (status = 'HELD' AND held_by_guest_id IN (${placeholders}) AND hold_expires_at > ?))`,
      )
      .get(eventId, tableId, ...others, ...others, nowIso()),
  );
  return (found?.n ?? 0) > 0;
}


const KINDS: SeatingRuleKind[] = ["must_together", "prefer_near", "must_apart", "vip_near_stage"];

export async function addSeatingRule(
  eventId: string,
  kind: SeatingRuleKind,
  guestAId: string,
  guestBId: string | null,
  note?: string,
): Promise<SeatingRule> {
  if (!KINDS.includes(kind)) throw new Error("Unknown seating rule kind.");
  // One transaction under the event-row lock (see lockEventRow):
  // guest validation, duplicate/opposite checks, the rule insert
  // and the must_apart keep_apart enforcement land together or
  // not at all — a displayed rule is always an enforced rule.
  return withTransaction(async (tx) => {
    await lockEventRow(tx, eventId);
    const aName = await guestNameInEvent(tx, eventId, guestAId);
    if (aName === undefined) throw new Error("The first guest must belong to this event.");
    let bName: string | null = null;
    if (kind === "vip_near_stage") {
      if (guestBId) throw new Error("A VIP-near-stage rule names one guest only.");
    } else {
      if (!guestBId) throw new Error("This rule needs two guests.");
      if (guestBId === guestAId) throw new Error("A guest cannot have a seating rule with themselves.");
      const foundB = await guestNameInEvent(tx, eventId, guestBId);
      if (foundB === undefined) throw new Error("Both guests must belong to this event.");
      bName = foundB;
    }
    // NOTE: `= ?` (not `IS ?`) — a bound parameter after IS is a syntax
    // error on Postgres. guestBId is non-null for every kind checked
    // here; vip_near_stage duplicates are checked by guest alone below.
    const existing = row<{ id: string }>(
      await tx
        .prepare(
          `SELECT id FROM seating_rules WHERE event_id = ? AND kind = ? AND ${PAIR_WHERE}`,
        )
        .get(eventId, kind, guestAId, guestBId, guestBId, guestAId),
    );
    if (existing) throw new Error("That seating rule already exists.");
    if (kind === "vip_near_stage") {
      const dup = row<{ id: string }>(
        await tx
          .prepare(
            `SELECT id FROM seating_rules WHERE event_id = ? AND kind = 'vip_near_stage' AND guest_a_id = ?`,
          )
          .get(eventId, guestAId),
      );
      if (dup) throw new Error("That guest already has a VIP-near-stage rule.");
    }
    // must_together and must_apart are mutually exclusive for a pair.
    if ((kind === "must_together" || kind === "must_apart") && guestBId) {
      const opposite = kind === "must_together" ? "must_apart" : "must_together";
      if (await pairRuleExists(tx, eventId, opposite, guestAId, guestBId)) {
        // A typed BookingError, not a plain Error: handleError maps it
        // to the registry's RULE_CONFLICT 409 (a plain Error would land
        // as 400 VALIDATION_FAILED). The reason is preserved in the
        // message, and the UI already handles RULE_CONFLICT.
        throw new BookingError(
          "RULE_CONFLICT",
          `Those two guests already have a ${opposite.replace("_", " ")} rule — remove it first.`,
        );
      }
      // REC-3C: a keep_apart row added directly (no graded rule)
      // is the same contradiction for must_together — refuse here
      // too, or the pair is simultaneously forced together and apart.
      if (
        kind === "must_together" &&
        (await keepApartPairExists(tx, eventId, guestAId, guestBId))
      ) {
        throw new BookingError(
          "RULE_CONFLICT",
          "Those two guests are kept apart — remove that rule first.",
        );
      }
    }
    const id = newId();
    const cleanNote = note?.trim() ? note.trim() : null;
    await tx.prepare(
      `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, eventId, kind, guestAId, guestBId, cleanNote, nowIso());
    // must_apart is enforced by keep_apart on every seating path —
    // write the enforcement row in this same transaction. A
    // pre-existing keep_apart row (added before this rule) already
    // enforces it, so it is kept as the one enforcement row; any
    // other failure propagates and rolls the rule back with it.
    if (kind === "must_apart" && guestBId) {
      if (!(await keepApartPairExists(tx, eventId, guestAId, guestBId))) {
        await insertKeepApartRow(tx, eventId, guestAId, guestBId);
      }
    }
    return {
      id,
      eventId,
      kind,
      guestAId,
      guestAName: aName,
      guestBId,
      guestBName: bName,
      note: cleanNote,
    };
  });
}

export async function removeSeatingRule(eventId: string, ruleId: string): Promise<boolean> {
  // Rule + paired keep_apart enforcement delete in one transaction
  // under the event-row lock: the two tables can never drift, and
  // a concurrent add cannot interleave between the deletes.
  return withTransaction(async (tx) => {
    await lockEventRow(tx, eventId);
    const found = row<{ kind: string; guest_a_id: string; guest_b_id: string | null }>(
      await tx.prepare(`SELECT kind, guest_a_id, guest_b_id FROM seating_rules WHERE id = ? AND event_id = ?`).get(ruleId, eventId),
    );
    if (!found) return false;
    if (found.kind === "must_apart" && found.guest_b_id) {
      await tx
        .prepare(`DELETE FROM keep_apart WHERE event_id = ? AND ${PAIR_WHERE}`)
        .run(eventId, found.guest_a_id, found.guest_b_id, found.guest_b_id, found.guest_a_id);
    }
    const deleted = await tx
      .prepare(`DELETE FROM seating_rules WHERE id = ? AND event_id = ?`)
      .run(ruleId, eventId);
    return deleted.changes > 0;
  });
}

export async function listSeatingRules(eventId: string): Promise<SeatingRule[]> {
  // Slice H: one JOIN, not 1 + 2N guest lookups (see listKeepApart).
  // Explicit columns and tenant-scoped joins: a corrupt cross-event
  // row reads as "Removed guest", never another event's guest name.
  const found = rows<Record<string, unknown>>(
    await (await getDb())
      .prepare(
        `SELECT sr.id, sr.event_id, sr.kind, sr.guest_a_id, sr.guest_b_id, sr.note,
                ga.name AS guest_a_name, gb.name AS guest_b_name
         FROM seating_rules sr
         LEFT JOIN guests ga ON ga.id = sr.guest_a_id AND ga.event_id = sr.event_id
         LEFT JOIN guests gb ON gb.id = sr.guest_b_id AND gb.event_id = sr.event_id
         WHERE sr.event_id = ? ORDER BY sr.created_at`,
      )
      .all(eventId),
  );
  return found.map((r) => ({
    id: r.id as string,
    eventId: r.event_id as string,
    kind: r.kind as SeatingRuleKind,
    guestAId: r.guest_a_id as string,
    guestAName: (r.guest_a_name as string | null) ?? "Removed guest",
    guestBId: (r.guest_b_id as string | null) ?? null,
    guestBName: r.guest_b_id
      ? ((r.guest_b_name as string | null) ?? "Removed guest")
      : null,
    note: (r.note as string | null) ?? null,
  }));
}

/** The guests `guestId` must sit WITH, in this event (must_together, both directions). */
export async function mustSitWith(eventId: string, guestId: string): Promise<string[]> {
  const found = rows<{ other: string }>(
    await (await getDb()).prepare(
        `SELECT guest_b_id AS other FROM seating_rules WHERE event_id = ? AND kind = 'must_together' AND guest_a_id = ?
         UNION SELECT guest_a_id AS other FROM seating_rules WHERE event_id = ? AND kind = 'must_together' AND guest_b_id = ?`,
      )
      .all(eventId, guestId, eventId, guestId),
  );
  return found.map((r) => r.other);
}


/**
 * Evaluate every rule against the CURRENT seating (booked seats only;
 * holds are not seats yet). Returns one warning per breached rule —
 * an empty list means every rule holds. Unsatisfiable combinations
 * (A must sit with B, B must sit apart from A — refused at write
 * time, so this should not happen) surface here as hard warnings
 * rather than silently passing.
 */
export async function evaluateSeatingRules(eventId: string): Promise<RuleWarning[]> {
  const rules = await listSeatingRules(eventId);
  if (rules.length === 0) return [];
  const warnings: RuleWarning[] = [];
  // Where each guest sits. REC-3C: a party can be split across
  // tables (host assigns seat by seat), so a guest maps to EVERY
  // table they hold a booked seat at, keyed by table id — the old
  // single-label map kept only the last table, inventing
  // must_together breaches and missing must_apart ones.
  const tables = await listTablesWithSeats(eventId);
  type GuestTable = { id: string; label: string; order: number };
  const tablesOfGuest = new Map<string, GuestTable[]>();
  tables.forEach((t, i) => {
    for (const s of t.seats) {
      if (s.status !== "BOOKED" || !s.bookedByGuestId) continue;
      const list = tablesOfGuest.get(s.bookedByGuestId) ?? [];
      if (!list.some((x) => x.id === t.id)) list.push({ id: t.id, label: t.label, order: i });
      tablesOfGuest.set(s.bookedByGuestId, list);
    }
  });
  const labels = (list: GuestTable[]) => list.map((t) => t.label).join(", ");
  for (const rule of rules) {
    const tablesA = tablesOfGuest.get(rule.guestAId) ?? [];
    if (rule.kind === "vip_near_stage") {
      if (tablesA.length === 0) continue; // unseated yet — nothing to judge
      // Front = the first two table rows in reading order. A split
      // party with any front seat is near the stage.
      if (tablesA.every((t) => t.order >= 2)) {
        warnings.push({
          ruleId: rule.id,
          kind: rule.kind,
          guestAName: rule.guestAName,
          guestBName: null,
          message: `${rule.guestAName} is a VIP who should sit near the stage, but is at ${labels(tablesA)}.`,
          severity: "soft",
        });
      }
      continue;
    }
    if (!rule.guestBId) continue;
    const tablesB = tablesOfGuest.get(rule.guestBId) ?? [];
    if (tablesA.length === 0 || tablesB.length === 0) continue;
    const shared = tablesA.filter((t) => tablesB.some((x) => x.id === t.id));
    if (rule.kind === "must_together" && shared.length === 0) {
      warnings.push({
        ruleId: rule.id,
        kind: rule.kind,
        guestAName: rule.guestAName,
        guestBName: rule.guestBName,
        message: `${rule.guestAName} and ${rule.guestBName} must sit together, but are at ${labels(tablesA)} and ${labels(tablesB)}.`,
        severity: "hard",
      });
    }
    if (rule.kind === "must_apart" && shared.length > 0) {
      warnings.push({
        ruleId: rule.id,
        kind: rule.kind,
        guestAName: rule.guestAName,
        guestBName: rule.guestBName,
        message: `${rule.guestAName} and ${rule.guestBName} must not share a table, but both sit at ${labels(shared)}.`,
        severity: "hard",
      });
    }
    if (rule.kind === "prefer_near" && shared.length === 0) {
      const near = tablesA.some((a) => tablesB.some((b) => Math.abs(a.order - b.order) <= 1));
      if (!near) {
        warnings.push({
          ruleId: rule.id,
          kind: rule.kind,
          guestAName: rule.guestAName,
          guestBName: rule.guestBName,
          message: `${rule.guestAName} and ${rule.guestBName} would rather sit near each other, but are at ${labels(tablesA)} and ${labels(tablesB)}.`,
          severity: "soft",
        });
      }
    }
  }
  return warnings;
}

