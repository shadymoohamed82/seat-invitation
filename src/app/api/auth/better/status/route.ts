import { NextRequest, NextResponse } from "next/server";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";
import { clientIdentity, isRateLimited } from "@/lib/rate-limit";
import { rateLimitResponse } from "@/lib/api";

/**
 * GET /api/auth/better/status — which social providers the sign-in
 * UI may offer. Flag off: 404 (direct probes learn nothing), and
 * the UI never calls it — the server passes the flag down instead
 * (ci318-b), so a flag-off /home load has no 404 in its console.
 * Flag on: only providers that are flag-on ready (full env pair
 * AND sound BETTER_AUTH_SECRET/URL — providerReadiness) — a
 * button that cannot work is never shown. No secrets, names only.
 */
export async function GET(req?: NextRequest) {
  // Asset bound (SaaS-eng): the last unlimited public route.
  // Memory-first; flag-off still 404s below the limit.
  const limited = await isRateLimited(`asset:auth-status:${req ? clientIdentity(req) : "unknown"}`, "asset");
  if (limited.limited) return rateLimitResponse(limited.retryAfterSeconds);
  if (!authBetterEnabled()) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const { providerReadiness } = await import("@/features/auth");
  return NextResponse.json({ providers: providerReadiness().providers });
}
