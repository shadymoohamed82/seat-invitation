import { NextRequest } from "next/server";
import { z } from "zod";
import { duplicateEvent } from "@/lib/duplicate";
import { publicEvent } from "@/lib/events";
import { hostLink, isHostRequest } from "@/lib/host-auth";
import { eventDateSchema, nameSchema } from "@/lib/sanitize";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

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
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "import", `duplicate:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, duplicateSchema);
  if (!body.ok) return body.response;
  if (!await isHostRequest(req, id)) {
    return errorResponse(
      "Duplicating needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    const { event, hostSecret, recoveryCode } = await duplicateEvent(id, {
      name: body.data.name,
      date: body.data.date,
      withGuests: body.data.withGuests,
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
