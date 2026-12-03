import { NextRequest } from "next/server";
import { getEvent } from "@/lib/events";
import { listAudit } from "@/lib/audit";
import { isHostRequest } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/events/[id]/audit — the host-visible audit history (v2.7).
 * Host-gated; newest first. The demo in explore mode is host-gated
 * the same way the dashboard is (isHostRequest is true for it).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "read", `audit:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    if (!await isHostRequest(req, id)) {
      return errorResponse("The audit history needs the host link.", 403);
    }
    return json({ audit: await listAudit(id) });
  } catch (err) {
    return handleError(err);
  }
}
