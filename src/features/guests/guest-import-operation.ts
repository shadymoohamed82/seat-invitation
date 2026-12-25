/**
 * Guest-import idempotency (Design46) — the replay half.
 *
 * The route derives a per-row key from event + account scope +
 * the client's operationId + submitted index (hashes only,
 * migration 053, stored on the guest row it created — the
 * walkin_operation_id precedent, its own column so door lookups
 * never meet an import key). saveGuestsInternal calls
 * findImportReplay INSIDE the import transaction, under the
 * operation's advisory lock (checkin precedent): claim and guest
 * rows commit or roll back together, so no crash window leaves
 * guests saved with no receipt, or a receipt with no guests.
 * Server-only: reads the database through the caller's tx.
 */
import { lockOperationId, rows, type DbAdapter } from "@/lib/db";
import { sanitizeText } from "@/lib/sanitize";
import { storedPhone } from "@/lib/shared/input-normalize";
import type { Guest } from "@/lib/types";
import { mapGuest } from "./guest-map";
import type { GuestRowInput } from "./guests";

/** One import operation; rowKeys aligns 1:1 with the validated rows. */
export interface GuestImportOperation {
  /** Advisory-lock key serialising concurrent submits of one operation. */
  lockKey: string;
  rowKeys: string[];
}

export interface SaveGuestsOutcome {
  guests: Guest[];
  /** True when this operation had already committed: originals returned, nobody created. */
  replayed: boolean;
  /** True when the operation id was already used for different rows (or a row was since removed). */
  conflict: boolean;
}

/**
 * The committed outcome for this operation, or null when it has
 * never landed (the caller proceeds to insert, stamping each new
 * guest with its row key in the same transaction).
 *
 * Replay only when EVERY row of the operation is present and
 * still matches what was submitted — same transforms the insert
 * applies, judged here beside them. Anything else (different
 * rows under one operation id, a guest removed since) is a
 * conflict: never a silent second import, never a resurrection.
 */
export async function findImportReplay(
  tx: DbAdapter,
  eventId: string,
  inputRows: GuestRowInput[],
  operation: GuestImportOperation,
): Promise<SaveGuestsOutcome | null> {
  await lockOperationId(tx, operation.lockKey);
  const placeholders = operation.rowKeys.map(() => "?").join(", ");
  const existing = rows<Record<string, unknown>>(
    await tx.prepare(
      `SELECT * FROM guests WHERE event_id = ? AND import_operation_key IN (${placeholders})`,
    ).all(eventId, ...operation.rowKeys),
  );
  if (existing.length === 0) return null;
  const byKey = new Map(existing.map((r) => [String(r.import_operation_key), r]));
  const matches = (r: GuestRowInput, stored: Record<string, unknown>) =>
    sanitizeText(r.name, 120) !== "" &&
    stored.name === sanitizeText(r.name, 120) &&
    stored.party_size === Math.max(1, Math.min(20, Math.floor(r.partySize) || 1)) &&
    (stored.phone ?? null) === storedPhone(r.phone) &&
    (stored.group_name ?? null) === (r.group ? sanitizeText(r.group, 40) : null) &&
    (stored.meal ?? null) === (r.meal ? sanitizeText(r.meal, 60) : null);
  const replay =
    existing.length === inputRows.length &&
    inputRows.every((r, i) => {
      const stored = byKey.get(operation.rowKeys[i]);
      return stored !== undefined && matches(r, stored);
    });
  return replay
    ? {
        guests: operation.rowKeys.map((k) => mapGuest(byKey.get(k)!)),
        replayed: true,
        conflict: false,
      }
    : { guests: [], replayed: false, conflict: true };
}
