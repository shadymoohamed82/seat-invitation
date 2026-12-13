import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";
import { authorizeEvent, requireAccount } from "@/lib/auth-middleware";
import { idSchema, nameSchema } from "@/lib/sanitize";
import { DEMO_EVENT_ID } from "@/features/events";
import { saveHallFromEvent } from "@/features/halls";

/**
 * Save an event's hall as my hall (Wave 3 Slice 3): the shell ships
 * with save-from-event or it is an empty promise. Needs BOTH the
 * account (the asset's owner) and host access to the source event;
 * the demo can never be saved as a private hall.
 */
const schema = z.object({
  eventId: idSchema,
  name: nameSchema.optional(),
});

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "halls:from-event");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, schema);
  if (!body.ok) return body.response;
  if (body.data.eventId === DEMO_EVENT_ID) {
    return errorResponse(
      "The demo hall cannot be saved as your hall.",
      400, "VALIDATION_FAILED",
    );
  }
  const eventAuth = await authorizeEvent(req, body.data.eventId, "manage", {
    mutating: true,
  });
  if (!eventAuth.ok) return eventAuth.response;
  try {
    const hall = await saveHallFromEvent(
      auth.account.id, body.data.eventId, body.data.name,
    );
    return json({ hall }, 201);
  } catch (err) {
    if (err instanceof Error && /no hall|not found|cannot/.test(err.message)) {
      return errorResponse(err.message, 400, "VALIDATION_FAILED");
    }
    return handleError(err);
  }
}
