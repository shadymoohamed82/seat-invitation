import { NextRequest } from "next/server";
import { recordOperatorView, requireOperator } from "@/features/access";
import { listOperatorErasureQueue } from "@/features/account-data";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/operator/erasure — erasure execution queue
 * (market-gaps2 slice B): pending + approved requests, oldest
 * first, each with a fresh dry-run preview (counts + blockers).
 * Operator only; the view is audit-logged. Read-only here —
 * review/execute live on the [id] route behind step-up.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "expensiveRead", "operator-erasure-queue");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const queue = await listOperatorErasureQueue();
    await recordOperatorView(auth.accountId, "operator_erasure_queue_viewed", {
      count: queue.length,
    });
    return json({ queue });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
