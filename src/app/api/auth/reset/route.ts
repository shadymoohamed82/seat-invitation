import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { resetPasswordBodySchema as resetSchema } from "@/lib/shared/api-schemas/auth";
import { normalizeEmail, resetPasswordWithCode } from "@/lib/host-accounts";
import { crossSiteOrigin } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody, rateLimitResponse } from "@/lib/api";
import { isRateLimited } from "@/lib/rate-limit";

/**
 * POST /api/auth/reset — reset a password with the no-email bridge
 * code (v2.11). The code was shown ONCE at registration (or minted
 * fresh from the account panel); using it clears it (single-use)
 * and revokes every session. Same two buckets as login — per-IP
 * `auth` (10/min) and per-email `authEvent` (5/min, SHA-256 keyed)
 * — and the same generic refusal for an unknown email or a wrong
 * code, so the route cannot enumerate accounts.
 */

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "reset");
  if (limited) return limited;
  if (crossSiteOrigin(req)) {
    return errorResponse("That change could not be verified as coming from this page — reload and try again.", 403, "CSRF_FAILED");
  }
  const body = await parseBody(req, resetSchema);
  if (!body.ok) return body.response;
  try {
    const emailHash = crypto
      .createHash("sha256")
      .update(normalizeEmail(body.data.email), "utf8")
      .digest("hex");
    const perEmail = await isRateLimited(`authEvent:reset-email:${emailHash}`, "authEvent");
    if (perEmail.limited) return rateLimitResponse(perEmail.retryAfterSeconds);
    const ok = await resetPasswordWithCode(body.data.email, body.data.resetCode, body.data.newPassword);
    if (!ok) {
      return errorResponse("That reset code is wrong.", 403, "WRONG_RESET_CODE");
    }
    return json({ reset: true });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
