/**
 * Scoped event listing core (feature boundaries row 5, slice 5B;
 * D-FB4 / D-5-4; ATLAS W2-04).
 *
 * W2-04 deleted the unscoped listing outright. D-FB4 had kept it
 * shared-internal (omitted from the events public index), but it
 * still existed and still had callers — the public front door
 * loaded EVERY event to render just the demo, and the seed script
 * loaded every event to count them. An unscoped list that exists
 * is an unscoped list a future route can serve (the P0-1 leak).
 * Now there is no function that returns every event:
 *
 *   - the only listing is listVisibleEvents (events feature),
 *     scoped in SQL by account/demo;
 *   - this core refuses an empty or tautology scope, so the
 *     unscoped shape cannot be re-created by passing "" or
 *     "WHERE 1=1" (pinned by tests/event-listing-isolation.test.ts,
 *     which also scans src/ + scripts/ for any unscoped caller).
 *
 * Server-only: imports the database. Client components must never
 * import this module.
 */
import { getDb, rows } from "@/lib/db";
import { mapEvent, publicEvent, type PublicEvent } from "@/lib/shared/event-row";

/**
 * Shared listing query behind listVisibleEvents() (events feature —
 * its only caller). Exported for that one feature caller —
 * shared-internal, not a public API.
 *
 * The scope is mandatory and enforced here, not trusted: whereSql
 * must be a WHERE clause with at least one bound parameter, and a
 * tautology (WHERE 1=1 / WHERE true) is refused. A row outside the
 * caller's scope never leaves the database — including the guest
 * counts, which are counted only for the listed event ids.
 *
 * Two queries, joined in code — NOT a correlated subquery: pg-mem
 * cannot resolve the outer table inside a correlated subquery
 * ("Unknown alias"), the same limitation eventStats' shortfall
 * query already works around, and buildGuestCsv (guests feature)
 * states the same rule ("the join happens in code, the same on
 * both stores"). The shape is identical on SQLite and Postgres:
 * one scoped events scan in created_at order, one grouped guest
 * count over exactly those ids, merged by event id.
 */
/** Hard cap on one listing (SaaS-eng slice): a recurring organizer's
 * list must not grow payload/DB work without bound. Newest first, so
 * the cap drops the OLDEST events from the list only — direct links,
 * dashboard and door are untouched. True pagination (limit/offset
 * through listVisibleEvents + home UI) is the named follow-up in
 * docs/engineering-readiness.md; 1000 is far past any current account
 * and bounds the worst case today. */
export const EVENT_LIST_CAP = 1000;

export async function listEventsWhere(
  whereSql: string,
  params: unknown[],
): Promise<(PublicEvent & { guestCount: number })[]> {
  const scope = whereSql.trim();
  if (
    !/^WHERE\b/i.test(scope) ||
    /^WHERE\s+(1\s*=\s*1|true)\b/i.test(scope) ||
    params.length === 0
  ) {
    throw new Error(
      "listEventsWhere requires an explicit scope (WHERE … with bound parameters); unscoped event listing does not exist",
    );
  }
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM events ${scope} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, EVENT_LIST_CAP),
  );
  if (found.length === 0) return [];
  const ids = found.map((r) => r.id as string);
  const placeholders = ids.map(() => "?").join(", ");
  const counts = rows<{ event_id: string; n: number }>(
    await db
      .prepare(
        `SELECT event_id, COUNT(*) AS n FROM guests WHERE event_id IN (${placeholders}) GROUP BY event_id`,
      )
      .all(...ids),
  );
  const byEvent = new Map(counts.map((c) => [c.event_id, Number(c.n)]));
  return found.map((r) => ({
    ...publicEvent(mapEvent(r)),
    guestCount: byEvent.get(r.id as string) ?? 0,
  }));
}
