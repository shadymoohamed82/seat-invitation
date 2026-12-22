/**
 * Access feature — event lifecycle semantics (slice 3 + atlas
 * W2-03): consumption, re-dating, cancellation, refund/revoke
 * policy. Design: slice-a-lock.md §2.2–§2.4.
 *
 * Consumption is DERIVED, never a door-path write (slice A §6.1):
 * first check-in recorded, OR event date + 48h passed while
 * published. The first time the access module observes it under
 * enforce, it materialises onto the pass row (active → consumed,
 * conditional UPDATE so exactly one observer wins) with one audit
 * row. The door itself never waits on billing bookkeeping.
 *
 * Cancellation is a host act, not a billing state: cancelled_at
 * set once (idempotent), guest link answers the calm
 * EVENT_CANCELLED, door closed, increases/re-date refused. It
 * never auto-refunds a pass — refundPolicy below says what may
 * happen to the money, and slice 4's operator surface executes it.
 *
 * Refund/revoke (terms approved 2026-12-22, executed by slice 4
 * operator actions): full before publish; full within 14 days
 * of paying while unsent; after sending, free postponement on
 * the same link/entitlement or 12-month credit on cancellation;
 * full on material platform failure. Guest protection bounds
 * everything — links and door keep working, host editing
 * freezes. A consumed night is spent. Sent/payment facts are
 * operator-verified (the platform tracks neither); unknown
 * facts never auto-refund. Nothing here sends automatically.
 */
import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { getDb, nowIso, row, withTransaction } from "@/lib/db";
import { ERROR_CODES } from "@/lib/error-codes";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { logWarn } from "@/lib/logger";
import { accessLockMode, publishGateEnforced } from "@/lib/shared/access-mode";
import { isDateConsumed } from "@/lib/shared/guest-cap";

export type ConsumptionReason = "first_checkin" | "date_plus_48h";

export interface ConsumptionState {
  eventId: string;
  consumed: boolean;
  reason: ConsumptionReason | null;
  /** When consumption happened (first check-in time, or date+48h). */
  consumedAt: string | null;
  published: boolean;
  cancelled: boolean;
}

interface LifecycleRow {
  date: string;
  published_at: string | null;
  cancelled_at: string | null;
}

async function lifecycleRow(eventId: string): Promise<LifecycleRow | undefined> {
  const db = await getDb();
  return row<LifecycleRow>(
    await db
      .prepare(`SELECT date, published_at, cancelled_at FROM events WHERE id = ?`)
      .get(eventId),
  );
}

async function firstCheckinAt(eventId: string): Promise<string | null> {
  const db = await getDb();
  const found = row<{ at: string | null }>(
    await db
      .prepare(
        `SELECT MIN(ce.received_at) AS at FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  return found?.at ?? null;
}

/** Materialise consumption onto the attached pass, once. The
 *  conditional UPDATE is the claim: concurrent observers race,
 *  exactly one flips active → consumed and writes the audit row. */
async function materialiseConsumption(
  eventId: string,
  reason: ConsumptionReason,
  consumedAt: string,
): Promise<void> {
  await withTransaction(async (tx) => {
    const pass = row<{ id: string }>(
      await tx
        .prepare(`SELECT id FROM event_passes WHERE attached_event_id = ? AND status = 'active'`)
        .get(eventId),
    );
    if (!pass) return;
    const flipped = await tx
      .prepare(
        `UPDATE event_passes SET status = 'consumed', consumed_at = ?
         WHERE id = ? AND status = 'active'`,
      )
      .run(consumedAt, pass.id);
    if (flipped.changes !== 1) return;
    await tx
      .prepare(
        `INSERT INTO access_audit_log
           (id, actor_account_id, actor_kind, action, pass_id, event_id, after_json, created_at)
         VALUES (?, NULL, 'system', 'pass_consumed', ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(), pass.id, eventId,
        JSON.stringify({ reason, consumedAt }),
        nowIso(),
      );
  });
}

/**
 * Where consumption stands for one event. Derivation is a pure
 * read in off/shadow; under enforce the first observation also
 * materialises the pass row + audit (bookkeeping only — no
 * caller is ever refused by this function).
 */
export async function getConsumptionState(
  eventId: string,
  now = new Date(),
): Promise<ConsumptionState> {
  const base: ConsumptionState = {
    eventId, consumed: false, reason: null, consumedAt: null,
    published: false, cancelled: false,
  };
  if (eventId === DEMO_EVENT_ID) return { ...base, published: true };
  const event = await lifecycleRow(eventId);
  if (!event) return base;
  const published = event.published_at !== null;
  const cancelled = event.cancelled_at !== null;
  if (!published) return { ...base, published, cancelled };
  const checkinAt = await firstCheckinAt(eventId);
  let reason: ConsumptionReason | null = null;
  let consumedAt: string | null = null;
  if (checkinAt) {
    reason = "first_checkin";
    consumedAt = checkinAt;
  } else if (isDateConsumed(event.date, now)) {
    reason = "date_plus_48h";
    consumedAt = new Date(new Date(event.date).getTime() + 48 * 3600 * 1000).toISOString();
  }
  if (reason && consumedAt && publishGateEnforced()) {
    await materialiseConsumption(eventId, reason, consumedAt);
  }
  return {
    eventId, consumed: reason !== null, reason, consumedAt, published, cancelled,
  };
}

export type RedateCode = "EVENT_CANCELLED" | "EVENT_CONSUMED" | "EVENT_SPAN_LIMIT";

/** Pure re-date verdict (slice A §2.3): free before consumption
 *  inside the 12-month publish→event span; never after
 *  consumption (one paid night cannot be re-dated into next
 *  year's); never on a cancelled event. Drafts re-date freely. */
export async function evaluateRedate(
  eventId: string,
  newDate: string,
  now = new Date(),
): Promise<{ allowed: boolean; code: RedateCode | null }> {
  if (eventId === DEMO_EVENT_ID) return { allowed: true, code: null };
  const event = await lifecycleRow(eventId);
  if (!event) return { allowed: true, code: null };
  if (event.cancelled_at) return { allowed: false, code: "EVENT_CANCELLED" };
  if (!event.published_at) return { allowed: true, code: null };
  const consumption = await getConsumptionState(eventId, now);
  if (consumption.consumed) return { allowed: false, code: "EVENT_CONSUMED" };
  const spanEnd = new Date(event.published_at).getTime() + 365 * 24 * 3600 * 1000;
  if (new Date(newDate).getTime() > spanEnd) {
    return { allowed: false, code: "EVENT_SPAN_LIMIT" };
  }
  return { allowed: true, code: null };
}

/** Route gate for a date change. Off = null, no DB read. Shadow =
 *  log would-refuse, allow. Enforcing stages (enforce-publish /
 *  enforce, slice 5) = named 403 or null. */
export async function gateRedate(
  eventId: string,
  newDate: string,
): Promise<NextResponse | null> {
  const mode = accessLockMode();
  if (mode === "off") return null;
  const verdict = await evaluateRedate(eventId, newDate);
  if (verdict.allowed || !verdict.code) return null;
  if (!publishGateEnforced(mode)) {
    logWarn("access.shadow_would_block", {
      meta: { action: "redate_event", reasonCode: verdict.code, eventId },
    });
    return null;
  }
  return errorResponse(ERROR_CODES[verdict.code].message, 403, verdict.code);
}

export type CancelResult =
  | { ok: true; cancelledAt: string; alreadyCancelled: boolean }
  | { ok: false; code: "EVENT_NOT_FOUND" | "EVENT_CANCELLED" };

/**
 * Cancel one event (host act; the route authorises host-only,
 * deputy refused like delete). Idempotent: cancelling twice
 * answers the first cancelled_at and writes one audit row.
 * The pass is deliberately untouched — cancellation never
 * auto-refunds (refundPolicy; operator executes in slice 4).
 * Works in any flag mode like publish (slice 1 precedent); the
 * guest/door calm-closed effect follows the flag, so the screens
 * slice must not surface cancel before enforce.
 */
export async function cancelEvent(input: {
  eventId: string;
  accountId: string | null;
  reason?: string | null;
}): Promise<CancelResult> {
  if (input.eventId === DEMO_EVENT_ID) return { ok: false, code: "EVENT_CANCELLED" };
  return withTransaction(async (tx) => {
    const event = row<{ cancelled_at: string | null }>(
      await tx.prepare(`SELECT cancelled_at FROM events WHERE id = ?`).get(input.eventId),
    );
    if (!event) return { ok: false, code: "EVENT_NOT_FOUND" } as CancelResult;
    if (event.cancelled_at) {
      return { ok: true, cancelledAt: event.cancelled_at, alreadyCancelled: true } as CancelResult;
    }
    const now = nowIso();
    const stamped = await tx
      .prepare(`UPDATE events SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL`)
      .run(now, input.eventId);
    if (stamped.changes !== 1) {
      const again = row<{ cancelled_at: string }>(
        await tx.prepare(`SELECT cancelled_at FROM events WHERE id = ?`).get(input.eventId),
      );
      return {
        ok: true, cancelledAt: again?.cancelled_at ?? now, alreadyCancelled: true,
      } as CancelResult;
    }
    await tx
      .prepare(
        `INSERT INTO access_audit_log
           (id, actor_account_id, actor_kind, action, event_id, reason, created_at)
         VALUES (?, ?, 'owner', 'event_cancelled', ?, ?, ?)`,
      )
      .run(randomUUID(), input.accountId, input.eventId, input.reason ?? null, now);
    return { ok: true, cancelledAt: now, alreadyCancelled: false } as CancelResult;
  });
}

/**
 * Refund/revoke/cancel money policy lives in the shared leaf
 * (src/lib/shared/refund-policy.ts): slice 4's operator module
 * executes it, and a sibling value import would break the
 * feature-boundary rule (the billable-guests precedent).
 * Re-exported here so the access surface is unchanged.
 */
export {
  refundPolicy,
  REFUND_CREDIT_MONTHS,
  REFUND_UNSENT_WINDOW_DAYS,
  type RefundPhase,
  type RefundPolicy,
  type RefundPolicyInput,
} from "@/lib/shared/refund-policy";
