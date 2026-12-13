import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { getEvent } from "@/features/events";
import { admitWalkIn, declineWalkIn } from "@/features/door-rush";
import { authorizeEvent } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { idSchema } from "@/lib/sanitize";

/**
 * Host walk-in decisions (Wave 4 Slice 4) — manage-gated, from the
 * exception inbox. Admit counts the walk-in arrived+expected;
 * decline keeps the honest record, counted nowhere. Idempotent.
 */
const bodySchema = z.object({
  action: z.enum(["admit", "decline"]),
  guestId: idSchema,
});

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
        "This change needs the host link — open the dashboard from your host link and try again.",
    });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, bodySchema);
    if (!body.ok) return body.response;
    const result = body.data.action === "admit"
      ? await admitWalkIn(id, body.data.guestId)
      : await declineWalkIn(id, body.data.guestId);
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
