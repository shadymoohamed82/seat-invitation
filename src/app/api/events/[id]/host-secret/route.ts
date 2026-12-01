import { NextRequest } from "next/server";
import { z } from "zod";
import { getEvent } from "@/lib/events";
import {
  hostLink,
  provisionHostSecret,
  regenerateHostSecret,
  verifyHostSecret,
} from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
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
  const limited = checkRateLimit(req, "import", `host-secret:${id}`);
  if (limited) return limited;
  try {
    const event = getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const hostSecret = provisionHostSecret(id);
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
  const limited = checkRateLimit(req, "import", `host-secret:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, regenerateSchema);
  if (!body.ok) return body.response;
  try {
    const event = getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const current =
      extractHostSecret(body.data.hostSecret) ||
      req.nextUrl.searchParams.get("host");
    if (!verifyHostSecret(id, current)) {
      return errorResponse(
        "The current host link is not valid for this event — regeneration needs it.",
        403,
      );
    }
    const hostSecret = regenerateHostSecret(id, current);
    if (!hostSecret) return errorResponse("Could not regenerate the host link", 500);
    return json({ hostSecret, hostLink: hostLink(req.nextUrl.origin, id, hostSecret) });
  } catch (err) {
    return handleError(err);
  }
}
