/**
 * Grandfathering backfill SHAPE + recorded-cutoff read — shared
 * leaf (slice 0 defined the shape in the access feature; slice 5
 * moved it here because backfill.ts and reconcile.ts both need
 * these values and feature leaves cannot import each other's
 * values — the billable-guests / refund-policy precedent.
 * src/features/access/backfill-plan.ts re-exports this surface
 * unchanged; execution lives in src/features/access/backfill.ts).
 *
 * Nobody is locked out of a live night (slice A §3): every event
 * that exists when the lock lands receives a grandfathered pass,
 * published_at = created_at, guest_cap = max(billable, 1000) so no
 * existing night can hit a cap it never agreed to. The demo gets a
 * source='demo' system pass. Foreign events are grandfathered
 * identically and otherwise left alone — the backfill is never a
 * reason to inspect them.
 *
 * This file is the pure plan: rows in, rows-to-insert out, no DB
 * access. Slice 5 execution (backfill.ts) runs it inside one
 * transaction, idempotent via attached_event_id UNIQUE +
 * source_ref, with reconciliation counts (reconcile.ts) read
 * before the staged flag flip. Defining the shape in slice 0
 * meant its schema was proven against the exact rows slice 5
 * writes.
 */
import { rows, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";

/** Floor for grandfathered caps: no existing night hits a cap. */
export const GRANDFATHER_CAP_FLOOR = 1000;

export interface BackfillEventInput {
  id: string;
  ownerAccountId: string | null;
  createdAt: string;
  /** Event date ISO; decides active vs consumed. */
  date: string;
  /** Billable guests today (seats = sum of party sizes). */
  billableGuests: number;
  /** Already has an attached pass — plan must skip it (idempotent
   *  re-runs, and events published normally after slice 1). */
  hasAttachedPass: boolean;
}

export interface BackfillPassRow {
  accountId: string | null;
  attachedEventId: string;
  kind: "event_pass";
  status: "active" | "consumed";
  guestCap: number;
  source: "grandfathered" | "demo";
  /** Idempotency key with source: one grandfather grant per event,
   *  however many times slice 5 runs. */
  sourceRef: string;
  grantedAt: string;
  activatedAt: string;
  consumedAt: string | null;
  /** events.published_at to set for this event. */
  publishedAt: string;
}

const CONSUMED_AFTER_MS = 48 * 60 * 60 * 1000;

function planOne(event: BackfillEventInput, now: Date): BackfillPassRow {
  const isDemo = event.id === DEMO_EVENT_ID;
  const consumed =
    new Date(event.date).getTime() + CONSUMED_AFTER_MS <= now.getTime();
  return {
    // System pass for the demo and for secret-link-only events
    // (owner null): entitlement lives on the event, not the person.
    accountId: isDemo ? null : event.ownerAccountId,
    attachedEventId: event.id,
    kind: "event_pass",
    status: consumed ? "consumed" : "active",
    guestCap: Math.max(event.billableGuests, GRANDFATHER_CAP_FLOOR),
    source: isDemo ? "demo" : "grandfathered",
    sourceRef: `grandfather:${event.id}`,
    grantedAt: now.toISOString(),
    activatedAt: event.createdAt,
    consumedAt: consumed ? now.toISOString() : null,
    publishedAt: event.createdAt,
  };
}

/** The full backfill plan for a set of existing events. Pure and
 *  deterministic given `now`, so slice 5 can dry-run it on a copy
 *  and reconcile counts (events in, passes out, skips named)
 *  before writing anything. */
export function planGrandfatherBackfill(
  events: BackfillEventInput[],
  now: Date = new Date(),
): { passes: BackfillPassRow[]; skippedEventIds: string[] } {
  const passes: BackfillPassRow[] = [];
  const skippedEventIds: string[] = [];
  for (const event of events) {
    if (event.hasAttachedPass) skippedEventIds.push(event.id);
    else passes.push(planOne(event, now));
  }
  return { passes, skippedEventIds };
}

/** The earliest cutoff a previous backfill execution recorded in
 *  its summary audit row, or null. A malformed row is ignored
 *  rather than trusted. Shared leaf: backfill execution refuses
 *  a later cutoff against it, reconciliation defaults to it. */
export async function recordedBackfillCutoff(
  db: DbAdapter,
): Promise<string | null> {
  const found = rows<{ after_json: string | null }>(
    await db
      .prepare(
        `SELECT after_json FROM access_audit_log
         WHERE action = 'grandfather_backfill' ORDER BY created_at ASC`,
      )
      .all(),
  );
  for (const entry of found) {
    try {
      const parsed = JSON.parse(entry.after_json ?? "{}") as { cutoff?: unknown };
      if (typeof parsed.cutoff === "string" && Number.isFinite(Date.parse(parsed.cutoff))) {
        return parsed.cutoff;
      }
    } catch {
      // Not a cutoff record we can trust; keep looking.
    }
  }
  return null;
}
