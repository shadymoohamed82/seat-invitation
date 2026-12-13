import { NextRequest } from "next/server";
import { gateAccess } from "@/features/access";
import { z } from "@/lib/zod";
import { confirmBooking } from "@/features/seating";
import { getGuestByToken } from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, parseBody, validateTokenParam } from "@/lib/api";
import { getEvent } from "@/features/events";
import { loadInvitePayload } from "@/features/guests";
import { mealOptionSchema, noteSchema } from "@/lib/sanitize";

const confirmSchema = z.object({
  meal: mealOptionSchema.nullable(),
  note: noteSchema.nullable().optional(),
  // v2.5 (A4): the guest's answers to the host's custom questions.
  answers: z
    .record(z.string().max(100), z.string().max(200))
    .optional(),
  // v2.5 (A2): fewer people are coming than the invitation covers —
  // the party size shrinks to this number, explicitly.
  partyComing: z.number().int().min(1).max(20).optional(),
  // v2.6 (P0-4): a structured access request — "entrance" (near the
  // entrance) or "step-free" — stored as a flag, not a note.
  accessRequest: z.enum(["entrance", "step-free"]).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = await enforceRateLimit(req, "booking", `confirm:${token}`);
  if (limited) return limited;
  const body = await parseBody(req, confirmSchema);
  if (!body.ok) return body.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    // The meal must be one of THIS event's options — an arbitrary meal
    // string is rejected, not stored. (The host defines the menu.)
    const event = await getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    if (body.data.meal !== null && !event.mealOptions.includes(body.data.meal)) {
      return errorResponse(
        "That meal is not on this event's menu — please choose one of the listed meals.",
        400,
      );
    }
    const result = await confirmBooking(
      guest.id,
      body.data.meal,
      body.data.note ?? null,
      {
        answers: body.data.answers,
        partyComing: body.data.partyComing,
        accessRequest: body.data.accessRequest,
      },
    );
    // S-22: the fresh invite payload rides the confirm response so
    // the client applies it instead of re-fetching the whole GET.
    // If the payload cannot be built, the booking still stands and
    // the client falls back to its GET (same as before).
    const inviteResult = await loadInvitePayload(token);
    return json({
      ...result,
      invite: inviteResult.kind === "ok" ? inviteResult.payload : undefined,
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
