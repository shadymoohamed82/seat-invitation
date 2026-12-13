import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { bulkUpdateGuests } from "@/features/guests";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { auditActor, authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";

/**
 * Bulk guest edit (Details Wave 2 slice 2, Screen F): set group,
 * set meal, or remove — for an explicit list of guest ids the host
 * selected in the filtered list. One request for the whole bulk
 * (the per-guest PATCH rate limit is 10/min; a 100-guest bulk must
 * not die halfway). Authorization is UNCHANGED from the per-guest
 * PATCH: authorizeEvent "manage" — host or deputy, nobody else.
 * Ids that do not belong to this event are ignored by
 * bulkUpdateGuests, never edited.
 */
const bulkSchema = z.object({
  guestIds: z.array(idSchema).min(1).max(600),
  action: z.enum(["set-group", "set-meal", "remove"]),
  // Group for "set-group" (empty/null clears it).
  group: z.string().max(40).nullable().optional(),
  // Meal for "set-meal" (null clears it); must be an event option.
  meal: z.string().max(60).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `guest-bulk:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, bulkSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", {
    mutating: true,
    forbiddenMessage:
      "This needs the host link — open the dashboard from your host link and try again.",
  });
  if (!auth.ok) return auth.response;
  try {
    const { guestIds, action } = body.data;
    if (action === "set-meal" && body.data.meal != null) {
      const event = await getEvent(id);
      if (!event) return errorResponse("Event not found", 404);
      if (!event.mealOptions.includes(body.data.meal)) {
        return errorResponse("That meal is not one of this event's meals", 400);
      }
    }
    const result = await bulkUpdateGuests(
      id,
      guestIds,
      action === "set-group"
        ? { action, group: body.data.group?.trim() ? body.data.group : null }
        : action === "set-meal"
          ? { action, meal: body.data.meal ?? null }
          : { action },
      auditActor(auth.caller),
    );
    // W2-06: names + audit handle ride back so the host sees exactly
    // who changed and can undo — never a silent count.
    return json({
      updated: result.updated,
      affected: result.affected.map((g) => ({ id: g.id, name: g.name })),
      auditId: result.auditId,
    });
  } catch (err) {
    return handleError(err);
  }
}

/** Wrong-method calls answer the unified { error, code } shape. */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
