/**
 * Team workspace store (slice 3 thin slice; design §3/§5/§6).
 * Default-ON (activate slice A): every function refuses only
 * under the explicit TEAM_WORKSPACES=off/0/false rollback
 * (routes answer 404). Isolation: the
 * caller's account id (from the session, never a request body)
 * scopes every query; non-members get not-found shapes. Invite
 * tokens are 256-bit, stored hashed, shown once; the host sends
 * the link themselves — nothing is ever sent automatically.
 * Server-only: imports the database.
 */
import crypto from "node:crypto";
import { getDb, row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { newId, newToken } from "@/lib/tokens";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
import {
  canInviteRole, canRemoveMember, canWorkspace, isWorkspaceRole,
  type WorkspaceRole,
} from "@/lib/shared/team-permissions";

export type TeamResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "disabled" | "not-found" | "forbidden" | "invalid" | "demo" };
const disabled = { ok: false, reason: "disabled" } as const;
const notFound = { ok: false, reason: "not-found" } as const;
const forbidden = { ok: false, reason: "forbidden" } as const;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const now = () => new Date().toISOString();
const hashToken = (t: string) => crypto.createHash("sha256").update(t, "utf8").digest("hex");

export interface WorkspaceSummary { id: string; name: string; role: WorkspaceRole }
export interface WorkspaceMember {
  accountId: string; role: WorkspaceRole; joinedAt: string;
  /** Identity for those who manage people (owner/admin only);
   *  null for member/viewer — emails are never harvested by
   *  observers, and an owner can tell an impostor seat from the
   *  person they invited before removing/transferring. */
  email: string | null; displayName: string | null;
  /** Honest bound-email mitigation (recovery6 Lane B): there is
   *  no mailbox verification flow (sender/domain gated), so a
   *  seat's email is self-asserted. Owner/admin see whether it
   *  was ever verified (OAuth claim) and can spot/remove an
   *  impostor seat; null when identity is hidden. Acceptance
   *  never flips this — token possession is not mailbox proof. */
  emailVerified: boolean | null;
}

async function audit(db: DbAdapter, workspaceId: string, actor: string,
  action: string, target: string | null, eventId: string | null): Promise<void> {
  await db.prepare(
    `INSERT INTO workspace_audit_log (id, workspace_id, actor_account_id, action, target_account_id, event_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(newId(), workspaceId, actor, action, target, eventId, now());
}

const ROLE_RANK: Record<WorkspaceRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

/**
 * Revocation completeness (roundperm): a pending invite is a live
 * credential its creator minted. When the creator is removed or
 * downgraded below the power to create it, the invite dies in the
 * same transaction — otherwise a removed admin's accomplice still
 * walks in after the removal. `keepRoles` = roles the creator may
 * still invite after the change (empty on removal).
 */
async function revokePendingInvitesBy(tx: DbAdapter, workspaceId: string,
  creatorId: string, keepRoles: readonly WorkspaceRole[]): Promise<void> {
  const dead = (["admin", "member", "viewer"] as const).filter((r) => !keepRoles.includes(r));
  if (dead.length === 0) return;
  const marks = dead.map(() => "?").join(", ");
  await tx.prepare(
    `UPDATE workspace_invites SET revoked_at = ?, bound_email = NULL
      WHERE workspace_id = ? AND invited_by_account_id = ?
        AND accepted_at IS NULL AND revoked_at IS NULL AND role IN (${marks})`,
  ).run(now(), workspaceId, creatorId, ...dead);
}

/** Caller's role in a workspace, or null (non-member = not-found). */
export async function workspaceRole(accountId: string, workspaceId: string): Promise<WorkspaceRole | null> {
  if (!teamWorkspacesEnabled()) return null;
  const db = await getDb();
  const found = row<{ role: string }>(await db.prepare(
    "SELECT role FROM workspace_members WHERE workspace_id = ? AND account_id = ?",
  ).get(workspaceId, accountId));
  return found && isWorkspaceRole(found.role) ? found.role : null;
}

/** Role re-read inside a transaction (maturity-A TOCTOU guard). */
async function roleInTx(tx: DbAdapter, accountId: string, workspaceId: string): Promise<WorkspaceRole | null> {
  const found = row<{ role: string }>(await tx.prepare(
    "SELECT role FROM workspace_members WHERE workspace_id = ? AND account_id = ?",
  ).get(workspaceId, accountId));
  return found && isWorkspaceRole(found.role) ? found.role : null;
}

export async function createWorkspace(accountId: string, rawName: string): Promise<TeamResult<WorkspaceSummary>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || name.length > 80) return { ok: false, reason: "invalid" };
  const id = newId();
  await withTransaction(async (tx) => {
    await tx.prepare("INSERT INTO workspaces (id, name, created_by_account_id, created_at) VALUES (?, ?, ?, ?)")
      .run(id, name, accountId, now());
    await tx.prepare("INSERT INTO workspace_members (workspace_id, account_id, role, joined_at) VALUES (?, ?, 'owner', ?)")
      .run(id, accountId, now());
    await audit(tx, id, accountId, "workspace_created", null, null);
  });
  return { ok: true, value: { id, name, role: "owner" } };
}

/** Only workspaces the caller belongs to — never anyone else's. */
export async function listMyWorkspaces(accountId: string): Promise<WorkspaceSummary[]> {
  if (!teamWorkspacesEnabled()) return [];
  const db = await getDb();
  const found = rows<{ id: string; name: string; role: string }>(await db.prepare(
    `SELECT w.id, w.name, m.role FROM workspaces w
     JOIN workspace_members m ON m.workspace_id = w.id AND m.account_id = ?
     ORDER BY w.created_at`,
  ).all(accountId));
  return found.filter((r) => isWorkspaceRole(r.role))
    .map((r) => ({ id: r.id, name: r.name, role: r.role as WorkspaceRole }));
}

export async function listMembers(accountId: string, workspaceId: string): Promise<TeamResult<WorkspaceMember[]>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(accountId, workspaceId);
  if (!canWorkspace(actorRole, "listMembers")) return notFound;
  const managesPeople = actorRole === "owner" || actorRole === "admin";
  const db = await getDb();
  const found = rows<{ account_id: string; role: string; joined_at: string;
    email: string | null; display_name: string | null;
    email_verified: boolean | number | null }>(await db.prepare(
    `SELECT m.account_id, m.role, m.joined_at, a.email, a.display_name,
            a.email_verified
       FROM workspace_members m
       LEFT JOIN host_accounts a ON a.id = m.account_id
      WHERE m.workspace_id = ? ORDER BY m.joined_at`,
  ).all(workspaceId));
  return { ok: true, value: found.filter((r) => isWorkspaceRole(r.role))
    .map((r) => ({
      accountId: r.account_id, role: r.role as WorkspaceRole, joinedAt: r.joined_at,
      email: managesPeople ? r.email : null,
      displayName: managesPeople ? r.display_name : null,
      emailVerified: managesPeople ? r.email_verified === true || r.email_verified === 1 : null,
    })) };
}

export async function removeMember(actorId: string, workspaceId: string, targetId: string): Promise<TeamResult<null>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  const targetRole = await workspaceRole(targetId, workspaceId);
  // An employee may LEAVE a team (revocation runs both ways); the
  // owner may not orphan the workspace — transfer is its own
  // ceremony, not built, so owner self-removal refuses.
  const leaving = actorId === targetId && actorRole !== "owner";
  if (!leaving && !canRemoveMember(actorRole, targetRole, actorId === targetId)) return forbidden;
  let removed = false;
  await withTransaction(async (tx) => {
    // Maturity-A: roles were read before the tx — a concurrent
    // promotion (target became owner) or demotion (actor lost the
    // power) between check and delete must not ride the stale
    // verdict. Re-read both inside the tx; refuse on any change.
    const actorNow = await roleInTx(tx, actorId, workspaceId);
    const targetNow = await roleInTx(tx, targetId, workspaceId);
    const stillLeaving = actorId === targetId && actorNow !== null && actorNow !== "owner";
    if (!stillLeaving && !canRemoveMember(actorNow, targetNow, actorId === targetId)) return;
    const res = await tx.prepare(
      "DELETE FROM workspace_members WHERE workspace_id = ? AND account_id = ? AND role = ?",
    ).run(workspaceId, targetId, targetNow);
    if (res.changes !== 1) return;
    removed = true;
    await revokePendingInvitesBy(tx, workspaceId, targetId, []);
    await audit(tx, workspaceId, actorId, leaving ? "member_left" : "member_removed", targetId, null);
  });
  return removed ? { ok: true, value: null } : forbidden;
}

/**
 * Team residue (D5): an unaccepted invite past its expiry is
 * dead weight holding a bound email address forever. Purge those
 * rows (pending or revoked); accepted invites stay as membership
 * provenance. Flag-gated like the rest of the feature, and run
 * opportunistically from createInvite so no cron is needed.
 * Returns rows removed.
 */
export async function purgeExpiredWorkspaceInvites(
  at: Date = new Date(),
): Promise<number> {
  if (!teamWorkspacesEnabled()) return 0;
  const db = await getDb();
  const res = await db.prepare(
    `DELETE FROM workspace_invites
      WHERE accepted_at IS NULL AND expires_at <= ?`,
  ).run(at.toISOString());
  return res.changes;
}

/** Create an invite; raw token returned ONCE for the host to send. */
export async function createInvite(actorId: string, workspaceId: string,
  role: WorkspaceRole, boundEmail: string | null): Promise<TeamResult<{ inviteId: string; token: string; expiresAt: string }>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  if (!canWorkspace(actorRole, "invite") || !canInviteRole(actorRole, role)) return forbidden;
  // D5: sweep dead invites (and their bound emails) on the way in.
  await purgeExpiredWorkspaceInvites();
  const token = newToken();
  const inviteId = newId();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  const email = boundEmail?.trim().toLowerCase() || null;
  let created = false;
  await withTransaction(async (tx) => {
    // Maturity-A: an actor removed/demoted after the pre-check must
    // not mint a live invite — re-verify the power inside the tx.
    const actorNow = await roleInTx(tx, actorId, workspaceId);
    if (!canWorkspace(actorNow, "invite") || !canInviteRole(actorNow, role)) return;
    await tx.prepare(
      `INSERT INTO workspace_invites (id, workspace_id, role, token_hash, bound_email, invited_by_account_id, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(inviteId, workspaceId, role, hashToken(token), email, actorId, now(), expiresAt);
    created = true;
    await audit(tx, workspaceId, actorId, "invite_created", null, null);
  });
  if (!created) return forbidden;
  return { ok: true, value: { inviteId, token, expiresAt } };
}

export async function revokeInvite(actorId: string, workspaceId: string, inviteId: string): Promise<TeamResult<null>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  if (!canWorkspace(actorRole, "revokeInvite")) return forbidden;
  // Rank discipline (roundperm): an admin may tidy member/viewer
  // invites, but an admin-role invite is the owner's decision —
  // an admin must not silently kill it (nor one they could never
  // have created). Their own creations stay revocable by them.
  const db = await getDb();
  const invite = row<{ role: string; invited_by_account_id: string }>(await db.prepare(
    `SELECT role, invited_by_account_id FROM workspace_invites
      WHERE id = ? AND workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
  ).get(inviteId, workspaceId));
  if (!invite) return notFound;
  if (actorRole === "admin" && invite.invited_by_account_id !== actorId
      && isWorkspaceRole(invite.role) && ROLE_RANK[invite.role] >= ROLE_RANK.admin) {
    return forbidden;
  }
  let revoked: boolean | null = null; // null = stale power, false = already dead
  await withTransaction(async (tx) => {
    // Actor power re-read inside the tx (maturity-A sibling): an
    // admin removed/demoted after the pre-check must not revoke.
    const actorNow = await roleInTx(tx, actorId, workspaceId);
    if (!canWorkspace(actorNow, "revokeInvite")) return;
    if (actorNow === "admin" && invite.invited_by_account_id !== actorId
        && isWorkspaceRole(invite.role) && ROLE_RANK[invite.role] >= ROLE_RANK.admin) return;
    const res = await tx.prepare(
      // D5: revoking also drops the bound email immediately — the
      // invite is dead, the address has no reason to stay.
      `UPDATE workspace_invites SET revoked_at = ?, bound_email = NULL
       WHERE id = ? AND workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
    ).run(now(), inviteId, workspaceId);
    if (res.changes !== 1) { revoked = false; return; }
    revoked = true;
    await audit(tx, workspaceId, actorId, "invite_revoked", null, null);
  });
  if (revoked === null) return forbidden;
  return revoked ? { ok: true, value: null } : notFound;
}

/** Accept an invite: single-use atomic claim, flat refusal otherwise. */
export async function acceptInvite(accountId: string, accountEmail: string, token: string): Promise<TeamResult<{ workspaceId: string; role: WorkspaceRole }>> {
  if (!teamWorkspacesEnabled()) return disabled;
  if (typeof token !== "string" || !token) return notFound;
  const db = await getDb();
  const invite = row<{ id: string; workspace_id: string; role: string; bound_email: string | null;
    invited_by_account_id: string;
    accepted_at: string | null; revoked_at: string | null; expires_at: string }>(
    await db.prepare("SELECT id, workspace_id, role, bound_email, invited_by_account_id, accepted_at, revoked_at, expires_at FROM workspace_invites WHERE token_hash = ?")
      .get(hashToken(token)));
  if (!invite || !isWorkspaceRole(invite.role)) return notFound;
  // Dead invites (used/revoked/expired) stay flat not-found for
  // everyone, verified or not — no state oracle.
  if (invite.accepted_at || invite.revoked_at || invite.expires_at <= now()) return notFound;
  if (invite.bound_email && invite.bound_email !== accountEmail.trim().toLowerCase()) return notFound;
  // Proof model (activate slice A): possession of the 256-bit
  // single-use token the host handed over themselves (nothing is
  // ever sent automatically), plus — for a bound invite — a
  // signed-in account whose email matches the binding, proves
  // control FOR THIS INVITE. There is deliberately no
  // email_verified gate: password registration has no verification
  // flow and no mail is sent, so that gate made every invite
  // un-acceptable by the very accounts it was built for. Nor does
  // acceptance mark the email verified — the host may hand the
  // link over any channel, so mailbox ownership was not proved.
  // The residual risk is the invite-link model itself: whoever
  // holds a live unbound token (or a bound token plus an account
  // registered under the bound address) can take the seat, which
  // is why tokens are single-use, expiring, revocable, rank-capped
  // and die with their creator's removal/demotion.
  if (await workspaceRole(accountId, invite.workspace_id)) return forbidden;
  let claimed = false;
  let alreadyMember = false;
  await withTransaction(async (tx) => {
    // Stale-power closure (recovery6 Lane B): revocation on
    // creator removal/demotion is sequential defence; this
    // in-tx recheck closes the race (accept concurrent with
    // removal) and any path that forgot to revoke. The creator
    // must STILL hold invite power for this role, or the invite
    // is flat not-found like every other dead invite.
    const creatorNow = await roleInTx(tx, invite.invited_by_account_id, invite.workspace_id);
    if (!canWorkspace(creatorNow, "invite") || !canInviteRole(creatorNow, invite.role)) return;
    // Already-member recheck in-tx: concurrent accepts must not
    // PK-violate into a 500 or consume the second invite.
    if (await roleInTx(tx, accountId, invite.workspace_id)) { alreadyMember = true; return; }
    const res = await tx.prepare(
      `UPDATE workspace_invites SET accepted_at = ?, accepted_by_account_id = ?, bound_email = NULL
       WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
    ).run(now(), accountId, invite.id, now());
    if (res.changes !== 1) return;
    claimed = true;
    await tx.prepare("INSERT INTO workspace_members (workspace_id, account_id, role, joined_at) VALUES (?, ?, ?, ?)")
      .run(invite.workspace_id, accountId, invite.role, now());
    await audit(tx, invite.workspace_id, accountId, "invite_accepted", accountId, null);
  });
  if (alreadyMember) return forbidden;
  if (!claimed) return notFound;
  return { ok: true, value: { workspaceId: invite.workspace_id, role: invite.role } };
}

/**
 * Assign the caller's OWN event to a workspace they OWN (design §3:
 * both sides required; nobody pulls another account's event in).
 * Passing null unassigns (event owner only).
 */
export async function assignEventToWorkspace(accountId: string, eventId: string,
  workspaceId: string | null): Promise<TeamResult<null>> {
  if (!teamWorkspacesEnabled()) return disabled;
  if (eventId === DEMO_EVENT_ID) return { ok: false, reason: "demo" };
  const db = await getDb();
  const event = row<{ owner_account_id: string | null }>(await db.prepare(
    "SELECT owner_account_id FROM events WHERE id = ?").get(eventId));
  if (!event || event.owner_account_id !== accountId) return notFound;
  if (workspaceId !== null && !canWorkspace(await workspaceRole(accountId, workspaceId), "assignEvent")) {
    return notFound;
  }
  let assigned = false;
  await withTransaction(async (tx) => {
    // Both sides re-proved inside the tx: workspace ownership
    // lost after the pre-check (transfer) must not receive the
    // event, and a 0-row update must never report success or
    // write a false audit row.
    if (workspaceId !== null
        && !canWorkspace(await roleInTx(tx, accountId, workspaceId), "assignEvent")) return;
    const res = await tx.prepare(
      "UPDATE events SET workspace_id = ? WHERE id = ? AND owner_account_id = ?",
    ).run(workspaceId, eventId, accountId);
    if (res.changes !== 1) return;
    assigned = true;
    if (workspaceId) await audit(tx, workspaceId, accountId, "event_assigned", null, eventId);
  });
  return assigned ? { ok: true, value: null } : notFound;
}

/** Event ids assigned to a workspace — members only. */
export async function listWorkspaceEventIds(accountId: string, workspaceId: string): Promise<TeamResult<string[]>> {
  if (!teamWorkspacesEnabled()) return disabled;
  if (!(await workspaceRole(accountId, workspaceId))) return notFound;
  const db = await getDb();
  const found = rows<{ id: string }>(await db.prepare(
    "SELECT id FROM events WHERE workspace_id = ? ORDER BY created_at").all(workspaceId));
  return { ok: true, value: found.map((r) => r.id) };
}

export interface WorkspaceEvent { id: string; name: string; date: string }
export interface AssignableEvent extends WorkspaceEvent { workspaceId: string | null }

/** Events assigned to a workspace, with names — members only. */
export async function listWorkspaceEvents(accountId: string, workspaceId: string): Promise<TeamResult<WorkspaceEvent[]>> {
  if (!teamWorkspacesEnabled()) return disabled;
  if (!(await workspaceRole(accountId, workspaceId))) return notFound;
  const db = await getDb();
  const found = rows<{ id: string; name: string; date: string }>(await db.prepare(
    "SELECT id, name, date FROM events WHERE workspace_id = ? ORDER BY date").all(workspaceId));
  return { ok: true, value: found };
}

/** The caller's OWN events (assignable by them) — nobody else's. */
export async function listMyAssignableEvents(accountId: string): Promise<AssignableEvent[]> {
  if (!teamWorkspacesEnabled()) return [];
  const db = await getDb();
  const found = rows<{ id: string; name: string; date: string; workspace_id: string | null }>(
    await db.prepare(
      "SELECT id, name, date, workspace_id FROM events WHERE owner_account_id = ? ORDER BY date",
    ).all(accountId));
  return found.map((r) => ({ id: r.id, name: r.name, date: r.date, workspaceId: r.workspace_id }));
}

export interface SharedEvent extends WorkspaceEvent {
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
}

/**
 * Events shared WITH the caller through their workspaces — the
 * account-home "Shared with you" list (design3 slice 6). Own events
 * are excluded (they are the main list, never "shared"); the SQL
 * joins through the caller's own membership rows, so an outsider's
 * list is empty by construction, not by filtering. Flag off = [].
 * An event in two of the caller's workspaces appears once, with the
 * strongest role (deny-by-default matrix decides what it allows).
 */
export async function listSharedWithMe(accountId: string): Promise<SharedEvent[]> {
  if (!teamWorkspacesEnabled()) return [];
  const db = await getDb();
  const found = rows<{ id: string; name: string; date: string;
    workspace_id: string; workspace_name: string; role: string }>(
    await db.prepare(
      `SELECT e.id, e.name, e.date, w.id AS workspace_id,
              w.name AS workspace_name, m.role
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         JOIN events e ON e.workspace_id = w.id
        WHERE m.account_id = ?
          AND (e.owner_account_id IS NULL OR e.owner_account_id <> ?)
        ORDER BY e.date`,
    ).all(accountId, accountId));
  const rank: Record<WorkspaceRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };
  const byId = new Map<string, SharedEvent>();
  for (const r of found) {
    if (!isWorkspaceRole(r.role)) continue;
    const next: SharedEvent = {
      id: r.id, name: r.name, date: r.date,
      workspaceId: r.workspace_id, workspaceName: r.workspace_name, role: r.role,
    };
    const prev = byId.get(r.id);
    if (!prev || rank[next.role] > rank[prev.role]) byId.set(r.id, next);
  }
  return [...byId.values()];
}

/**
 * Change one member's role (per-member permissions, design3 slice
 * 6). The matrix already said changeRole is owner-only — this is
 * the missing write. Deny-by-default: non-owner actor, unknown
 * target, granting "owner", or touching the owner row all refuse;
 * ownership transfer stays its own future ceremony, never a role
 * edit. The UPDATE is CAS on the role just read, so two concurrent
 * edits cannot both land silently; the audit row rides the same
 * transaction. Access follows the membership row on the next
 * request — there is no cached claim to expire.
 */
export async function changeMemberRole(actorId: string, workspaceId: string,
  targetId: string, role: WorkspaceRole): Promise<TeamResult<{ role: WorkspaceRole }>> {
  if (!teamWorkspacesEnabled()) return disabled;
  if (!isWorkspaceRole(role) || role === "owner") return forbidden;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  if (!canWorkspace(actorRole, "changeRole")) return forbidden;
  const targetRole = await workspaceRole(targetId, workspaceId);
  if (!targetRole) return notFound;
  if (targetRole === "owner") return forbidden;
  if (targetRole === role) return { ok: true, value: { role } };
  let changed = false;
  await withTransaction(async (tx) => {
    // Ex-owner (transferred after the pre-check) must not keep
    // setting roles on stale power.
    if (!canWorkspace(await roleInTx(tx, actorId, workspaceId), "changeRole")) return;
    const res = await tx.prepare(
      `UPDATE workspace_members SET role = ?
        WHERE workspace_id = ? AND account_id = ? AND role = ?`,
    ).run(role, workspaceId, targetId, targetRole);
    if (res.changes !== 1) return;
    changed = true;
    // Downgrade: pending invites the member could no longer create
    // die with the power that minted them (same tx).
    if (ROLE_RANK[role] < ROLE_RANK[targetRole]) {
      const keep = (["admin", "member", "viewer"] as const)
        .filter((r) => canInviteRole(role, r));
      await revokePendingInvitesBy(tx, workspaceId, targetId, keep);
    }
    await audit(tx, workspaceId, actorId, "member_role_changed", targetId, null);
  });
  return changed ? { ok: true, value: { role } } : forbidden;
}

/**
 * Workspace lifecycle (check3 slice C): the permission matrix has
 * always named rename/delete/transfer as owner-only, but no write
 * existed — an owner could neither fix a name, close a workspace,
 * nor hand it over (owner self-removal refuses, so ownership was
 * a trap). These three close that gap behind the same flag.
 * Deny-by-default: non-member = not-found (no existence leak),
 * member without the owner role = forbidden.
 */
export async function renameWorkspace(
  actorId: string, workspaceId: string, rawName: string,
): Promise<TeamResult<WorkspaceSummary>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  if (!canWorkspace(actorRole, "rename")) return forbidden;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || name.length > 80) return { ok: false, reason: "invalid" };
  let renamed = false;
  await withTransaction(async (tx) => {
    if (!canWorkspace(await roleInTx(tx, actorId, workspaceId), "rename")) return;
    const res = await tx.prepare("UPDATE workspaces SET name = ? WHERE id = ?")
      .run(name, workspaceId);
    if (res.changes !== 1) return;
    renamed = true;
    await audit(tx, workspaceId, actorId, "workspace_renamed", null, null);
  });
  return renamed
    ? { ok: true, value: { id: workspaceId, name, role: actorRole } }
    : forbidden;
}

/**
 * Hand ownership to an existing member. The old owner becomes
 * admin in the same transaction (never ownerless, never two
 * owners: both UPDATEs are CAS on the roles just read), and the
 * old owner's pending admin-role invites die with the power that
 * minted them (an admin cannot create those). Transfer to self,
 * to a non-member, or by a non-owner refuses.
 */
export async function transferWorkspaceOwnership(
  actorId: string, workspaceId: string, targetId: string,
): Promise<TeamResult<null>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  if (!canWorkspace(actorRole, "transfer")) return forbidden;
  if (targetId === actorId) return forbidden;
  const targetRole = await workspaceRole(targetId, workspaceId);
  if (!targetRole || targetRole === "owner") return notFound;
  let done = false;
  await withTransaction(async (tx) => {
    const up = await tx.prepare(
      `UPDATE workspace_members SET role = 'owner'
        WHERE workspace_id = ? AND account_id = ? AND role = ?`,
    ).run(workspaceId, targetId, targetRole);
    if (up.changes !== 1) return;
    const down = await tx.prepare(
      `UPDATE workspace_members SET role = 'admin'
        WHERE workspace_id = ? AND account_id = ? AND role = 'owner'`,
    ).run(workspaceId, actorId);
    if (down.changes !== 1) throw new Error("ownership transfer lost its owner row");
    done = true;
    await revokePendingInvitesBy(tx, workspaceId, actorId, ["member", "viewer"]);
    await audit(tx, workspaceId, actorId, "ownership_transferred", targetId, null);
  });
  return done ? { ok: true, value: null } : forbidden;
}

/**
 * Delete a workspace (owner only). Assigned events are NOT
 * deleted: they return to personal (workspace_id = NULL, owner
 * unchanged — exactly the pre-team product). Memberships and
 * invites die with the workspace, so every member's access ends
 * immediately; the audit log is deleted with its workspace (it
 * has no meaning, and no reader, without one).
 */
export async function deleteWorkspace(
  actorId: string, workspaceId: string,
): Promise<TeamResult<null>> {
  if (!teamWorkspacesEnabled()) return disabled;
  const actorRole = await workspaceRole(actorId, workspaceId);
  if (!actorRole) return notFound;
  if (!canWorkspace(actorRole, "delete")) return forbidden;
  let deleted = false;
  await withTransaction(async (tx) => {
    // The destructive case of the stale-power class: an owner who
    // transferred after the pre-check must not delete the new
    // owner's workspace.
    if (!canWorkspace(await roleInTx(tx, actorId, workspaceId), "delete")) return;
    deleted = true;
    await tx.prepare("UPDATE events SET workspace_id = NULL WHERE workspace_id = ?")
      .run(workspaceId);
    await tx.prepare("DELETE FROM workspace_invites WHERE workspace_id = ?")
      .run(workspaceId);
    await tx.prepare("DELETE FROM workspace_members WHERE workspace_id = ?")
      .run(workspaceId);
    await tx.prepare("DELETE FROM workspace_audit_log WHERE workspace_id = ?")
      .run(workspaceId);
    await tx.prepare("DELETE FROM workspaces WHERE id = ?").run(workspaceId);
  });
  return deleted ? { ok: true, value: null } : forbidden;
}
