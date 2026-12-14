import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { revokeInvite } from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/** Revoke a pending invite (owner/admin of that workspace). */
export async function DELETE(req: NextRequest,
  { params }: { params: Promise<{ id: string; inviteId: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id, inviteId } = await params;
  const limited = await enforceRateLimit(req, "import", `team:invite-revoke:${id}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const result = await revokeInvite(auth.account.id, id, inviteId);
    if (!result.ok) return teamErrorResponse(result);
    return json({ ok: true });
  } catch (err) { return handleError(err); }
}
