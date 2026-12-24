/**
 * Access feature — activation funnel state + operator queue
 * (extracted from activation.ts when the issue-race lock pushed
 * that file past the 600-line ratchet; behaviour unchanged).
 * Read-only views: the host's own funnel state and the
 * operator's confirmation queue. No code material, no guest
 * data selected, by construction.
 */
import { getDb, row, rows } from "@/lib/db";
import { countBillableGuests } from "@/lib/shared/billable-guests";
import { fittingTier } from "@/lib/shared/pricing";
import { eventRow } from "./activation-claims";

export type ActivationStateKind = "draft" | "awaiting" | "code_issued" | "open" | "cancelled";

export interface ActivationState {
  eventId: string;
  state: ActivationStateKind;
  billableGuests: number;
  /** Smallest tier cap covering the list, null when it outgrows
   *  every tier — the price preview's fitting line. */
  fittingCap: number | null;
  channel: string | null;
  requestedAt: string | null;
}

/** Host-only funnel state. Null for a non-owner: the funnel
 *  page renders the register wall / not-yours state from that,
 *  never another host's billing state. */
export async function getActivationState(input: {
  accountId: string;
  eventId: string;
}): Promise<ActivationState | null> {
  const db = await getDb();
  const event = await eventRow(db, input.eventId);
  if (!event || event.owner_account_id !== input.accountId) return null;
  const billable = await countBillableGuests(db, input.eventId);
  const base = {
    eventId: input.eventId,
    billableGuests: billable,
    fittingCap: fittingTier(billable)?.guestCap ?? null,
    channel: null as string | null,
    requestedAt: null as string | null,
  };
  if (event.cancelled_at) return { ...base, state: "cancelled" };
  if (event.published_at) return { ...base, state: "open" };
  const request = row<{ status: string; channel: string; created_at: string }>(
    await db.prepare(
      `SELECT status, channel, created_at FROM activation_requests
       WHERE event_id = ? AND account_id = ? AND status IN ('awaiting', 'code_issued')
       ORDER BY created_at DESC LIMIT 1`,
    ).get(input.eventId, input.accountId),
  );
  if (!request) return { ...base, state: "draft" };
  return {
    ...base,
    state: request.status === "code_issued" ? "code_issued" : "awaiting",
    channel: request.channel,
    requestedAt: request.created_at,
  };
}

export interface OperatorActivationRequest {
  requestId: string;
  accountId: string;
  accountEmail: string | null;
  eventId: string;
  eventName: string | null;
  channel: string;
  note: string | null;
  status: string;
  createdAt: string;
}

/** The operator's confirmation queue: who says they paid, for
 *  which night, by which channel. Counts/identity only — no
 *  guest data is selected, by construction. */
export async function listOperatorActivationRequests(): Promise<OperatorActivationRequest[]> {
  const db = await getDb();
  const found = rows<{
    id: string; account_id: string; account_email: string | null;
    event_id: string; event_name: string | null; channel: string;
    note: string | null; status: string; created_at: string;
  }>(
    await db.prepare(
      `SELECT r.id, r.account_id, a.email AS account_email, r.event_id,
              e.name AS event_name, r.channel, r.note, r.status, r.created_at
       FROM activation_requests r
       LEFT JOIN host_accounts a ON a.id = r.account_id
       LEFT JOIN events e ON e.id = r.event_id
       WHERE r.status IN ('awaiting', 'code_issued')
       ORDER BY r.created_at ASC`,
    ).all(),
  );
  return found.map((r) => ({
    requestId: r.id, accountId: r.account_id, accountEmail: r.account_email,
    eventId: r.event_id, eventName: r.event_name, channel: r.channel,
    note: r.note, status: r.status, createdAt: r.created_at,
  }));
}
