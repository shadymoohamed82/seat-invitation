/**
 * Door check-in count (feature boundaries row 5, slice 5C; plan E2
 * dedupe D7).
 *
 * The one `checkin_events` COUNT behind both the live fingerprint
 * (features/events/live/fingerprints.ts — the count moves the
 * dashboard's 3 s version tick when a guest enters) and the
 * door-mode mid-night lock (features/events/settings.ts —
 * hasDoorCheckins). Those two modules are siblings inside the
 * events feature and R2 forbids a sibling value import, so the
 * shared read lives here, in shared, exactly as the plan's D7
 * named it. SQL verbatim from the two copies it replaces.
 *
 * Server-only: imports the database. Client components must never
 * import this module.
 */
import { getDb, row } from "@/lib/db";

/** How many check-in rows this event's guests have (0 before the
 * first entry; a second scan of the same guest writes another row,
 * so the count is never 0 after the first entry). Read-only. */
export async function countDoorCheckins(eventId: string): Promise<number> {
  const db = await getDb();
  const found = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  return found?.n ?? 0;
}
