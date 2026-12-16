import { NextRequest } from "next/server";
import { sectionAssignBodySchema } from "@/lib/shared/api-schemas/events";
import { assignGuestSection, assignGuestsSection, assignTableSection } from "@/features/events";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";

/**
 * E11 — place one guest or one table in a separated hall (host
 * action). sectionId null unassigns. The service refuses when the
 * event has no separated halls and releases a moved guest's seats
 * in the other hall.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "booking", `sections:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, sectionAssignBodySchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Assigning halls needs the management link — open the dashboard from your management link and try again." });
  if (!auth.ok) return auth.response;
  try {
    if (body.data.guestIds) {
      const r = await assignGuestsSection(id, body.data.guestIds, body.data.sectionId);
      return json({ assigned: true, count: r.assigned, sectionId: body.data.sectionId });
    }
    if (body.data.guestId) await assignGuestSection(id, body.data.guestId, body.data.sectionId);
    else await assignTableSection(id, body.data.tableId!, body.data.sectionId);
    return json({ assigned: true, sectionId: body.data.sectionId });
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  const { errorResponse } = await import("@/lib/api");
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
