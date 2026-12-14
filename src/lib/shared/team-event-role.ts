/**
 * Team event-role resolver — shared leaf (premium slice 3 wiring).
 * authorizeEvent (lib) cannot import the team feature (boundary
 * rule: shared sits below features), so the one query it needs
 * lives here, beside team-mode/team-permissions; the feature
 * delegates to it (operator-flag precedent). Membership row is
 * the source of truth, read per request (DDIA: revocation = row
 * delete, effective next request; no cached role claims).
 * Flag off / anonymous / demo / personal event / non-member all
 * resolve null — deny-by-default, zero behaviour change while off.
 */
import { getDb, row } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { teamWorkspacesEnabled } from "./team-mode";
import { isWorkspaceRole, type WorkspaceRole } from "./team-permissions";

export async function resolveTeamEventRole(
  accountId: string | null,
  eventId: string,
): Promise<WorkspaceRole | null> {
  if (!teamWorkspacesEnabled() || !accountId || eventId === DEMO_EVENT_ID) return null;
  const db = await getDb();
  const found = row<{ role: string }>(await db.prepare(
    `SELECT m.role FROM events e
     JOIN workspace_members m ON m.workspace_id = e.workspace_id AND m.account_id = ?
     WHERE e.id = ? AND e.workspace_id IS NOT NULL`,
  ).get(accountId, eventId));
  return found && isWorkspaceRole(found.role) ? found.role : null;
}
