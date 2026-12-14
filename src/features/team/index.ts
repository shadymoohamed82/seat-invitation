/**
 * Team feature — public API (slice 3 thin slice, flag OFF).
 * Only import surface (feature-boundaries rule). Not wired into
 * routes/authorizeEvent yet; see docs/team-workspaces-design.md §8/§9.
 */
export {
  canInviteRole, canRemoveMember, canTeamEvent, canWorkspace, isWorkspaceRole,
  type TeamEventAction, type WorkspaceAction, type WorkspaceRole,
} from "@/lib/shared/team-permissions";
export {
  acceptInvite, assignEventToWorkspace, createInvite, createWorkspace,
  INVITE_TTL_MS, listMembers, listMyWorkspaces, listWorkspaceEventIds,
  removeMember, resolveTeamEventRole, revokeInvite, workspaceRole,
  type TeamResult, type WorkspaceMember, type WorkspaceSummary,
} from "./workspaces";
export { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
