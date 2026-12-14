import { NextRequest } from "next/server";
import { getEvent } from "@/features/events";
import { authorizeEvent } from "@/lib/auth-middleware";
import {
  doorLink, revokeDoorCredential, rotateDoorCredential,
} from "@/lib/door-credential";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * Door credential — create/rotate and revoke (close-round security A).
 *
 * HOST ONLY (regenerateSecret permission: host secret or owning
 * account; a deputy cannot mint or kill the door link, exactly like
 * the door PIN). POST creates or rotates: the raw credential and
 * the door link (credential in the URL fragment, never the query)
 * are returned ONCE — only the hash is stored, and rotation kills
 * the old link immediately. DELETE revokes: the door fail-closes
 * until the host creates a new link. The host hands the link to
 * the door team themselves — nothing is sent automatically.
 */

async function hostOnly(req: NextRequest, id: string) {
  const limited = await enforceRateLimit(req, "authEvent", `door-credential:${id}`);
  if (limited) return { response: limited };
  if (!(await getEvent(id))) {
    return { response: errorResponse("Event not found", 404) };
  }
  const auth = await authorizeEvent(req, id, "regenerateSecret", {
    mutating: true,
    forbiddenMessage: "Only the host can create or revoke the door link.",
  });
  if (!auth.ok) return { response: auth.response };
  return { response: null };
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const gate = await hostOnly(req, id);
    if (gate.response) return gate.response;
    const doorCredential = await rotateDoorCredential(id);
    if (!doorCredential) {
      return errorResponse("Could not create the door link — try again.", 409, "HOST_SECRET_CONFLICT");
    }
    return json(
      { doorCredential, doorLink: doorLink(req.nextUrl.origin, id, doorCredential) },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const gate = await hostOnly(req, id);
    if (gate.response) return gate.response;
    return json({ revoked: await revokeDoorCredential(id) });
  } catch (err) {
    return handleError(err);
  }
}

/** S-25: wrong method answers the unified { error, code } shape. */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
