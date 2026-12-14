import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { assignWorkspaceBodySchema } from "@/lib/shared/api-schemas/team";
import { assignEventToWorkspace } from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/**
 * Assign the caller's OWN event to a workspace they OWN (both
 * sides required, design §3 — nobody pulls another account's
 * event into a team). workspaceId null unassigns. Demo refuses.
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { eventId } = await params;
  const limited = await enforceRateLimit(req, "import", `team:assign:${eventId}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, assignWorkspaceBodySchema);
    if (!body.ok) return body.response;
    const result = await assignEventToWorkspace(auth.account.id, eventId, body.data.workspaceId);
    if (!result.ok) return teamErrorResponse(result);
    return json({ ok: true, workspaceId: body.data.workspaceId });
  } catch (err) { return handleError(err); }
}
