/**
 * Operator flag — shared leaf (slice 4). is_operator is set by
 * direct DB action only, once, for Shady's account — never from
 * any UI (slice A §4). Both operator modules read it through
 * here so neither needs a sibling value import (feature
 * boundaries; the billable-guests precedent).
 */
import { getDb, row } from "@/lib/db";

export async function isOperatorAccount(accountId: string | null): Promise<boolean> {
  if (!accountId) return false;
  const db = await getDb();
  const found = row<{ is_operator: number }>(
    await db.prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`).get(accountId),
  );
  return found?.is_operator === 1;
}
