import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { getEvent } from "@/features/events";
import {
  hostLink,
  isDemoEvent,
  provisionHostSecret,
  regenerateDemoHostSecret,
  regenerateHostSecret,
  regenerateHostSecretAsOwner,
  verifyHostSecret,
} from "@/lib/host-auth";
import { authorizeEvent } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { extractHostSecret, hostSecretSchema } from "@/lib/sanitize";

/**
 * Host secret — provision and regenerate (v1.2, secret-link auth).
 *
 * POST: create a host secret for an event that has none (legacy events
 * created before v1.2). The raw secret is returned ONCE — only its hash
 * is stored. If the event already has one, this answers 409: use PUT
 * to regenerate it instead.
 *
 * PUT: regenerate the secret. The CURRENT secret must be supplied
 * (?host= or body.hostSecret) — regenerating is itself a host action,
 * and it ends the old link immediately.
 */
const regenerateSchema = z.object({
  hostSecret: hostSecretSchema.optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `host-secret:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const hostSecret = await provisionHostSecret(id);
    if (!hostSecret) {
      return errorResponse(
        "This event already has a host link — regenerate it from the dashboard instead.",
        409,
      );
    }
    return json(
      { hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `host-secret:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, regenerateSchema);
  if (!body.ok) return body.response;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    // Demo explore (v2.2): the demo is open to every visitor, so its
    // host link can be taken without a current secret — the link grants
    // nothing explore mode doesn't already give; it only puts a real
    // secret in the visitor's tab, which the "Reset demo" button needs.
    if (isDemoEvent(id)) {
      const hostSecret = await regenerateDemoHostSecret();
      return json({
        hostSecret,
        hostLink: hostLink(req.nextUrl.origin, id, hostSecret),
      });
    }
    const current =
      extractHostSecret(body.data.hostSecret) ||
      req.nextUrl.searchParams.get("host");
    // Secret-link caller: the current secret proves it (no CSRF —
    // the credential travels per-request, not as an ambient cookie).
    if (await verifyHostSecret(id, current)) {
      const hostSecret = await regenerateHostSecret(id, current);
      if (!hostSecret) return errorResponse("Could not regenerate the host link", 500);
      return json({ hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) });
    }
    // Account owner (or nobody): the unified middleware decides,
    // with CSRF when the only credential is the session cookie.
    // An account owner never held the current secret, so the
    // regenerate runs through the owner path (no current check).
    const auth = await authorizeEvent(req, id, "regenerateSecret", { mutating: true, forbiddenMessage: "The current host link is not valid for this event — regeneration needs it." });
    if (!auth.ok) return auth.response;
    const hostSecret = await regenerateHostSecretAsOwner(id);
    return json({ hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) });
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
