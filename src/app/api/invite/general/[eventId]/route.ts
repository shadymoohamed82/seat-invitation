import { NextRequest } from "next/server";
import { z } from "zod";
import { registerGeneralGuest } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { nameSchema } from "@/lib/sanitize";

const registerSchema = z.object({ name: nameSchema });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const { eventId } = await params;
  const limited = checkRateLimit(req, "import", `general:${eventId}`);
  if (limited) return limited;
  const body = await parseBody(req, registerSchema);
  if (!body.ok) return body.response;
  try {
    const event = getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    const guest = registerGeneralGuest(eventId, body.data.name);
    return json({ guest, token: guest.token }, 201);
  } catch (err) {
    return handleError(err);
  }
}
