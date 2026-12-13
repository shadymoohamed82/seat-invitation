import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { undoBulkGuests } from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { auditActor, authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";

/**
 * Undo one bulk guest edit (ATLAS W2-06) from its audit record.
 * Same authorization as the bulk itself: authorizeEvent "manage".
 * The client sends only the audit id — previous values come from
 * the server-side record, never from the request.
 */
const undoSchema = z.object({ auditId: idSchema });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `guest-bulk-undo:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, undoSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", {
    mutating: true,
    forbiddenMessage:
      "This needs the host link — open the dashboard from your host link and try again.",
  });
  if (!auth.ok) return auth.response;
  try {
    const result = await undoBulkGuests(id, body.data.auditId, auditActor(auth.caller));
    return json({
      updated: result.updated,
      affected: result.affected.map((g) => ({ id: g.id, name: g.name })),
      auditId: result.auditId,
    });
  } catch (err) {
    if (err instanceof Error && /not found|already undone|cannot be undone/.test(err.message)) {
      return errorResponse(err.message, 409, "BULK_UNDO_UNAVAILABLE");
    }
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
