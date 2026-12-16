import { NextRequest } from "next/server";
import { walkinDecisionBodySchema as bodySchema } from "@/lib/shared/api-schemas/events";
import { getEvent } from "@/features/events";
import { admitWalkIn, declineWalkIn } from "@/features/door-rush";
import { authorizeEvent } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * Host walk-in decisions (Wave 4 Slice 4) — manage-gated, from the
 * exception inbox. Admit counts the walk-in arrived+expected;
 * decline keeps the honest record, counted nowhere. Idempotent.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `walkins:${id}`);
  if (limited) return limited;
  try {
    if (!(await getEvent(id))) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", {
      mutating: true,
      forbiddenMessage:
        "This change needs the management link — open the dashboard from your management link and try again.",
    });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, bodySchema);
    if (!body.ok) return body.response;
    const result = body.data.action === "admit"
      ? await admitWalkIn(id, body.data.guestId)
      : await declineWalkIn(id, body.data.guestId);
    return json(result);
  } catch (err) {
    // A guestId from another event (or a non-walk-in guest) is a
    // plain not-found for this event — never a 500, and the same
    // answer whether the guest exists elsewhere or not at all.
    if (err instanceof Error && /walk-in not found/i.test(err.message)) {
      return errorResponse("Walk-in not found", 404, "NOT_FOUND");
    }
    return handleError(err);
  }
}
