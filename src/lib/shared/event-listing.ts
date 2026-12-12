/**
 * Unscoped event listing core (feature boundaries row 5, slice 5B;
 * D-FB4 / D-5-4): listEvents + listEventsWhere moved verbatim from
 * src/lib/events.ts into shared-internal.
 *
 * D-FB4 (binding): listEvents is OMITTED from the events feature's
 * public index — it returns EVERY event (the P0-1 leak
 * listVisibleEvents was created to close), so it must never sit on
 * a public API surface a future route or OpenAPI generator could
 * serve. Its only callers are trusted server-side code importing
 * this leaf directly: the public front door (src/app/page.tsx,
 * which renders just the demo out of it), scripts/seed.ts, and
 * three pin tests. The scoped listVisibleEvents stays in the
 * events feature and calls listEventsWhere from here.
 *
 * Server-only: imports the database. Client components must never
 * import this module.
 */
import { getDb, rows } from "@/lib/db";
import { mapEvent, publicEvent, type PublicEvent } from "@/lib/shared/event-row";

export async function listEvents(): Promise<(PublicEvent & { guestCount: number })[]> {
  return listEventsWhere("", []);
}

/**
 * Shared listing query behind listEvents() (here) and
 * listVisibleEvents() (events feature). Exported for that one
 * feature caller — shared-internal, not a public API.
 *
 * Two queries, joined in code — NOT a correlated subquery: pg-mem
 * cannot resolve the outer table inside a correlated subquery
 * ("Unknown alias"), the same limitation eventStats' shortfall
 * query already works around, and buildGuestCsv (guests feature) states the same
 * rule ("the join happens in code, the same on both stores"). The
 * shape is identical on SQLite and Postgres: one events scan in
 * created_at order, one grouped guest count, merged by event id.
 */
export async function listEventsWhere(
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

