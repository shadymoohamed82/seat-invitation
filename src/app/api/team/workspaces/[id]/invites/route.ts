import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { createInviteBodySchema } from "@/lib/shared/api-schemas/team";
import { createInvite } from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/**
 * Create a manual invite (owner/admin, role strictly below the
 * inviter's). The raw token is returned ONCE for the host to send
 * themselves; only its hash is stored and nothing is sent by the
 * product, ever (no-automatic-sending constant).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `team:invite:${id}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, createInviteBodySchema);
    if (!body.ok) return body.response;
    const result = await createInvite(auth.account.id, id, body.data.role, body.data.email ?? null);
    if (!result.ok) return teamErrorResponse(result);
    return json({
      inviteId: result.value.inviteId,
      token: result.value.token,
      invitePath: `/team?invite=${encodeURIComponent(result.value.token)}`,
      expiresAt: result.value.expiresAt,
    });
  } catch (err) { return handleError(err); }
}
