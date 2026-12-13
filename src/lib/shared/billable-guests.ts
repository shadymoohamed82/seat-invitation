/**
 * Billable guests — the ONE definition (access slice 2; defined
 * in publish.ts in slice 1, moved to a shared leaf so publish,
 * draft hooks and slice 3's cap assertion all count identically
 * without sibling imports).
 *
 * Billable = seats (sum of party sizes), declined guests
 * excluded. Unapproved general-link guests count — their seats
 * are promised if the host approves them. A party of 4 is 4
 * billable guests; slice C copy says so before payment.
 */
import { row, type DbAdapter } from "@/lib/db";

export async function countBillableGuests(
  db: DbAdapter,
  eventId: string,
): Promise<number> {
  const found = row<{ n: number | null }>(
    await db
      .prepare(
        `SELECT SUM(party_size) AS n FROM guests
         WHERE event_id = ? AND status != 'DECLINED'`,
      )
      .get(eventId),
  );
  return Number(found?.n ?? 0);
}
