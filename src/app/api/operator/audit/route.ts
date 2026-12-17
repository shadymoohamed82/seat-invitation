import { NextRequest } from "next/server";
import { listOperatorAudit, requireOperator } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/operator/audit — the append-only money trail
 * (slice 4, slice A §5.4). Operator only. Reading the audit log
 * does not itself write an audit row (the trail would drown in
 * its own views); ledger/search views of account data do.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "expensiveRead", "operator-audit");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const limit = Number(req.nextUrl.searchParams.get("limit") ?? 100);
    const entries = await listOperatorAudit(Number.isFinite(limit) ? limit : 100);
    return json({ entries });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
