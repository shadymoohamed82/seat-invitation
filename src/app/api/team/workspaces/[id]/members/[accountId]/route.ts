import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { removeMember } from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/**
 * Remove a member (owner: anyone but self/owner; admin: member/
 * viewer only). Access ends on the next request — the membership
 * row is the truth, there is no cached claim to expire.
 */
export async function DELETE(req: NextRequest,
  { params }: { params: Promise<{ id: string; accountId: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id, accountId } = await params;
  const limited = await enforceRateLimit(req, "import", `team:member-remove:${id}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const result = await removeMember(auth.account.id, id, accountId);
    if (!result.ok) return teamErrorResponse(result);
    return json({ ok: true });
  } catch (err) { return handleError(err); }
}
