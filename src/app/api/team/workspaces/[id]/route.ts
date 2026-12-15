import { NextRequest } from "next/server";
import { enforceRateLimit, handleError, json } from "@/lib/api";
import { requireAccount } from "@/lib/auth-middleware";
import { listMembers, listWorkspaceEvents, workspaceRole } from "@/features/team";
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
