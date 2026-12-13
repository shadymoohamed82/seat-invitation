/**
 * Access feature — guest-cap surface (slice 3 + atlas W2-03).
 *
 * The policy itself lives in src/lib/shared/guest-cap.ts (shared
 * leaf: the guests feature asserts it inside its own transactions
 * without a sibling import). This module is the access feature's
 * public face of it: route gates returning named 403 responses,
 * and the reconcile-debt read the host/operator surfaces render
 * ("your night grew past the pass — here is the difference"),
 * never a guest-facing number.
 */
import type { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { getDb, row } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { countBillableGuests } from "@/lib/shared/billable-guests";
import {
  evaluateGuestCap,
  gateGuestCap as gateGuestCapCore,
  type GuestIncreasePath,
} from "@/lib/shared/guest-cap";

export { evaluateGuestCap };
export type { GuestCapDecision, GuestCapOutcome, GuestIncreasePath } from "@/lib/shared/guest-cap";

/** Route gate for increase paths without their own transaction
 *  (approval, bulk, rejoin, duplicate). Off = null, no DB read;
 *  shadow = log + admit; enforce = named 403 or admit (with
 *  reconcile audit on published overflow). */
export async function gateGuestCap(
  eventId: string,
  deltaSeats: number,
  path: GuestIncreasePath,
): Promise<NextResponse | null> {
  const refusal = await gateGuestCapCore(eventId, deltaSeats, path);
  return refusal ? errorResponse(refusal.message, refusal.status, refusal.code) : null;
}

export interface CapReconcileState {
  eventId: string;
  billableGuests: number;
  /** Attached pass cap; null for demo / no pass attached. */
  guestCap: number | null;
  /** Seats over the cap right now — derived, never stored, so it
   *  can never drift from the guest list. */
  overflowSeats: number;
  /** True when the night outgrew its pass and the difference is
   *  owed a reconcile (operator cap raise / host upgrade). */
  needsReconcile: boolean;
  published: boolean;
  cancelled: boolean;
}

/** Reconcile debt for one event, derived live from billable
 *  seats vs the attached pass cap. Host/operator surface only. */
export async function getCapReconcileState(eventId: string): Promise<CapReconcileState> {
  if (eventId === DEMO_EVENT_ID) {
    return {
      eventId, billableGuests: 0, guestCap: null, overflowSeats: 0,
      needsReconcile: false, published: true, cancelled: false,
    };
  }
  const db = await getDb();
  const event = row<{ published_at: string | null; cancelled_at: string | null }>(
    await db.prepare(`SELECT published_at, cancelled_at FROM events WHERE id = ?`).get(eventId),
  );
  const pass = row<{ guest_cap: number }>(
    await db.prepare(`SELECT guest_cap FROM event_passes WHERE attached_event_id = ?`).get(eventId),
  );
  const billable = await countBillableGuests(db, eventId);
  const cap = pass ? pass.guest_cap : null;
  const overflow = cap === null ? 0 : Math.max(0, billable - cap);
  return {
    eventId,
    billableGuests: billable,
    guestCap: cap,
    overflowSeats: overflow,
    needsReconcile: overflow > 0,
    published: event?.published_at != null,
    cancelled: event?.cancelled_at != null,
  };
}
