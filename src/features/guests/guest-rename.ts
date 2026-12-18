/**
 * Name-system guest identity corrections — rename in place and the
 * calm already-replied refusal. Split from guests.ts (file-size
 * cap), re-exported there; server-only.
 */
import { row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { normalizeSearchText } from "@/lib/shared/guest-filter";
import { sanitizeText } from "@/lib/sanitize";
import type { Guest } from "@/lib/types";
import { recordAudit, type AuditEntry } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { mapGuest } from "./guest-map";

/**
 * Name-system: correct a guest's spelling in place. Only the name
 * column moves — token, entry code, RSVP status, seats, phone and
 * history are the same guest, so every link already sent keeps
 * working and now shows the right name. Audited by guest id only
 * (never either spelling — erasure privacy, see audit.ts).
 */
export async function renameGuest(
  guestId: string,
  rawName: string,
  actor: AuditEntry["actor"],
): Promise<Guest> {
  const name = sanitizeText(rawName, 120);
  if (!name) throw new Error("A name is required");
  await withTransaction(async (tx) => {
    const guestRow = row<{ event_id: string }>(
      await tx.prepare(`SELECT event_id FROM guests WHERE id = ?`).get(guestId),
    );
    if (!guestRow) throw new Error("Guest not found");
    await tx.prepare(`UPDATE guests SET name = ? WHERE id = ?`).run(name, guestId);
    await recordAudit(guestRow.event_id, "guest_renamed", actor, `guest:${guestId}`);
  });
  const found = row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM guests WHERE id = ?`).get(guestId),
  );
  if (!found) throw new Error("Guest not found");
  return mapGuest(found);
}

/** Calm refusal: this name already replied on the general link. */
export class AlreadyRepliedError extends Error {
  readonly code = "ALREADY_REPLIED" as const;
  constructor() {
    super("A reply under this name is already recorded for this event.");
    this.name = "AlreadyRepliedError";
  }
}


/**
 * Duplicate guard inside registerGeneralGuest's event-row lock:
 * a second general-link reply under the same folded name
 * (فاطمه after فاطمة) is calmly refused instead of silently
 * doubling the list. Never a block — the caller skips this when
 * the guest confirmed they are a distinct same-name person.
 */
export async function assertGeneralNameNotReplied(
  tx: DbAdapter,
  eventId: string,
  name: string,
): Promise<void> {
  const existing = rows<{ name: string }>(
    await tx.prepare(
      `SELECT name FROM guests WHERE event_id = ? AND source = 'general'`,
    ).all(eventId),
  );
  const key = normalizeSearchText(name);
  if (existing.some((g) => normalizeSearchText(g.name) === key)) {
    throw new AlreadyRepliedError();
  }
}
