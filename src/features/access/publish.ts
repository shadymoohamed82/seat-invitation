/**
 * Access feature — publish: the boundary where a draft becomes a
 * live night (slice 1, slice A §5.2/§5.3).
 *
 * Publishing attaches ONE available pass of the OWNER account to
 * the event and stamps events.published_at, in a single
 * transaction, with an audit row. Attachment is immutable: a pass
 * can never move to another event, and re-publishing a published
 * event is an idempotent no-op success that spends nothing.
 *
 * Concurrency (the booking engine's lesson, db.ts): a transaction
 * alone does not prevent the race, so both writes are CONDITIONAL
 * updates — the check and the write are one statement:
 *   pass:  ... WHERE id = ? AND status = 'available'
 *          AND attached_event_id IS NULL AND account_id = ?
 *          AND guest_cap >= ? AND not expired
 *   event: ... WHERE id = ? AND published_at IS NULL
 *          AND owner_account_id = ? AND cancelled_at IS NULL
 * The predicates carry the full binding (S2): on Postgres a
 * move/cap-change/transfer/cancel can commit between the SELECT
 * and the UPDATE, so a predicate that only re-checks status
 * would attach another account's pass, publish past a lowered
 * cap or an expiry, or stamp a transferred/cancelled event.
 * Exactly one concurrent publisher wins each; a loser rolls back
 * (releasing any claim it made) and either retries with another
 * pass or answers the idempotent already-published success.
 * UNIQUE(attached_event_id) is the backstop, never the mechanism.
 *
 * Who may publish: the owner ACCOUNT only. A secret link or a
 * deputy secret is authentication, never entitlement (slice A
 * §5.3) — this function takes an accountId the route resolved
 * from a session, and refuses anyone who is not the event owner.
 * Entitlement keys off account_id only, never a credential, so a
 * future OAuth/passkey identity publishes with zero rework.
 */
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, withTransaction, type DbAdapter } from "@/lib/db";
import { countBillableGuests } from "@/lib/shared/billable-guests";
import { emitEventPublished } from "@/lib/automation/agent-events-domain";

export type PublishResult =
  | {
      ok: true;
      alreadyPublished: boolean;
      publishedAt: string;
      passId: string | null;
      guestCap: number | null;
    }
  | {
      ok: false;
      code:
        | "EVENT_NOT_FOUND"
        | "OWNER_ACCOUNT_REQUIRED"
        | "ENTITLEMENT_REQUIRED"
        | "EVENT_CANCELLED"
        | "GUEST_CAP_EXCEEDED";
    };

interface EventRow {
  owner_account_id: string | null;
  published_at: string | null;
  cancelled_at: string | null;
}

interface PassRow {
  id: string;
  guest_cap: number;
}

/** Internal control flow: roll the transaction back and let the
 *  caller re-read state (a concurrent publisher won). */
class PublishRace extends Error {}

async function attachedPass(
  db: DbAdapter,
  eventId: string,
): Promise<PassRow | undefined> {
  return row<PassRow>(
    await db
      .prepare(
        `SELECT id, guest_cap FROM event_passes WHERE attached_event_id = ?`,
      )
      .get(eventId),
  );
}

function alreadyPublished(
  event: EventRow,
  pass: PassRow | undefined,
): PublishResult {
  return {
    ok: true,
    alreadyPublished: true,
    publishedAt: event.published_at as string,
    passId: pass?.id ?? null,
    guestCap: pass?.guest_cap ?? null,
  };
}

/** Claim the smallest covering available pass of this account.
 *  Returns the claimed pass, or the refusal reason. A lost claim
 *  race retries with the next pass (bounded); exhausting the
 *  retries reads as ENTITLEMENT_REQUIRED — the concurrent winner
 *  spent the pass, which is the truth. */
async function claimPass(
  db: DbAdapter,
  accountId: string,
  eventId: string,
  billable: number,
  now: string,
): Promise<PassRow | { code: "ENTITLEMENT_REQUIRED" | "GUEST_CAP_EXCEEDED" }> {
  const tried: string[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    const exclude = tried.length
      ? `AND id NOT IN (${tried.map(() => "?").join(", ")})`
      : "";
    const candidate = row<PassRow>(
      await db
        .prepare(
          `SELECT id, guest_cap FROM event_passes
           WHERE account_id = ? AND status = 'available'
             AND attached_event_id IS NULL
             AND (expires_at IS NULL OR expires_at > ?)
             AND guest_cap >= ? ${exclude}
           ORDER BY guest_cap ASC LIMIT 1`,
        )
        .get(accountId, now, billable, ...tried),
    );
    if (!candidate) break;
    tried.push(candidate.id);
    const claimed = await db
      .prepare(
        `UPDATE event_passes
         SET status = 'active', attached_event_id = ?, activated_at = ?
         WHERE id = ? AND status = 'available' AND attached_event_id IS NULL
           AND account_id = ? AND guest_cap >= ?
           AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .run(eventId, now, candidate.id, accountId, billable, now);
    if (claimed.changes === 1) return candidate;
  }
  const any = row<{ id: string }>(
    await db
      .prepare(
        `SELECT id FROM event_passes
         WHERE account_id = ? AND status = 'available'
           AND attached_event_id IS NULL
           AND (expires_at IS NULL OR expires_at > ?) LIMIT 1`,
      )
      .get(accountId, now),
  );
  return { code: any ? "GUEST_CAP_EXCEEDED" : "ENTITLEMENT_REQUIRED" };
}

async function publishInTransaction(
  db: DbAdapter,
  eventId: string,
  accountId: string,
): Promise<PublishResult> {
  const event = row<EventRow>(
    await db
      .prepare(`SELECT owner_account_id, published_at, cancelled_at FROM events WHERE id = ?`)
      .get(eventId),
  );
  if (!event) return { ok: false, code: "EVENT_NOT_FOUND" };
  // Slice 3: a cancelled event cannot publish (duplicate it for
  // the next night — a new draft with its own pass).
  if (event.cancelled_at) return { ok: false, code: "EVENT_CANCELLED" };
  if (event.owner_account_id !== accountId) {
    return { ok: false, code: "OWNER_ACCOUNT_REQUIRED" };
  }
  if (event.published_at) {
    return alreadyPublished(event, await attachedPass(db, eventId));
  }
  const now = nowIso();
  const billable = await countBillableGuests(db, eventId);
  const pass = await claimPass(db, accountId, eventId, billable, now);
  if ("code" in pass) return { ok: false, code: pass.code };
  const stamped = await db
    .prepare(
      `UPDATE events SET published_at = ?
       WHERE id = ? AND published_at IS NULL
         AND owner_account_id = ? AND cancelled_at IS NULL`,
    )
    .run(now, eventId, accountId);
  if (stamped.changes !== 1) throw new PublishRace();
  await db
    .prepare(
      `INSERT INTO access_audit_log
         (id, actor_account_id, actor_kind, action, pass_id, event_id,
          target_account_id, after_json, created_at)
       VALUES (?, ?, 'owner', 'publish_event', ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(), accountId, pass.id, eventId, accountId,
      JSON.stringify({ publishedAt: now, guestCap: pass.guest_cap, billableGuests: billable }),
      now,
    );
  // Automation emit (off by default): same transaction as the
  // stamp; the already-published path above never reaches here.
  await emitEventPublished(accountId, eventId);
  return {
    ok: true, alreadyPublished: false, publishedAt: now,
    passId: pass.id, guestCap: pass.guest_cap,
  };
}

/**
 * Publish one event for its owner account. Safe to call twice,
 * safe to race: exactly one pass is ever spent per event.
 */
export async function publishEvent(input: {
  eventId: string;
  accountId: string;
}): Promise<PublishResult> {
  try {
    return await withTransaction((db) =>
      publishInTransaction(db, input.eventId, input.accountId),
    );
  } catch (err) {
    if (!(err instanceof PublishRace)) throw err;
    // A concurrent publisher stamped the event first; our claim
    // rolled back. Answer the idempotent success from fresh state.
    const db = await getDb();
    const event = row<EventRow>(
      await db
        .prepare(`SELECT owner_account_id, published_at, cancelled_at FROM events WHERE id = ?`)
        .get(input.eventId),
    );
    if (event?.published_at && event.owner_account_id === input.accountId) {
      return alreadyPublished(event, await attachedPass(db, input.eventId));
    }
    if (event?.cancelled_at) return { ok: false, code: "EVENT_CANCELLED" };
    if (event && event.owner_account_id !== input.accountId) {
      return { ok: false, code: "OWNER_ACCOUNT_REQUIRED" };
    }
    return { ok: false, code: "ENTITLEMENT_REQUIRED" };
  }
}
