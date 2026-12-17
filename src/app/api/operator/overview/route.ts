import { NextRequest } from "next/server";
import {
  getOperatorOverview, recordOperatorView, requireOperator,
} from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/operator/overview — platform-admin snapshot
 * (market-readiness slice A): accounts / events / guests /
 * entitlements / usage / storage / team / security, aggregate
 * counts only. Operator only (is_operator session); the view
 * itself is audit-logged like the ledger. Read-only — no
 * mutation route exists here, and nothing is sent anywhere.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "expensiveRead", "operator-overview");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const overview = await getOperatorOverview();
    await recordOperatorView(auth.accountId, "operator_overview_viewed", {
      accounts: overview.accounts.total,
      events: overview.events.total,
    });
    return json({ overview });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
