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
import { getDb, row, rows, withTransaction, nowIso } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { BookingError } from "@/lib/error-codes";
import { getGuestById } from "@/lib/guests";
import { listTablesWithSeats } from "./hall-reads";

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

export async function addKeepApart(eventId: string, guestAId: string, guestBId: string): Promise<KeepApartRule> {
  if (guestAId === guestBId) {
    throw new Error("A guest cannot be kept apart from themselves.");
  }
  const a = await getGuestById(guestAId);
  const b = await getGuestById(guestBId);
  if (!a || a.eventId !== eventId || !b || b.eventId !== eventId) {
    throw new Error("Both guests must belong to this event.");
  }
  const db = await getDb();
  const existing = row<{ id: string }>(
    await db
      .prepare(
        `SELECT id FROM keep_apart WHERE event_id = ?
         AND ((guest_a_id = ? AND guest_b_id = ?) OR (guest_a_id = ? AND guest_b_id = ?))`,
      )
      .get(eventId, guestAId, guestBId, guestBId, guestAId),
  );
  if (existing) {
    throw new Error("Those two guests are already kept apart.");
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
  ).run(id, eventId, guestAId, guestBId);
  return { id, eventId, guestAId, guestAName: a.name, guestBId, guestBName: b.name };
}

export async function removeKeepApart(eventId: string, ruleId: string): Promise<boolean> {
  const db = await getDb();
  return (
    (await db
      .prepare(`DELETE FROM keep_apart WHERE id = ? AND event_id = ?`)
      .run(ruleId, eventId)).changes > 0
  );
}

export async function listKeepApart(eventId: string): Promise<KeepApartRule[]> {
  // Slice H: one JOIN, not 1 + 2N guest lookups fanned out with
  // Promise.all against the pg pool (max 2) on every dashboard load.
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT k.id, k.event_id, k.guest_a_id, k.guest_b_id,
                ga.name AS guest_a_name, gb.name AS guest_b_name
         FROM keep_apart k
         LEFT JOIN guests ga ON ga.id = k.guest_a_id
         LEFT JOIN guests gb ON gb.id = k.guest_b_id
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

export type SeatingRuleKind = "must_together" | "prefer_near" | "must_apart" | "vip_near_stage";

export interface SeatingRule {
  id: string;
  eventId: string;
  kind: SeatingRuleKind;
  guestAId: string;
  guestAName: string;
  guestBId: string | null;
  guestBName: string | null;
  note: string | null;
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
  const a = await getGuestById(guestAId);
  if (!a || a.eventId !== eventId) throw new Error("The first guest must belong to this event.");
  let b = null;
  if (kind === "vip_near_stage") {
    if (guestBId) throw new Error("A VIP-near-stage rule names one guest only.");
  } else {
    if (!guestBId) throw new Error("This rule needs two guests.");
    if (guestBId === guestAId) throw new Error("A guest cannot have a seating rule with themselves.");
    b = await getGuestById(guestBId);
    if (!b || b.eventId !== eventId) throw new Error("Both guests must belong to this event.");
  }
  const db = await getDb();
  // NOTE: `= ?` (not `IS ?`) — a bound parameter after IS is a syntax
  // error on Postgres. guestBId is non-null for every kind checked
  // here; vip_near_stage duplicates are checked by guest alone below.
  const pairWhere = `((guest_a_id = ? AND guest_b_id = ?) OR (guest_a_id = ? AND guest_b_id = ?))`;
  const existing = row<{ id: string }>(
    await db
      .prepare(
        `SELECT id FROM seating_rules WHERE event_id = ? AND kind = ? AND ${pairWhere}`,
      )
      .get(eventId, kind, guestAId, guestBId, guestBId, guestAId),
  );
  if (existing) throw new Error("That seating rule already exists.");
  if (kind === "vip_near_stage") {
    const dup = row<{ id: string }>(
      await db
        .prepare(
          `SELECT id FROM seating_rules WHERE event_id = ? AND kind = 'vip_near_stage' AND guest_a_id = ?`,
        )
        .get(eventId, guestAId),
    );
    if (dup) throw new Error("That guest already has a VIP-near-stage rule.");
  }
  // must_together and must_apart are mutually exclusive for a pair.
  if (kind === "must_together" || kind === "must_apart") {
    const opposite = kind === "must_together" ? "must_apart" : "must_together";
    const clash = row<{ id: string }>(
      await db
        .prepare(
          `SELECT id FROM seating_rules WHERE event_id = ? AND kind = ? AND ${pairWhere}`,
        )
        .get(eventId, opposite, guestAId, guestBId, guestBId, guestAId),
    );
    if (clash) {
      // A typed BookingError, not a plain Error: handleError maps it
      // to the registry's RULE_CONFLICT 409 (a plain Error would land
      // as 400 VALIDATION_FAILED). The reason is preserved in the
      // message, and the UI already handles RULE_CONFLICT.
      throw new BookingError(
        "RULE_CONFLICT",
        `Those two guests already have a ${opposite.replace("_", " ")} rule — remove it first.`,
      );
    }
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, eventId, kind, guestAId, guestBId, note?.trim() ? note.trim() : null, nowIso());
  // must_apart is enforced by keep_apart on every seating path — keep
  // the two tables in sync at write time so they can never drift.
  if (kind === "must_apart" && guestBId) {
    try {
      await addKeepApart(eventId, guestAId, guestBId);
    } catch {
      // A keep-apart row may already exist (added before this rule
      // table existed) — the rule is still valid; enforcement reads
      // keep_apart, so nothing is lost.
    }
  }
  return {
    id,
    eventId,
    kind,
    guestAId,
    guestAName: a.name,
    guestBId,
    guestBName: b?.name ?? null,
    note: note?.trim() ? note.trim() : null,
  };
}

export async function removeSeatingRule(eventId: string, ruleId: string): Promise<boolean> {
  const db = await getDb();
  const found = row<{ kind: string; guest_a_id: string; guest_b_id: string | null }>(
    await db.prepare(`SELECT kind, guest_a_id, guest_b_id FROM seating_rules WHERE id = ? AND event_id = ?`).get(ruleId, eventId),
  );
  if (!found) return false;
  await db.prepare(`DELETE FROM seating_rules WHERE id = ? AND event_id = ?`).run(ruleId, eventId);
  if (found.kind === "must_apart" && found.guest_b_id) {
    // Remove the paired keep-apart row (if one exists for this pair).
    for (const r of await listKeepApart(eventId)) {
      if (
        (r.guestAId === found.guest_a_id && r.guestBId === found.guest_b_id) ||
        (r.guestAId === found.guest_b_id && r.guestBId === found.guest_a_id)
      ) {
        await removeKeepApart(eventId, r.id);
      }
    }
  }
  return true;
}

export async function listSeatingRules(eventId: string): Promise<SeatingRule[]> {
  // Slice H: one JOIN, not 1 + 2N guest lookups (see listKeepApart).
  const found = rows<Record<string, unknown>>(
    await (await getDb())
      .prepare(
        `SELECT sr.*, ga.name AS guest_a_name, gb.name AS guest_b_name
         FROM seating_rules sr
         LEFT JOIN guests ga ON ga.id = sr.guest_a_id
         LEFT JOIN guests gb ON gb.id = sr.guest_b_id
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
    guestBName: (r.guest_b_name as string | null) ?? null,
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

export interface RuleWarning {
  ruleId: string;
  kind: SeatingRuleKind;
  guestAName: string;
  guestBName: string | null;
  /** What is wrong, in plain words the dashboard can show. */
  message: string;
  /** Hard rules block seating; soft rules warn only. */
  severity: "hard" | "soft";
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
  // Where each guest sits (booked seat → table label + row order).
  const tables = await listTablesWithSeats(eventId);
  const tableOfGuest = new Map<string, string>();
  const tableOrder = new Map<string, number>();
  tables.forEach((t, i) => {
    tableOrder.set(t.label, i);
    for (const s of t.seats) {
      if (s.status === "BOOKED" && s.bookedByGuestId) tableOfGuest.set(s.bookedByGuestId, t.label);
    }
  });
  for (const rule of rules) {
    const tableA = tableOfGuest.get(rule.guestAId);
    if (rule.kind === "vip_near_stage") {
      if (!tableA) continue; // unseated yet — nothing to judge
      const order = tableOrder.get(tableA) ?? 0;
      // Front = the first two table rows in reading order.
      if (order >= 2) {
        warnings.push({
          ruleId: rule.id,
          kind: rule.kind,
          guestAName: rule.guestAName,
          guestBName: null,
          message: `${rule.guestAName} is a VIP who should sit near the stage, but is at ${tableA}.`,
          severity: "soft",
        });
      }
      continue;
    }
    if (!rule.guestBId) continue;
    const tableB = tableOfGuest.get(rule.guestBId);
    if (!tableA || !tableB) continue; // one of them unseated — nothing to judge yet
    if (rule.kind === "must_together" && tableA !== tableB) {
      warnings.push({
        ruleId: rule.id,
        kind: rule.kind,
        guestAName: rule.guestAName,
        guestBName: rule.guestBName,
        message: `${rule.guestAName} and ${rule.guestBName} must sit together, but are at ${tableA} and ${tableB}.`,
        severity: "hard",
      });
    }
    if (rule.kind === "must_apart" && tableA === tableB) {
      warnings.push({
        ruleId: rule.id,
        kind: rule.kind,
        guestAName: rule.guestAName,
        guestBName: rule.guestBName,
        message: `${rule.guestAName} and ${rule.guestBName} must not share a table, but both sit at ${tableA}.`,
        severity: "hard",
      });
    }
    if (rule.kind === "prefer_near" && tableA !== tableB) {
      const orderA = tableOrder.get(tableA) ?? 0;
      const orderB = tableOrder.get(tableB) ?? 0;
      if (Math.abs(orderA - orderB) > 1) {
        warnings.push({
          ruleId: rule.id,
          kind: rule.kind,
          guestAName: rule.guestAName,
          guestBName: rule.guestBName,
          message: `${rule.guestAName} and ${rule.guestBName} would rather sit near each other, but are at ${tableA} and ${tableB}.`,
          severity: "soft",
        });
      }
    }
  }
  return warnings;
}

