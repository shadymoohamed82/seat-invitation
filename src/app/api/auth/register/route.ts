import { NextRequest } from "next/server";
import { registerBodySchema as registerSchema } from "@/lib/shared/api-schemas/auth";
import { createAccount, createSession, setAuthCookies } from "@/lib/host-accounts";
import { crossSiteOrigin } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/auth/register — create a host account (v2.11, Phase 3).
 *
 * The account is the organizer's front door (account authority
 * default-on): register once, every event lives in the account.
 * The response carries the reset code ONCE (the no-email password
 * bridge — see host-accounts.ts): the host must save it, only its
 * hash is stored. A session is created at once, so registration
 * signs the host in; the session + CSRF cookies are set here.
 */

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "register");
  if (limited) return limited;
  if (crossSiteOrigin(req)) {
    return errorResponse("That change could not be verified as coming from this page — reload and try again.", 403, "CSRF_FAILED");
  }
  const body = await parseBody(req, registerSchema);
  if (!body.ok) return body.response;
  try {
    const { account, resetCode } = await createAccount(body.data.email, body.data.password);
    // The account now exists and the reset code exists ONCE, in
    // this response. If the session write fails, answering a bare
    // 500 loses the code forever: retrying register says "already
    // exists" and the only password-recovery bridge is gone. So a
    // session failure still returns account + resetCode, named
    // sessionFailed — the form shows the code to save, then asks
    // the host to sign in with the password they just chose.
    let session: { token: string; csrfToken: string } | null = null;
    try {
      session = await createSession(
        account.id,
        body.data.deviceLabel ?? req.headers.get("user-agent")?.slice(0, 120) ?? null,
      );
    } catch {
      session = null;
    }
    const res = json(
      { account, resetCode, ...(session ? {} : { sessionFailed: true }) },
      201,
    );
    if (session) setAuthCookies(res, session.token, session.csrfToken);
    return res;
  } catch (err) {
    if (err instanceof Error && /already exists/.test(err.message)) {
      return errorResponse(err.message, 409, "ACCOUNT_EXISTS");
    }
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
