/**
 * Team feature — public API (default-on; explicit off rolls back).
 * Only import surface (feature-boundaries rule). Wired into
 * routes/authorizeEvent/UI behind the flag (premium slice 3);
 * explicit off = every function refuses, routes 404.
 */
export {
  canInviteRole, canRemoveMember, canTeamEvent, canWorkspace, isWorkspaceRole,
  type TeamEventAction, type WorkspaceAction, type WorkspaceRole,
} from "@/lib/shared/team-permissions";
export {
  acceptInvite, assignEventToWorkspace, changeMemberRole, createInvite,
  createWorkspace,
  INVITE_TTL_MS, listMembers, listMyAssignableEvents, listMyWorkspaces,
  listSharedWithMe, listWorkspaceEventIds, listWorkspaceEvents,
  deleteWorkspace, purgeExpiredWorkspaceInvites, removeMember,
  renameWorkspace, revokeInvite, transferWorkspaceOwnership, workspaceRole,
  type AssignableEvent, type SharedEvent, type TeamResult, type WorkspaceEvent,
  type WorkspaceMember, type WorkspaceSummary,
} from "./workspaces";
export { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
export { resolveTeamEventRole } from "@/lib/shared/team-event-role";
export { teamDisabledResponse, teamErrorResponse } from "./http";
