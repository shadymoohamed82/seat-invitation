import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { duplicateEvent } from "@/features/events";
import { publicEvent } from "@/features/events";
import { hostLink } from "@/lib/host-auth";
import { authorizeEvent } from "@/lib/auth-middleware";
import { eventDateSchema, nameSchema } from "@/lib/sanitize";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * Duplicate an event (v1.4). Host-only: no valid host secret, no copy.
 * The body carries the NEW name and date (both required — a copy can
 * never go live with the old ones) and whether the guest list comes
 * along (names only, nobody booked).
 */
const duplicateSchema = z.object({
  name: nameSchema,
  date: eventDateSchema,
  withGuests: z.boolean().optional(),
  // An AI-approved invitation draft (max 200 chars, the invitation
  // cap) — overrides the source's invite text for the copy only.
  inviteText: z.string().max(200).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `duplicate:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, duplicateSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Duplicating needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    const { event, hostSecret, recoveryCode } = await duplicateEvent(id, {
      name: body.data.name,
      date: body.data.date,
      withGuests: body.data.withGuests,
      inviteText: body.data.inviteText,
    });
    // Like creation, the host secret is returned ONCE, with the event.
    return json(
      { event: publicEvent(event), hostSecret, recoveryCode, hostLink: hostLink(req.nextUrl.origin, event.id, hostSecret) },
      201,
    );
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
