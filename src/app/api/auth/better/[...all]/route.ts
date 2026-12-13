import { NextRequest, NextResponse } from "next/server";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";
import { enforceRateLimit } from "@/lib/api";

/**
 * /api/auth/better/* — Better Auth handler (Track B slice 4), DARK.
 *
 * Flag off (default): flat 404 and better-auth is never imported —
 * today's email+password / secret-link / deputy / door-PIN flows are
 * byte-for-byte the product. Flag on: dynamic-import the auth
 * feature and hand the request to Better Auth (Google + Microsoft +
 * email/password; callback /api/auth/better/callback/<provider>).
 * Rate-limited like every credential route.
 */
async function handle(req: NextRequest): Promise<Response> {
  if (!authBetterEnabled()) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const limited = await enforceRateLimit(req, "auth", "auth-better");
  if (limited) return limited;
  const { getBetterAuth } = await import("@/features/auth");
  return getBetterAuth().handler(req);
}

export const GET = handle;
export const POST = handle;
