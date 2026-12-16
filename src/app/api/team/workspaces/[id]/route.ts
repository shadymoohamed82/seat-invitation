import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json, parseBody } from "@/lib/api";
import { patchWorkspaceBodySchema } from "@/lib/shared/api-schemas/team";
import { requireAccount } from "@/lib/auth-middleware";
import {
  deleteWorkspace, listMembers, listWorkspaceEvents, renameWorkspace,
  transferWorkspaceOwnership, workspaceRole,
} from "@/features/team";
import { teamDisabledResponse, teamErrorResponse } from "@/features/team";

/** One workspace's members + assigned events — members only (else 404). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `team:workspace:${id}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req);
    if (!auth.ok) return auth.response;
    const role = await workspaceRole(auth.account.id, id);
    if (!role) return teamErrorResponse({ ok: false, reason: "not-found" });
    const members = await listMembers(auth.account.id, id);
    if (!members.ok) return teamErrorResponse(members);
    const events = await listWorkspaceEvents(auth.account.id, id);
    if (!events.ok) return teamErrorResponse(events);
    return json({
      role,
      members: members.value.map((m) => ({ ...m, isSelf: m.accountId === auth.account.id })),
      events: events.value,
    });
  } catch (err) { return handleError(err); }
}

/**
 * Rename a workspace, or transfer its ownership to a member
 * (check3 slice C). Both owner-only by the deny-by-default
 * matrix; the body is rename XOR transfer (strict union schema).
 * Flag off = 404, exactly today's product.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `team:workspace-patch:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, patchWorkspaceBodySchema);
  if (!body.ok) return body.response;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    if ("name" in body.data) {
      const result = await renameWorkspace(auth.account.id, id, body.data.name);
      if (!result.ok) return teamErrorResponse(result);
      return json({ ok: true, workspace: result.value });
    }
    const result = await transferWorkspaceOwnership(
      auth.account.id, id, body.data.transferToAccountId);
    if (!result.ok) return teamErrorResponse(result);
    return json({ ok: true });
  } catch (err) { return handleError(err); }
}

/**
 * Delete a workspace (owner only). Assigned events return to
 * personal, never deleted; memberships/invites die with it, so
 * access ends on the next request. Flag off = 404.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const off = teamDisabledResponse(); if (off) return off;
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `team:workspace-delete:${id}`);
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const result = await deleteWorkspace(auth.account.id, id);
    if (!result.ok) return teamErrorResponse(result);
    return json({ ok: true });
  } catch (err) { return handleError(err); }
}
