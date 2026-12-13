import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { cancelEvent } from "@/features/access";
import { getEvent } from "@/features/events";
import { authorizeEvent, resolveAccountSession } from "@/lib/auth-middleware";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/events/[id]/cancel — cancel the event (access slice
 * 3). Host-only, like delete: a deputy cannot cancel the night.
 * Idempotent; an optional host reason is audit-only and never
 * shown to guests (their page is the calm EVENT_CANCELLED, no
 * blame, no billing words). Cancellation never auto-refunds a
 * pass — refundPolicy in the access feature governs the money,
 * executed by the operator surface (slice 4). Nothing is sent to
 * guests automatically, ever; the host tells their guests.
 */
const cancelSchema = z.object({
  reason: z.string().max(200).optional().nullable(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `cancel:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, cancelSchema);
  if (!body.ok) return body.response;
  if (!await getEvent(id)) return errorResponse("Event not found", 404);
  const auth = await authorizeEvent(req, id, "deleteEvent", { mutating: true, forbiddenMessage: "Cancelling an event needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    const session = await resolveAccountSession(req).catch(() => null);
    const result = await cancelEvent({
      eventId: id,
      accountId: session?.account.id ?? null,
      reason: body.data.reason ?? null,
    });
    if (!result.ok) {
      const status = result.code === "EVENT_NOT_FOUND" ? 404 : 403;
      return errorResponse(ERROR_CODES[result.code].message, status, result.code);
    }
    return json({
      cancelled: true,
      alreadyCancelled: result.alreadyCancelled,
      cancelledAt: result.cancelledAt,
    });
  } catch (err) {
    return handleError(err);
  }
}

/** Wrong-method calls answer the unified shape (S-25). */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
