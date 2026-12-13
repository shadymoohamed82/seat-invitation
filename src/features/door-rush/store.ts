/**
 * Door rush store (Wave 4 Slice 4) — server-only.
 *
 * A walk-in is a real guest row (is_walkin=1, source='walkin') so
 * every count stays one truth: pending (approved=0) counts in
 * neither arrived nor expected; admitted counts in both, exactly
 * like any arrived guest. The offline outbox operation id is the
 * idempotency key (unique index, migration 032) — a queued walk-in
 * replayed after reconnect returns the same guest, never a twin.
 * Admission writes a checkin_events row (method 'walk-in') so the
 * night's record says how they entered and a second scan shows the
 * original entry time. Nothing here sends anything to anyone.
 */
import { getDb, nowIso, row, withTransaction } from "@/lib/db";
import { newEntryCode, newId, newToken } from "@/lib/tokens";
import { recordAudit } from "@/lib/audit";
import {
  decideWalkIn, normalizeWalkinPolicy, type WalkinOutcome,
} from "@/lib/shared/door-rush";

export interface WalkInResult {
  outcome: WalkinOutcome;
  reason?: "capacity";
  guestId: string;
  guestName: string;
  partySize: number;
  enteredAt: string | null;
  replayed: boolean;
}

interface WalkInRow {
  id: string; name: string; party_size: number; status: string;
  approved: number; checked_in_at: string | null; event_id: string;
}

/** Operation-id reuse with different content (notes round 2). */
export class OperationConflictError extends Error {
  readonly code = "CONFLICT";
  constructor() {
    super("This operation id was already used for a different check-in");
    this.name = "OperationConflictError";
  }
}

function outcomeOf(g: WalkInRow): WalkinOutcome {
  if (g.status === "ARRIVED") return "admitted";
  if (g.status === "DECLINED") return "closed";
  return "pending";
}

export async function recordWalkIn(
  eventId: string,
  input: { name: string; partySize: number; operationId: string; scannedAt: string },
): Promise<WalkInResult> {
  const name = input.name.trim().slice(0, 120);
  const partySize = Math.max(1, Math.min(20, Math.floor(input.partySize) || 1));
  return withTransaction(async (tx) => {
    const prior = row<WalkInRow>(await tx.prepare(
      `SELECT id, name, party_size, status, approved, checked_in_at, event_id
       FROM guests WHERE walkin_operation_id = ?`,
    ).get(input.operationId));
    if (prior) {
      // Same id, different walk-in = conflict, never the first
      // party's result (notes round 2, defect 1 sibling copy).
      if (prior.name !== name || prior.party_size !== partySize || prior.event_id !== eventId) {
        throw new OperationConflictError();
      }
      return {
        outcome: outcomeOf(prior), guestId: prior.id, guestName: prior.name,
        partySize: prior.party_size, enteredAt: prior.checked_in_at, replayed: true,
      };
    }
    // One operation-id namespace: an id minted for a scan/manual
    // check-in cannot be replayed as a walk-in.
    const scanPrior = row<{ id: string }>(await tx.prepare(
      `SELECT id FROM checkin_events WHERE operation_id = ?`,
    ).get(input.operationId));
    if (scanPrior) throw new OperationConflictError();
    const event = row<{ name: string; walkin_policy: string | null }>(
      await tx.prepare(`SELECT name, walkin_policy FROM events WHERE id = ?`).get(eventId),
    );
    if (!event) throw new Error("Event not found");
    const tables = row<{ n: number }>(
      await tx.prepare(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`).get(eventId),
    )?.n ?? 0;
    const free = row<{ n: number }>(
      await tx.prepare(
        `SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status = 'FREE'`,
      ).get(eventId),
    )?.n ?? 0;
    const decision = decideWalkIn(normalizeWalkinPolicy(event.walkin_policy), {
      seatless: tables === 0, freeSeats: free, partySize,
    });
    if (decision.outcome === "closed") {
      // Refused plainly, nothing recorded — the door copy says the
      // host closed walk-ins; inventing a guest row would pollute counts.
      return {
        outcome: "closed", guestId: "", guestName: name, partySize,
        enteredAt: null, replayed: false,
      };
    }
    const admitted = decision.outcome === "admitted";
    const id = newId();
    let entryCode = newEntryCode(event.name);
    for (let tries = 0; tries < 5; tries++) {
      const clash = await tx.prepare(`SELECT 1 FROM guests WHERE entry_code = ?`).get(entryCode);
      if (!clash) break;
      entryCode = newEntryCode(event.name);
    }
    await tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code,
         status, mode, source, approved, checked_in_at, is_walkin,
         walkin_operation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'choose', 'walkin', ?, ?, 1, ?, ?)`,
    ).run(
      id, eventId, name, partySize, newToken(), entryCode,
      admitted ? "ARRIVED" : "PENDING_APPROVAL",
      admitted ? 1 : 0,
      admitted ? input.scannedAt : null,
      input.operationId, nowIso(),
    );
    if (admitted) {
      await tx.prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
         VALUES (?, ?, ?, ?, ?, 'door', 'walk-in')`,
      ).run(newId(), id, input.operationId, input.scannedAt, nowIso());
    }
    return {
      outcome: decision.outcome, reason: decision.reason, guestId: id,
      guestName: name, partySize,
      enteredAt: admitted ? input.scannedAt : null, replayed: false,
    };
  });
}

async function loadWalkIn(eventId: string, guestId: string): Promise<WalkInRow> {
  const db = await getDb();
  const g = row<WalkInRow & { is_walkin: number }>(await db.prepare(
    `SELECT id, name, party_size, status, approved, checked_in_at, event_id, is_walkin
     FROM guests WHERE id = ? AND event_id = ?`,
  ).get(guestId, eventId));
  if (!g || g.is_walkin !== 1) throw new Error("Walk-in not found");
  return g;
}

/** Host admits a pending walk-in from the exception inbox. Idempotent. */
export async function admitWalkIn(eventId: string, guestId: string): Promise<WalkInResult> {
  const g = await loadWalkIn(eventId, guestId);
  if (g.status === "ARRIVED") {
    return { outcome: "admitted", guestId: g.id, guestName: g.name, partySize: g.party_size, enteredAt: g.checked_in_at, replayed: true };
  }
  const enteredAt = nowIso();
  await withTransaction(async (tx) => {
    await tx.prepare(
      `UPDATE guests SET status = 'ARRIVED', approved = 1, checked_in_at = ? WHERE id = ?`,
    ).run(enteredAt, guestId);
    await tx.prepare(
      `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
       VALUES (?, ?, ?, ?, ?, 'host', 'walk-in')`,
    ).run(newId(), guestId, `walkin-admit-${guestId}`, enteredAt, enteredAt);
  });
  await recordAudit(eventId, "walkin_admitted", "host", `Walk-in admitted: ${g.name} (${g.party_size})`);
  return { outcome: "admitted", guestId: g.id, guestName: g.name, partySize: g.party_size, enteredAt, replayed: false };
}

/** Host declines a pending walk-in: honest record kept, counted nowhere. */
export async function declineWalkIn(eventId: string, guestId: string): Promise<WalkInResult> {
  const g = await loadWalkIn(eventId, guestId);
  if (g.status !== "ARRIVED") {
    const db = await getDb();
    await db.prepare(`UPDATE guests SET status = 'DECLINED', approved = 0 WHERE id = ?`).run(guestId);
    await recordAudit(eventId, "walkin_declined", "host", `Walk-in declined: ${g.name} (${g.party_size})`);
  }
  return { outcome: "closed", guestId: g.id, guestName: g.name, partySize: g.party_size, enteredAt: null, replayed: false };
}

/**
 * Guest joins the waitlist when the hall is full. Idempotent: the
 * first stamp stands, so the host's inbox order is honest. The host
 * messages the guest themselves when a seat frees — never automatic.
 */
export async function joinWaitlist(guestId: string): Promise<{ waitlistAt: string }> {
  const db = await getDb();
  const g = row<{ waitlist_at: string | null }>(
    await db.prepare(`SELECT waitlist_at FROM guests WHERE id = ?`).get(guestId),
  );
  if (!g) throw new Error("Guest not found");
  if (g.waitlist_at) return { waitlistAt: g.waitlist_at };
  const at = nowIso();
  await db.prepare(`UPDATE guests SET waitlist_at = ? WHERE id = ? AND waitlist_at IS NULL`).run(at, guestId);
  const after = row<{ waitlist_at: string }>(
    await db.prepare(`SELECT waitlist_at FROM guests WHERE id = ?`).get(guestId),
  );
  return { waitlistAt: after?.waitlist_at ?? at };
}
