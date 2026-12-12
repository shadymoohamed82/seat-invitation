import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { recoverHostSecret } from "@/lib/host-recovery";
import { hostLink } from "@/lib/host-auth";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

const recoverSchema = z.object({
  recoveryCode: z.string().min(1).max(40),
});

/**
 * POST /api/events/[id]/recover — the lost-host-link way back in.
 * A valid recovery code provisions a FRESH host secret (the old link
 * dies, exactly like a regenerate). A wrong code is 403 with no hint
 * about which half was wrong. No host secret is needed to call this —
 * that is the whole point — so it is rate-limited instead.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `recover:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, recoverSchema);
  if (!body.ok) return body.response;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const hostSecret = await recoverHostSecret(id, body.data.recoveryCode);
    if (!hostSecret) {
      return errorResponse(
        "That recovery code does not match this event — check it and try again, or ask the deputy for the host link.",
        403,
      );
    }
    return json({
      hostSecret,
      hostLink: hostLink(req.nextUrl.origin, id, hostSecret),
    });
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
