import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { performStepUp, requireOperator } from "@/features/access";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/operator/step-up — fresh re-authentication for the
 * operator session (slice 4, slice A §4). Credential is a
 * discriminated union: password today, passkey when Better Auth
 * lands (refused by name until then, never faked). Password is
 * refused once ACCESS_LOCK_MODE=enforce — the go-live gate:
 * operator passkey is mandatory before the lock goes live.
 * Rate-limited like login; the password is never logged/stored.
 */
const stepUpSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("password"), password: z.string().min(1).max(200) }),
  z.object({ method: z.literal("passkey"), assertion: z.string().min(1).max(10000) }),
]);

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "operator-step-up");
  if (limited) return limited;
  // Operator flag + CSRF, but not the step-up itself (this IS it).
  const auth = await requireOperator(req, { mutating: true, stepUp: false });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, stepUpSchema);
  if (!body.ok) return body.response;
  try {
    const result = await performStepUp({
      accountId: auth.accountId, sessionId: auth.sessionId,
      credential: body.data,
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json({ steppedUp: true, method: result.method, expiresAt: result.expiresAt });
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
