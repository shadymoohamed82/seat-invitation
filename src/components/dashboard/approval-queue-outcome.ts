/**
 * Outcome of "approve selected" in the approval queue.
 *
 * A request the server refused, or that never reached the server,
 * is a FAILURE the organizer must see and can retry — it is never
 * a decline. Only a confirmed ok counts as approved; every other
 * id comes back in failedIds so the queue keeps it selected.
 * One row throwing (offline mid-batch) never aborts the rest.
 */
/**
 * Success shapes of POST /api/events/:id/approvals — the only
 * bodies the queue may read as "saved". A 200 with any other body
 * (proxy error page parsed as JSON, {}, another request's row, a
 * status that contradicts the decision) is a failure the organizer
 * retries from the retained queue, never a silent success.
 * Single decide returns `{ request: HoldRequest, holdExpiresAt? }`
 * (decideHoldRequest); bulk returns the four counts (decideBulk).
 */
export function parseDecideOutcome(
  data: unknown,
  requestId: string,
  approve: boolean,
): boolean {
  if (!data || typeof data !== "object") return false;
  const { request, holdExpiresAt } = data as {
    request?: unknown;
    holdExpiresAt?: unknown;
  };
  if (!request || typeof request !== "object") return false;
  const row = request as { id?: unknown; status?: unknown };
  if (row.id !== requestId) return false;
  if (row.status !== (approve ? "approved" : "denied")) return false;
  return holdExpiresAt === undefined || typeof holdExpiresAt === "string";
}

export interface BulkOutcome {
  approved: number;
  declined: number;
  blocked: number;
  leftPending: number;
}

export function parseBulkOutcome(data: unknown): BulkOutcome | null {
  if (!data || typeof data !== "object") return null;
  const counts = data as Record<string, unknown>;
  const keys = ["approved", "declined", "blocked", "leftPending"] as const;
  for (const key of keys) {
    const value = counts[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      return null;
    }
  }
  return {
    approved: counts.approved as number,
    declined: counts.declined as number,
    blocked: counts.blocked as number,
    leftPending: counts.leftPending as number,
  };
}

export interface ApproveSelectedOutcome {
  approved: number;
  failedIds: string[];
}

export async function approveSelectedRequests(
  ids: Iterable<string>,
  send: (id: string) => Promise<boolean>,
): Promise<ApproveSelectedOutcome> {
  let approved = 0;
  const failedIds: string[] = [];
  for (const id of ids) {
    try {
      if (await send(id)) approved++;
      else failedIds.push(id);
    } catch {
      failedIds.push(id);
    }
  }
  return { approved, failedIds };
}
