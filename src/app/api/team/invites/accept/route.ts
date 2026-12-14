import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { acceptInviteBodySchema } from "@/lib/shared/api-schemas/team";
import { acceptInvite } from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/**
 * Accept a manual invite: signed-in account + the token the host
 * sent them. Single-use atomic claim; expired/revoked/used/wrong
 * bound email all answer the same flat 404 (no oracle).
 */
export async function POST(req: NextRequest) {
  const off = teamDisabledResponse(); if (off) return off;
  const limited = await enforceRateLimit(req, "import", "team:invite-accept");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, acceptInviteBodySchema);
    if (!body.ok) return body.response;
    const result = await acceptInvite(auth.account.id, auth.account.email, body.data.token);
    if (!result.ok) return teamErrorResponse(result);
    return json({ workspaceId: result.value.workspaceId, role: result.value.role });
  } catch (err) { return handleError(err); }
}
