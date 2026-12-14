import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { createWorkspaceBodySchema } from "@/lib/shared/api-schemas/team";
import { createWorkspace, listMyAssignableEvents, listMyWorkspaces } from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/**
 * Team workspaces (premium slice 3, TEAM_WORKSPACES off default =
 * 404, zero behaviour change). Account session only; the caller's
 * account scopes every query. GET lists only workspaces the caller
 * belongs to plus their own assignable events. Nothing is ever
 * sent automatically — invites are links the host sends themselves.
 */
export async function GET(req: NextRequest) {
  const off = teamDisabledResponse(); if (off) return off;
  const limited = await enforceRateLimit(req, "read", "team:workspaces");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req);
    if (!auth.ok) return auth.response;
    return json({
      workspaces: await listMyWorkspaces(auth.account.id),
      myEvents: await listMyAssignableEvents(auth.account.id),
    });
  } catch (err) { return handleError(err); }
}

export async function POST(req: NextRequest) {
  const off = teamDisabledResponse(); if (off) return off;
  const limited = await enforceRateLimit(req, "import", "team:workspaces");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, createWorkspaceBodySchema);
    if (!body.ok) return body.response;
    const result = await createWorkspace(auth.account.id, body.data.name);
    if (!result.ok) return teamErrorResponse(result);
    return json({ workspace: result.value });
  } catch (err) { return handleError(err); }
}
