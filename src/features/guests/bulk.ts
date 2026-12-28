/**
 * Bulk guest edit + undo (Screen F; ATLAS W2-06 never-silent delta).
 * Server-only. Extracted from guests.ts so that file stays under the
 * size bar; public surface is the guests feature index.
 *
 * Never silent: every bulk that touches ≥1 guest writes ONE
 * host-visible audit row (guests_bulk_updated) naming the action,
 * value and count, with guest IDS (never name copies — privacy
 * slice A; history joins names from current rows) — and that row
 * is also the undo source, so
 * undo never trusts client-supplied previous values. Undo restores
 * per-guest previous group/meal, or restores removed guests from
 * their tombstones, writes its own audit row, and cannot run twice.
 * Only ids belonging to THIS event are ever touched.
 */
import { getDb, rows } from "@/lib/db";
import { sanitizeText } from "@/lib/sanitize";
import { listAudit, recordAudit, type AuditEntry } from "@/lib/audit";
// Direct sibling import (check6 internal-module concept).
import { removeGuest, restoreGuest } from "./guests";

export type BulkGuestAction =
  | { action: "set-group"; group: string | null }
  | { action: "set-meal"; meal: string | null }
  | { action: "remove" };

export interface BulkAffectedGuest {
  id: string;
  name: string;
  previousGroup: string | null;
  previousMeal: string | null;
}

export interface BulkResult {
  updated: number;
  affected: BulkAffectedGuest[];
  /** Audit row id = the undo handle; null when nothing was touched. */
  auditId: string | null;
}

/** What actually persists in audit detail (privacy slice A): ids +
 * previous group/meal ONLY. Names are joined from current guest
 * rows at read time (history UI, undo response), so a removed or
 * erased guest's name never lives on as a second copy in the
 * never-deleted audit trail. Legacy rows may still carry `name`;
 * it is ignored on read. */
interface BulkAuditGuest {
  id: string;
  previousGroup: string | null;
  previousMeal: string | null;
}

interface BulkAuditDetail {
  action: BulkGuestAction["action"];
  value: string | null;
  count: number;
  guests: BulkAuditGuest[];
  /** Set on guests_bulk_undone rows: the original bulk's audit id. */
  undoes?: string;
}

function detailOf(entry: AuditEntry): BulkAuditDetail | null {
  try {
    const parsed = JSON.parse(entry.detail ?? "") as BulkAuditDetail;
    return Array.isArray(parsed.guests) ? parsed : null;
  } catch {
    return null;
  }
}

export async function bulkUpdateGuests(
  eventId: string,
  guestIds: readonly string[],
  change: BulkGuestAction,
  actor: AuditEntry["actor"] = "host",
): Promise<BulkResult> {
  const ids = [...new Set(guestIds)];
  if (ids.length === 0) return { updated: 0, affected: [], auditId: null };
  const db = await getDb();
  const placeholders = ids.map(() => "?").join(", ");
  const owned = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT id, name, group_name, meal FROM guests WHERE event_id = ? AND id IN (${placeholders})`,
      )
      .all(eventId, ...ids),
  );
  // Keep the host's listed order in the record (who, in preview order).
  const byId = new Map(owned.map((r) => [r.id as string, r]));
  const affected: BulkAffectedGuest[] = ids
    .filter((id) => byId.has(id))
    .map((id) => {
      const r = byId.get(id)!;
      return {
        id,
        name: r.name as string,
        previousGroup: (r.group_name as string | null) ?? null,
        previousMeal: (r.meal as string | null) ?? null,
      };
    });
  if (affected.length === 0) return { updated: 0, affected: [], auditId: null };

  const value =
    change.action === "set-group"
      ? change.group
        ? sanitizeText(change.group, 40)
        : null
      : change.action === "set-meal"
        ? change.meal
          ? sanitizeText(change.meal, 60)
          : null
        : null;

  if (change.action === "remove") {
    // removeGuest releases seats/tombstones per guest — inherently
    // per-row; set-group/set-meal below are single statements.
    for (const g of affected) await removeGuest(g.id);
  } else {
    const column = change.action === "set-group" ? "group_name" : "meal";
    const marks = affected.map(() => "?").join(", ");
    await db
      .prepare(
        `UPDATE guests SET ${column} = ? WHERE event_id = ? AND id IN (${marks})`,
      )
      .run(value, eventId, ...affected.map((g) => g.id));
  }
  const detail: BulkAuditDetail = {
    action: change.action,
    value,
    count: affected.length,
    guests: affected.map((g) => ({
      id: g.id,
      previousGroup: g.previousGroup,
      previousMeal: g.previousMeal,
    })),
  };
  const entry = await recordAudit(
    eventId,
    "guests_bulk_updated",
    actor,
    JSON.stringify(detail),
  );
  return { updated: affected.length, affected, auditId: entry.id };
}

/** Undo one bulk edit from its audit record. Refuses: unknown id,
 * another event's row, a non-bulk row, or an already-undone bulk. */
export async function undoBulkGuests(
  eventId: string,
  auditId: string,
  actor: AuditEntry["actor"] = "host",
): Promise<BulkResult> {
  const audit = await listAudit(eventId, 500);
  const original = audit.find((a) => a.id === auditId);
  if (!original || original.action !== "guests_bulk_updated") {
    throw new Error("That bulk change was not found for this event");
  }
  const detail = detailOf(original);
  if (!detail) throw new Error("That bulk change cannot be undone");
  const already = audit.some(
    (a) => a.action === "guests_bulk_undone" && detailOf(a)?.undoes === auditId,
  );
  if (already) throw new Error("That bulk change was already undone");

  const db = await getDb();
  let updated = 0;
  for (const g of detail.guests) {
    if (detail.action === "remove") {
      if (await restoreGuest(g.id, eventId)) {
        // restoreGuest brings back name/group/token; meal rides here
        // so the guest returns exactly as before the bulk removal.
        await db
          .prepare(`UPDATE guests SET meal = ? WHERE id = ? AND event_id = ?`)
          .run(g.previousMeal, g.id, eventId);
        updated++;
      }
    }
  }
  if (detail.action !== "remove") {
    // Restore grouped by previous value: one statement per distinct
    // previous group/meal instead of one per guest.
    const column = detail.action === "set-group" ? "group_name" : "meal";
    const byPrevious = new Map<string | null, string[]>();
    for (const g of detail.guests) {
      const previous = detail.action === "set-group" ? g.previousGroup : g.previousMeal;
      byPrevious.set(previous, [...(byPrevious.get(previous) ?? []), g.id]);
    }
    for (const [previous, ids] of byPrevious) {
      const marks = ids.map(() => "?").join(", ");
      await db
        .prepare(
          `UPDATE guests SET ${column} = ? WHERE event_id = ? AND id IN (${marks})`,
        )
        .run(previous, eventId, ...ids);
      updated += ids.length; // ids were event-scoped at bulk time
    }
  }
  const entry = await recordAudit(
    eventId,
    "guests_bulk_undone",
    actor,
    JSON.stringify({
      ...detail,
      guests: detail.guests.map((g) => ({
        id: g.id,
        previousGroup: g.previousGroup,
        previousMeal: g.previousMeal,
      })),
      count: updated,
      undoes: auditId,
    }),
  );
  // Names for the response come from CURRENT guest rows (after any
  // restore above), never from the audit record. A guest erased
  // since the bulk resolves to no name — that is the point.
  const nameById = new Map<string, string>();
  if (detail.guests.length > 0) {
    const marks = detail.guests.map(() => "?").join(", ");
    for (const r of rows<Record<string, unknown>>(
      await db
        .prepare(
          `SELECT id, name FROM guests WHERE event_id = ? AND id IN (${marks})`,
        )
        .all(eventId, ...detail.guests.map((g) => g.id)),
    )) {
      nameById.set(r.id as string, r.name as string);
    }
  }
  return {
    updated,
    affected: detail.guests.map((g) => ({
      ...g,
      name: nameById.get(g.id) ?? "",
    })),
    auditId: entry.id,
  };
}
