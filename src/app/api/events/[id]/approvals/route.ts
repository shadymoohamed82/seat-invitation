import { NextRequest } from "next/server";
import { z } from "zod";
import { getEvent } from "@/lib/events";
import { listGuests } from "@/lib/guests";
import { isHostRequest } from "@/lib/host-auth";
import { decideHoldRequest, listHoldRequests } from "@/lib/hold-requests";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { idSchema } from "@/lib/sanitize";

/**
 * The approval queue (v2.7, control dial + door tool) — one place
 * where the host sees everything waiting on them:
 * - general-link guests waiting for approval (source "general",
 *   not yet approved),
 * - seat-pick requests waiting for approval (pick_mode "approval"),
 * - the general-link open count (how many times the spreading link
 *   was opened) and the host-set approval expectation.
 * Host-gated, like every other management read.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const event = getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    if (!isHostRequest(req, id)) {
      return errorResponse("The approval queue needs the host link.", 403);
    }
    const pendingGuests = listGuests(id).filter(
      (g) => g.source === "general" && !g.approved,
    );
    return json({
      pickMode: event.pickMode,
      approvalExpectation: event.approvalExpectation,
      generalLinkOpens: event.generalLinkOpens,
      pendingGuests,
      holdRequests: listHoldRequests(id, "pending"),
    });
  } catch (err) {
    return handleError(err);
  }
}

const decideSchema = z.object({
  requestId: idSchema,
  approve: z.boolean(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = checkRateLimit(req, "import", `approvals:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, decideSchema);
  if (!body.ok) return body.response;
  if (!isHostRequest(req, id)) {
    return errorResponse("Approving a seat pick needs the host link.", 403);
  }
  try {
    if (!getEvent(id)) return errorResponse("Event not found", 404);
    const result = decideHoldRequest(id, body.data.requestId, body.data.approve);
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
