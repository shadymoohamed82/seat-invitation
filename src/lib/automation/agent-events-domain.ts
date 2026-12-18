/**
 * Domain emit points — the typed helpers real mutations call.
 * One helper per catalog type (agent-events-catalog); a type not
 * in the catalog (e.g. event renamed) has no helper and emits
 * nothing until a catalog review adds it.
 *
 * Contract, every helper:
 * - Flag explicitly OFF (rollback): returns
 *   `{ emitted: false, reason: "disabled" }` after the flag
 *   check only — no database read, no count query, no write.
 * - Enabled (default) with no enabled rule for the trigger:
 *   `reason: "no_rule"`, nothing recorded (persona-true:
 *   automation is an opt-in capability, never a forced step or
 *   a recording burden in a guest flow).
 * - Enabled with a matching rule: tenant is the event's owner account
 *   (`events.owner_account_id`, the agent-tools tenant precedent).
 *   An unowned event (anonymous/legacy/demo — no account) has no
 *   tenant and emits NOTHING (`reason: "no_tenant"`): automation
 *   rules are authored per account, so inventing a tenant from
 *   the event id would strand rows nobody can own or govern.
 * - Ingest runs through emitDomainEvent on the ambient
 *   transaction (getDb inside withTransaction), so the outbox
 *   row + audit commit or roll back with the business change.
 *   Callers MUST call inside their existing transaction, after
 *   the mutation, and only on the real transition (first
 *   confirm, first decline, first entry): payload counts are
 *   read at that moment, and transition-only emission is what
 *   keeps a deterministic idempotency key from ever meeting a
 *   different payload for the same logical event.
 * - Payloads are ids/counts only (catalog-enforced); audit detail
 *   is type + hash prefix (engine-enforced). Emit never
 *   evaluates rules, executes an action, or sends anything.
 * Server-only: imports the database.
 */
import { getDb, nowIso, row } from "../db";
import { agentAutomationEnabled } from "./agent-events-catalog";
import {
  automationIdempotencyKey, emitDomainEvent, type EmitOptions,
  type EmitResult,
} from "./agent-events-emit";
import type {
  DomainEventPayload, DomainEventType,
} from "./agent-events-types";

export type DomainEmitResult =
  | EmitResult
  | { emitted: false; reason: "no_tenant" };

export type DomainEmitOptions = EmitOptions;

const DISABLED: DomainEmitResult = { emitted: false, reason: "disabled" };
const NO_TENANT: DomainEmitResult = { emitted: false, reason: "no_tenant" };

async function emit(
  tenantId: string, type: DomainEventType, occasionId: string,
  keyParts: readonly (string | number)[], payload: DomainEventPayload,
  opts: DomainEmitOptions,
): Promise<DomainEmitResult> {
  return emitDomainEvent(
    { tenantId, actorId: "domain", actorKind: "system" },
    {
      type, version: 1, tenantId, occasionId,
      idempotencyKey: automationIdempotencyKey(type, ...keyParts),
      occurredAt: opts.now ? opts.now().toISOString() : nowIso(),
      payload,
    },
    opts,
  );
}

interface EventTenant { ownerId: string | null; seatCap: number | null }

/** Owner + seat cap on the ambient transaction; null = no event. */
async function eventTenant(eventId: string): Promise<EventTenant | null> {
  const db = await getDb();
  try {
    const r = row<{ owner_account_id: string | null; seat_cap: number | null }>(
      await db.prepare(
        `SELECT owner_account_id, seat_cap FROM events WHERE id = ?`,
      ).get(eventId),
    );
    return r ? { ownerId: r.owner_account_id, seatCap: r.seat_cap } : null;
  } catch (err) {
    // Pre-migration database (no owner column yet): automation has
    // no tenant to act for — emit nothing, never break the guest
    // flow (S-10 booking-writer tolerance precedent).
    if (/no such column|does not exist/i.test(String(err))) return null;
    throw err;
  }
}

/** Party-size sum for guests in the given statuses, in-transaction. */
async function partySum(
  eventId: string, statuses: readonly string[],
): Promise<number> {
  const db = await getDb();
  const marks = statuses.map(() => "?").join(", ");
  const r = row<{ n: number | null }>(
    await db.prepare(
      `SELECT SUM(party_size) AS n FROM guests
       WHERE event_id = ? AND status IN (${marks})`,
    ).get(eventId, ...statuses),
  );
  return Number(r?.n ?? 0);
}

/**
 * event.created — tenant is the creating account, passed by the
 * caller: the owner claim lands after the creation transaction
 * commits (finalizeEventCreation), so the row does not carry the
 * owner yet inside it. Anonymous creation passes null and emits
 * nothing. If the later claim fails, the row sits under that
 * account referencing an occasion it does not own — inert until
 * a worker exists, and the action port must re-verify ownership
 * before acting (docs/agent-automation-events.md).
 */
export async function emitEventCreated(
  tenantId: string | null, eventId: string, opts: DomainEmitOptions = {},
): Promise<DomainEmitResult> {
  if (!agentAutomationEnabled(opts.env)) return DISABLED;
  if (!tenantId) return NO_TENANT;
  return emit(tenantId, "event.created", eventId, [eventId], {}, opts);
}

/** event.published — caller already proved tenant owns the event. */
export async function emitEventPublished(
  tenantId: string, eventId: string, opts: DomainEmitOptions = {},
): Promise<DomainEmitResult> {
  if (!agentAutomationEnabled(opts.env)) return DISABLED;
  return emit(tenantId, "event.published", eventId, [eventId], {}, opts);
}

/**
 * guest.rsvp_confirmed (+ seating.capacity_reached on the exact
 * crossing). Call only on the transition into CONFIRMED, inside
 * the confirm transaction, after the status write. Capacity is
 * the event's seat_cap (the host-set cap); a seatless/uncapped
 * event has no capacity event — never guessed from seat rows.
 * The capacity key carries the crossing count, so a later
 * re-crossing at a different count is a new fact, not a conflict.
 */
export async function emitGuestRsvpConfirmed(
  eventId: string, guestId: string, partySize: number,
  opts: DomainEmitOptions = {},
): Promise<DomainEmitResult> {
  if (!agentAutomationEnabled(opts.env)) return DISABLED;
  const tenant = await eventTenant(eventId);
  if (!tenant?.ownerId) return NO_TENANT;
  const confirmedCount = await partySum(eventId, ["CONFIRMED", "ARRIVED"]);
  const result = await emit(
    tenant.ownerId, "guest.rsvp_confirmed", eventId, [eventId, guestId],
    { guestId, partySize, confirmedCount }, opts,
  );
  const cap = tenant.seatCap;
  if (cap !== null && cap > 0
    && confirmedCount - partySize < cap && confirmedCount >= cap) {
    await emit(
      tenant.ownerId, "seating.capacity_reached", eventId,
      [eventId, confirmedCount], { confirmedCount, capacity: cap }, opts,
    );
  }
  return result;
}

/** guest.rsvp_declined — transition into DECLINED only. */
export async function emitGuestRsvpDeclined(
  eventId: string, guestId: string, opts: DomainEmitOptions = {},
): Promise<DomainEmitResult> {
  if (!agentAutomationEnabled(opts.env)) return DISABLED;
  const tenant = await eventTenant(eventId);
  if (!tenant?.ownerId) return NO_TENANT;
  const declinedCount = await partySum(eventId, ["DECLINED"]);
  return emit(
    tenant.ownerId, "guest.rsvp_declined", eventId, [eventId, guestId],
    { guestId, declinedCount }, opts,
  );
}

/** guest.checked_in — first entry only, never a duplicate scan. */
export async function emitGuestCheckedIn(
  eventId: string, guestId: string, opts: DomainEmitOptions = {},
): Promise<DomainEmitResult> {
  if (!agentAutomationEnabled(opts.env)) return DISABLED;
  const tenant = await eventTenant(eventId);
  if (!tenant?.ownerId) return NO_TENANT;
  const arrivedCount = await partySum(eventId, ["ARRIVED"]);
  return emit(
    tenant.ownerId, "guest.checked_in", eventId, [eventId, guestId],
    { guestId, arrivedCount }, opts,
  );
}
