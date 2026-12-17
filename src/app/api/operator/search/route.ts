import { NextRequest } from "next/server";
import { recordOperatorView, requireOperator, searchOperatorAccounts } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/operator/search?q= — find accounts/events by email,
 * name or id (slice 4, slice A §4). Operator only; counts only,
 * never guest data. The search is audit-logged (query length,
 * not the query text — an email typed here is not trail data).
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "expensiveRead", "operator-search");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const result = await searchOperatorAccounts(q);
    await recordOperatorView(auth.accountId, "operator_search_viewed", {
      queryLength: q.length,
      accounts: result.accounts.length, events: result.events.length,
    });
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
