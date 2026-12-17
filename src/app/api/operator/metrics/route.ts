import { NextRequest } from "next/server";
import { requireOperator } from "@/features/access";
import { enforceRateLimit, errorResponse, json } from "@/lib/api";
import { deployedCommit } from "@/lib/health";
import { costSnapshot } from "@/lib/cost-ledger";
import { metricsSnapshot } from "@/lib/metrics";
import { poolHealth } from "@/lib/pg-pool";
import { rateLimitStoreHealth } from "@/lib/rate-limit";

/**
 * GET /api/operator/metrics — operational metrics basics
 * (engineering-maturity slice D): per-instance uptime, structured
 * log/error counters and health-probe outcomes since instance
 * start (src/lib/metrics.ts) plus the cost-ledger summary
 * (src/lib/cost-ledger.ts, composed here because metrics.ts must
 * stay node:-free for the logger/client chain — CI340). Operator
 * only via the existing
 * requireOperator gate (flat 403 to everyone else, anonymous
 * included); counts only — no account, guest or payload data, so
 * unlike the overview this read carries nothing to audit-log.
 * Public uptime checks stay on GET /api/health, which deliberately
 * exposes no counts. Nothing is sent anywhere; alerting activation
 * (Sentry DSN / uptime monitor) remains deferred by Shady — see
 * docs/observability-setup.md.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "operator-metrics");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  const commit = deployedCommit();
  return json({
    metrics: { ...metricsSnapshot(), cost: costSnapshot(), pool: poolHealth(), rateLimitStore: rateLimitStoreHealth() },
    ...(commit ? { commit } : {}),
  });
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
