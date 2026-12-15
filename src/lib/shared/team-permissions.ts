/**
 * Team permission matrix — pure, deny-by-default (slice 3 design
 * §4). The existing EVENT_PERMISSIONS pattern extended to
 * workspace roles; unknown role or action is denied. Shared leaf:
 * feature leaves cannot import each other (boundary checker R2),
 * and the future authorizeEvent integration (lib) needs the same
 * matrix without importing a feature. Credential /
 * destructive / audit actions stay owner-only (the deputy v2.11
 * tightening precedent); member is deputy-minus-settings.
 */
export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";
export type TeamEventAction =
  | "view" | "manage" | "settings" | "ai" | "export" | "deleteEvent"
  | "manageDeputy" | "regenerateSecret" | "viewAudit"
  | "doorPin" | "recovery";
export type WorkspaceAction =
  | "rename" | "delete" | "transfer" | "invite" | "revokeInvite"
  | "removeMember" | "changeRole" | "assignEvent" | "listMembers";

const EVENT_MATRIX: Record<TeamEventAction, readonly WorkspaceRole[]> = {
  view: ["owner", "admin", "member", "viewer"],
  manage: ["owner", "admin", "member"],
  settings: ["owner", "admin"],
  ai: ["owner", "admin"],
  // Export carries phones + entry codes (door credentials): it is
  // NOT view. A viewer observes; they never take the guest list home.
  export: ["owner", "admin", "member"],
  deleteEvent: ["owner"],
  manageDeputy: ["owner"],
  regenerateSecret: ["owner"],
  viewAudit: ["owner"],
  doorPin: ["owner"],
  recovery: ["owner"],
};
const WORKSPACE_MATRIX: Record<WorkspaceAction, readonly WorkspaceRole[]> = {
  rename: ["owner"],
  delete: ["owner"],
  transfer: ["owner"],
  invite: ["owner", "admin"],
  revokeInvite: ["owner", "admin"],
  removeMember: ["owner", "admin"],
  changeRole: ["owner"],
  assignEvent: ["owner"],
  listMembers: ["owner", "admin", "member", "viewer"],
};
const RANK: Record<WorkspaceRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function isWorkspaceRole(v: unknown): v is WorkspaceRole {
  return v === "owner" || v === "admin" || v === "member" || v === "viewer";
}
export function canTeamEvent(role: unknown, action: TeamEventAction): boolean {
  return isWorkspaceRole(role) && (EVENT_MATRIX[action]?.includes(role) ?? false);
}
export function canWorkspace(role: unknown, action: WorkspaceAction): boolean {
  return isWorkspaceRole(role) && (WORKSPACE_MATRIX[action]?.includes(role) ?? false);
}
/** An inviter may only grant a role strictly below their own. */
export function canInviteRole(inviter: unknown, invited: unknown): boolean {
  return (inviter === "owner" || inviter === "admin") && isWorkspaceRole(invited)
    && invited !== "owner" && RANK[invited] < RANK[inviter];
}
/** Admin may remove member/viewer only; owner may remove anyone but self. */
export function canRemoveMember(actor: unknown, target: unknown, isSelf: boolean): boolean {
  if (isSelf || !isWorkspaceRole(actor) || !isWorkspaceRole(target)) return false;
  if (actor === "owner") return target !== "owner";
  return actor === "admin" && (target === "member" || target === "viewer");
}
