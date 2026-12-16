import { NextRequest } from "next/server";
import { getEvent } from "@/features/events";
import { listAudit } from "@/lib/audit";
import { authorizeEvent } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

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
  const limited = await enforceRateLimit(req, "read", `audit:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    // Host only (v2.11 matrix): a deputy could read the audit trail
    // before this round; the matrix reserves it for the host.
    const auth = await authorizeEvent(req, id, "viewAudit", { forbiddenMessage: "The audit history needs the management link." });
    if (!auth.ok) return auth.response;
    return json({ audit: await listAudit(id) });
  } catch (err) {
    return handleError(err);
  }
}
