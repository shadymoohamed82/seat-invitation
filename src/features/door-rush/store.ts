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
import { getDb, lockOperationId, nowIso, row, withTransaction, type DbAdapter } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { allocateGuestCredentials, applyGuestCredentials } from "@/lib/guest-credentials";
import { recordAudit } from "@/lib/audit";
import {
  decideWalkIn, normalizeWalkinPolicy, type WalkinOutcome,
} from "@/lib/shared/door-rush";
import { isHallSectionId, parseHallSections, type HallSectionId } from "@/lib/shared/hall-sections";
import {
  emitGuestCheckedIn, emitGuestRsvpDeclined,
} from "@/lib/automation/agent-events-domain";

export interface WalkInResult {
  outcome: WalkinOutcome;
  reason?: "capacity";
  guestId: string;
  guestName: string;
  partySize: number;
  enteredAt: string | null;
  replayed: boolean;
  /** E11: the hall this walk-in belongs to (null = one-hall event). */
  sectionId?: HallSectionId | null;
}

interface WalkInRow {
  id: string; name: string; party_size: number; status: string;
  approved: number; checked_in_at: string | null; event_id: string;
  section_id?: string | null;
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
  input: { name: string; partySize: number; operationId: string; scannedAt: string; sectionId?: HallSectionId | null },
): Promise<WalkInResult> {
  const name = input.name.trim().slice(0, 120);
  const partySize = Math.max(1, Math.min(20, Math.floor(input.partySize) || 1));
  return withTransaction(async (tx) => {
    // Operation-id lock FIRST (hardening slice B, see
    // lockOperationId): the event-row lock serialises same-event
    // walk-ins, but one operation id raced across two events (or
    // against a scan) took different locks and the loser died on
    // the walkin_operation_id UNIQUE index as a 500 instead of
    // CONFLICT. One global lock order: operation id, then rows.
    await lockOperationId(tx, input.operationId);
    // Lock the event row first (market-ops slice C): walk-ins for
    // one event serialise on Postgres, so the operation-id replay
    // check and the capacity count below cannot both pass twice
    // in parallel (unique-violation 500 / over-admitted hall).
    // SQLite already serialises writers via BEGIN IMMEDIATE.
    if (tx.kind === "pg") {
      await tx.prepare(`SELECT id FROM events WHERE id = ? FOR UPDATE`).get(eventId);
    }
    const prior = row<WalkInRow>(await tx.prepare(
      `SELECT id, name, party_size, status, approved, checked_in_at, event_id, section_id
       FROM guests WHERE walkin_operation_id = ?`,
    ).get(input.operationId));
    if (prior) {
      // Same id, different walk-in = conflict, never the first
      // party's result (notes round 2, defect 1 sibling copy).
      if (prior.name !== name || prior.party_size !== partySize || prior.event_id !== eventId
        || (input.sectionId !== undefined && (prior.section_id ?? null) !== input.sectionId)) {
        throw new OperationConflictError();
      }
      return {
        outcome: outcomeOf(prior), guestId: prior.id, guestName: prior.name,
        partySize: prior.party_size, enteredAt: prior.checked_in_at, replayed: true,
        sectionId: isHallSectionId(prior.section_id) ? prior.section_id : null,
      };
    }
    // One operation-id namespace: an id minted for a scan/manual
    // check-in cannot be replayed as a walk-in.
    const scanPrior = row<{ id: string }>(await tx.prepare(
      `SELECT id FROM checkin_events WHERE operation_id = ?`,
    ).get(input.operationId));
    if (scanPrior) throw new OperationConflictError();
    const event = row<{ name: string; walkin_policy: string | null; hall_sections: string | null }>(
      await tx.prepare(`SELECT name, walkin_policy, hall_sections FROM events WHERE id = ?`).get(eventId),
    );
    if (!event) throw new Error("Event not found");
    // E11: a walk-in at a separated event belongs to exactly one
    // hall — the door chooses it (defaulting to its gate's lane in
    // the UI); no choice is refused, never guessed, so they never
    // count against (or enter) the other hall. One-hall events
    // ignore any stray value, exactly today.
    const sections = parseHallSections(event.hall_sections);
    const sectionId: HallSectionId | null = sections
      ? (isHallSectionId(input.sectionId) ? input.sectionId : null)
      : null;
    if (sections && !sectionId) {
      throw new Error("Choose which hall this walk-in belongs to.");
    }
    const tables = row<{ n: number }>(
      await tx.prepare(sectionId
        ? `SELECT COUNT(*) AS n FROM tables WHERE event_id = ? AND section_id = ?`
        : `SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`,
      ).get(...(sectionId ? [eventId, sectionId] : [eventId])),
    )?.n ?? 0;
    // Tenant scope: the table join binds both sides, so a corrupt
    // seat in this event pointing at another event's table never
    // counts as free capacity in that table's hall — door-admits
    // must not admit past a full hall on a foreign section label.
    const free = row<{ n: number }>(
      await tx.prepare(sectionId
        ? `SELECT COUNT(*) AS n FROM seats s JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
           WHERE s.event_id = ? AND s.status = 'FREE' AND t.section_id = ?`
        : `SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status = 'FREE'`,
      ).get(...(sectionId ? [eventId, sectionId] : [eventId])),
    )?.n ?? 0;
    // Admitted walk-ins hold no seat row, so FREE alone never
    // shrinks as they enter — door-admits would admit past a full
    // hall forever (market-ops slice C, reproduced sequentially).
    // Effective free subtracts admitted walk-in party seats. If
    // the host later seats a walk-in, that seat also leaves FREE
    // and the party is counted twice — conservative (pending for
    // the host, never an overfill), which is the safe direction.
    const walkinSeats = row<{ n: number | null }>(
      await tx.prepare(sectionId
        ? `SELECT SUM(party_size) AS n FROM guests
           WHERE event_id = ? AND is_walkin = 1 AND status = 'ARRIVED' AND section_id = ?`
        : `SELECT SUM(party_size) AS n FROM guests
           WHERE event_id = ? AND is_walkin = 1 AND status = 'ARRIVED'`,
      ).get(...(sectionId ? [eventId, sectionId] : [eventId])),
    )?.n ?? 0;
    const decision = decideWalkIn(normalizeWalkinPolicy(event.walkin_policy), {
      seatless: tables === 0,
      freeSeats: Math.max(0, free - Number(walkinSeats)),
      partySize,
    });
    if (decision.outcome === "closed") {
      // Refused plainly, nothing recorded — the door copy says the
      // host closed walk-ins; inventing a guest row would pollute counts.
      return {
        outcome: "closed", guestId: "", guestName: name, partySize,
        enteredAt: null, replayed: false, sectionId,
      };
    }
    const admitted = decision.outcome === "admitted";
    const id = newId();
    const cred = await allocateGuestCredentials(tx, {
      guestId: id, eventName: event.name,
    });
    await tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size,
         status, mode, source, approved, checked_in_at, is_walkin,
         walkin_operation_id, created_at, section_id)
       VALUES (?, ?, ?, ?, ?, 'choose', 'walkin', ?, ?, 1, ?, ?, ?)`,
    ).run(
      id, eventId, name, partySize,
      admitted ? "ARRIVED" : "PENDING_APPROVAL",
      admitted ? 1 : 0,
      admitted ? input.scannedAt : null,
      input.operationId, nowIso(), sectionId,
    );
    await applyGuestCredentials(tx, id, cred);
    if (admitted) {
      await tx.prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
         VALUES (?, ?, ?, ?, ?, 'door', 'walk-in')`,
      ).run(newId(), id, input.operationId, input.scannedAt, nowIso());
      // Automation emit (off by default): auto-admitted = arrived.
      await emitGuestCheckedIn(eventId, id);
    }
    return {
      outcome: decision.outcome, reason: decision.reason, guestId: id,
      guestName: name, partySize,
      enteredAt: admitted ? input.scannedAt : null, replayed: false, sectionId,
    };
  });
}

/**
 * Load + lock the walk-in row inside the caller's transaction
 * (market-ops slice C): admit vs decline used to read status
 * outside any lock, so a decline landing after an admit overwrote
 * ARRIVED with DECLINED (checked_in_at still set — counts and the
 * night record disagreed), and an admit after a decline silently
 * resurrected them. Now the first decision to lock wins; the
 * second re-reads the settled state and cannot flip it.
 */
async function loadWalkInLocked(
  tx: DbAdapter,
  eventId: string, guestId: string,
): Promise<WalkInRow> {
  const sql = tx.kind === "pg"
    ? `SELECT id, name, party_size, status, approved, checked_in_at, event_id, is_walkin
       FROM guests WHERE id = ? FOR UPDATE`
    : `SELECT id, name, party_size, status, approved, checked_in_at, event_id, is_walkin
       FROM guests WHERE id = ?`;
  const g = row<WalkInRow & { is_walkin: number }>(
    await tx.prepare(sql).get(guestId),
  );
  if (!g || g.is_walkin !== 1 || g.event_id !== eventId) {
    throw new Error("Walk-in not found");
  }
  return g;
}

/** Host admits a pending walk-in from the exception inbox. Idempotent. */
export async function admitWalkIn(eventId: string, guestId: string): Promise<WalkInResult> {
  const enteredAt = nowIso();
  const result = await withTransaction(async (tx) => {
    // Same operation-id lock + namespace as recordWalkIn/checkIn:
    // the deterministic admit id below must not collide with a
    // scan/walk-in that claimed it first (that insert used to die
    // on the UNIQUE constraint and every admit retry with it).
    await lockOperationId(tx, `walkin-admit-${guestId}`);
    const g = await loadWalkInLocked(tx, eventId, guestId);
    if (g.status === "ARRIVED") {
      return { g, outcome: "admitted" as const, enteredAt: g.checked_in_at, replayed: true, changed: false };
    }
    if (g.status === "DECLINED") {
      // A settled decline stands — admit cannot resurrect.
      return { g, outcome: "closed" as const, enteredAt: null, replayed: true, changed: false };
    }
    const upd = await tx.prepare(
      `UPDATE guests SET status = 'ARRIVED', approved = 1, checked_in_at = ?
       WHERE id = ? AND status != 'ARRIVED' AND status != 'DECLINED'`,
    ).run(enteredAt, guestId);
    if (upd.changes === 1) {
      const claimed = row<{ guest_id: string }>(await tx.prepare(
        `SELECT guest_id FROM checkin_events WHERE operation_id = ?`,
      ).get(`walkin-admit-${guestId}`));
      if (claimed && claimed.guest_id !== guestId) {
        throw new OperationConflictError();
      }
      if (!claimed) {
        await tx.prepare(
          `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
           VALUES (?, ?, ?, ?, ?, 'host', 'walk-in')`,
        ).run(newId(), guestId, `walkin-admit-${guestId}`, enteredAt, enteredAt);
      }
    }
    // Automation emit (off by default): the admit transition only.
    if (upd.changes === 1) await emitGuestCheckedIn(eventId, guestId);
    return { g, outcome: "admitted" as const, enteredAt, replayed: upd.changes !== 1, changed: upd.changes === 1 };
  });
  if (result.changed) {
    // Audit detail carries ids/counts only (audit.ts privacy
    // contract) — never the guest name, which would outlive erasure.
    await recordAudit(eventId, "walkin_admitted", "host", `Walk-in admitted: guest:${result.g.id} (${result.g.party_size})`);
  }
  return {
    outcome: result.outcome, guestId: result.g.id, guestName: result.g.name,
    partySize: result.g.party_size, enteredAt: result.enteredAt, replayed: result.replayed,
  };
}

/** Host declines a pending walk-in: honest record kept, counted nowhere. */
export async function declineWalkIn(eventId: string, guestId: string): Promise<WalkInResult> {
  const result = await withTransaction(async (tx) => {
    const g = await loadWalkInLocked(tx, eventId, guestId);
    if (g.status === "ARRIVED" || g.status === "DECLINED") {
      return { g, changed: false };
    }
    const upd = await tx.prepare(
      `UPDATE guests SET status = 'DECLINED', approved = 0
       WHERE id = ? AND status != 'ARRIVED' AND status != 'DECLINED'`,
    ).run(guestId);
    // Automation emit (off by default): the decline transition only.
    if (upd.changes === 1) await emitGuestRsvpDeclined(eventId, guestId);
    return { g, changed: upd.changes === 1 };
  });
  if (result.changed) {
    await recordAudit(eventId, "walkin_declined", "host", `Walk-in declined: guest:${result.g.id} (${result.g.party_size})`);
  }
  return { outcome: "closed", guestId: result.g.id, guestName: result.g.name, partySize: result.g.party_size, enteredAt: null, replayed: !result.changed };
}

/**
 * Guest joins the waitlist when the hall is full. Idempotent: the
 * first stamp stands, so the host's inbox order is honest. The host
 * messages the guest themselves when a seat frees — never automatic.
 */
/** Joining the waitlist from a state that cannot wait (Recovery4-B3). */
export class WaitlistNotEligibleError extends Error {
  readonly code = "CONFLICT";
  constructor() {
    super("This guest cannot join the waitlist");
    this.name = "WaitlistNotEligibleError";
  }
}

export async function joinWaitlist(guestId: string): Promise<{ waitlistAt: string }> {
  const db = await getDb();
  const g = row<{ waitlist_at: string | null }>(
    await db.prepare(`SELECT waitlist_at FROM guests WHERE id = ?`).get(guestId),
  );
  if (!g) throw new Error("Guest not found");
  if (g.waitlist_at) return { waitlistAt: g.waitlist_at };
  const at = nowIso();
  // Recovery4-B3: only a guest who can actually wait gets stamped.
  // A DECLINED or ARRIVED guest, or one who already holds a seat
  // (tenant-bound booking), joining polluted the host inbox and
  // the waitlist-names answer. The eligibility lives in the UPDATE
  // itself, so a decline/arrival/booking landing concurrently
  // cannot slip a stamp in between the read above and this write.
  await db.prepare(
    `UPDATE guests SET waitlist_at = ?
     WHERE id = ? AND waitlist_at IS NULL
       AND status NOT IN ('DECLINED', 'ARRIVED')
       AND NOT EXISTS (
         SELECT 1 FROM bookings b
         JOIN seats s ON s.id = b.seat_id AND s.event_id = guests.event_id
         WHERE b.guest_id = guests.id
       )`,
  ).run(at, guestId);
  const after = row<{ waitlist_at: string | null }>(
    await db.prepare(`SELECT waitlist_at FROM guests WHERE id = ?`).get(guestId),
  );
  if (!after?.waitlist_at) throw new WaitlistNotEligibleError();
  return { waitlistAt: after.waitlist_at };
}
