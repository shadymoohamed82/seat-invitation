/**
 * GET /api/health — liveness + database reachability (public).
 *
 * Answers 200 { status: "ok", db: true } when the database answers a
 * bounded SELECT 1, and 503 { status: "degraded", db: false } when it
 * does not; `commit` (short deployed head) is included only when the
 * platform reports a well-formed SHA. No counts, no error text, no
 * env values — safe for uptime checks and deploy verification.
 *
 * Rate-limited on the memory-first `read` preset (120/min per
 * identity): the limiter never touches the database, so health still
 * answers — and still limits — during the outage it exists to report.
 * Keyed by client identity only, never by account: the account lookup
 * is a database read, which is exactly what may be down. Responses
 * are never cached (a cached "ok" during an outage is a lie).
 */
import { NextRequest, NextResponse } from "next/server";
import { checkHealth } from "@/lib/health";
import { clientIdentity, isRateLimited } from "@/lib/rate-limit";
import { rateLimitResponse } from "@/lib/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(req: NextRequest) {
  const limited = await isRateLimited(
    `read:health:${clientIdentity(req)}`,
    "read",
  );
  if (limited.limited) {
    const res = rateLimitResponse(limited.retryAfterSeconds);
    for (const [name, value] of Object.entries(HEADERS)) {
      res.headers.set(name, value);
    }
    return res;
  }
  const { statusCode, body } = await checkHealth();
  return NextResponse.json(body, { status: statusCode, headers: HEADERS });
}
