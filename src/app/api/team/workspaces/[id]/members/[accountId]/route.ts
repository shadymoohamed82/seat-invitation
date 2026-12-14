import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { changeMemberRoleBodySchema } from "@/lib/shared/api-schemas/team";
import { requireAccount } from "@/lib/auth-middleware";
import { changeMemberRole, removeMember } from "@/features/team";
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

/**
 * Change a member's role (per-member permissions, slice 6).
 * Owner-only by the deny-by-default matrix; "owner" is not in the
 * body schema, so ownership can never be granted here. Flag off =
 * 404, exactly today's product.
 */
export async function PATCH(req: NextRequest,
  { params }: { params: Promise<{ id: string; accountId: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id, accountId } = await params;
  const limited = await enforceRateLimit(req, "import", `team:member-role:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, changeMemberRoleBodySchema);
  if (!body.ok) return body.response;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const result = await changeMemberRole(auth.account.id, id, accountId, body.data.role);
    if (!result.ok) return teamErrorResponse(result);
    return json({ ok: true, role: result.value.role });
  } catch (err) { return handleError(err); }
}
