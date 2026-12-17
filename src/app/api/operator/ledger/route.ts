import { NextRequest } from "next/server";
import { listOperatorLedger, recordOperatorView, requireOperator } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/operator/ledger?source=&status=&accountId= — the
 * who-paid ledger (slice 4, slice A §4). Operator only; counts
 * and account/event names only — no guest data is selectable
 * here by construction. The view itself is audit-logged.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "expensiveRead", "operator-ledger");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const q = req.nextUrl.searchParams;
    const passes = await listOperatorLedger({
      source: q.get("source"), status: q.get("status"),
      accountId: q.get("accountId"),
    });
    await recordOperatorView(auth.accountId, "operator_ledger_viewed", {
      source: q.get("source"), status: q.get("status"), count: passes.length,
    });
    return json({ passes });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
