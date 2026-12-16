import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { loginBodySchema as loginSchema } from "@/lib/shared/api-schemas/auth";
import {
  authenticateAccount,
  createSession,
  normalizeEmail,
  setAuthCookies,
} from "@/lib/host-accounts";
import { crossSiteOrigin } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody, rateLimitResponse } from "@/lib/api";
import { isRateLimited } from "@/lib/rate-limit";

/**
 * POST /api/auth/login — sign in with email + password (v2.11).
 *
 * Two buckets: per-IP `auth` (10/min) AND per-email `authEvent`
 * (5/min, keyed by the SHA-256 of the normalised email — the raw
 * email never lands in the rate-limit table). The per-email bucket
 * is the one that matters against a rotating-IP brute force; the
 * per-IP bucket stops one address hammering many accounts. A wrong
 * email and a wrong password answer the SAME generic 401, so the
 * route cannot be used to enumerate registered emails.
 */

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "login");
  if (limited) return limited;
  if (crossSiteOrigin(req)) {
    return errorResponse("That change could not be verified as coming from this page — reload and try again.", 403, "CSRF_FAILED");
  }
  const body = await parseBody(req, loginSchema);
  if (!body.ok) return body.response;
  try {
    const emailHash = crypto
      .createHash("sha256")
      .update(normalizeEmail(body.data.email), "utf8")
      .digest("hex");
    const perEmail = await isRateLimited(`authEvent:login-email:${emailHash}`, "authEvent");
    if (perEmail.limited) return rateLimitResponse(perEmail.retryAfterSeconds);
    const account = await authenticateAccount(body.data.email, body.data.password);
    if (!account) {
      return errorResponse("That email or password is wrong — check both and try again.", 401, "INVALID_CREDENTIALS");
    }
    const { token, csrfToken } = await createSession(
      account.id,
      body.data.deviceLabel ?? req.headers.get("user-agent")?.slice(0, 120) ?? null,
    );
    const res = json({ account });
    setAuthCookies(res, token, csrfToken);
    return res;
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
