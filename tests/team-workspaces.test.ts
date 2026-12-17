/**
 * Team workspaces thin slice (slice 3): deny-by-default matrix,
 * flag-off refusal, cross-account IDOR denial, invite lifecycle.
 * Scratch DB only (tests/setup.ts migrates 000–035).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import {
  acceptInvite, assignEventToWorkspace, canInviteRole, canTeamEvent,
  createInvite, createWorkspace, listMembers, listMyWorkspaces,
  listWorkspaceEventIds, removeMember, resolveTeamEventRole, revokeInvite,
} from "@/features/team";
import { makeEvent, useTempDb } from "./setup";

const PW = "correct-horse-battery-staple";
beforeEach(async () => { await useTempDb(); });
afterEach(() => { delete process.env.TEAM_WORKSPACES; });
const on = () => { process.env.TEAM_WORKSPACES = "on"; };

describe("permission matrix (pure, deny-by-default)", () => {
  it("owner-only credential/destructive/audit actions", () => {
    for (const a of ["deleteEvent", "manageDeputy", "regenerateSecret", "viewAudit", "doorPin", "recovery"] as const) {
      expect(canTeamEvent("owner", a)).toBe(true);
      for (const r of ["admin", "member", "viewer"]) expect(canTeamEvent(r, a)).toBe(false);
    }
  });
  it("member manages but cannot configure; viewer reads only", () => {
    expect(canTeamEvent("member", "manage")).toBe(true);
    expect(canTeamEvent("member", "settings")).toBe(false);
    expect(canTeamEvent("member", "ai")).toBe(false);
    expect(canTeamEvent("viewer", "view")).toBe(true);
    expect(canTeamEvent("viewer", "manage")).toBe(false);
    expect(canTeamEvent("admin", "ai")).toBe(true);
  });
  it("unknown role/action denied; invite role strictly below inviter", () => {
    expect(canTeamEvent("superuser", "view")).toBe(false);
    expect(canTeamEvent(null, "view")).toBe(false);
    expect(canInviteRole("owner", "admin")).toBe(true);
    expect(canInviteRole("admin", "admin")).toBe(false);
    expect(canInviteRole("admin", "member")).toBe(true);
    expect(canInviteRole("owner", "owner")).toBe(false);
    expect(canInviteRole("member", "viewer")).toBe(false);
  });
});

describe("explicit rollback (TEAM_WORKSPACES=off)", () => {
  it("every team function refuses and lists are empty", async () => {
    process.env.TEAM_WORKSPACES = "off";
    const { account } = await createAccount("off@example.com", PW);
    expect(await createWorkspace(account.id, "Acme")).toEqual({ ok: false, reason: "disabled" });
    expect(await listMyWorkspaces(account.id)).toEqual([]);
    expect(await resolveTeamEventRole(account.id, "any-event")).toBeNull();
    process.env.TEAM_WORKSPACES = "0"; // every rollback spelling refuses
    expect(await createWorkspace(account.id, "Acme")).toEqual({ ok: false, reason: "disabled" });
  });
});

describe("workspace + invite + assignment (flag on, scratch DB)", () => {
  it("happy path: create, invite member, assign own event, role resolves", async () => {
    on();
    const { account: owner } = await createAccount("owner@example.com", PW);
    const { account: mate } = await createAccount("mate@example.com", PW);
    const ws = await createWorkspace(owner.id, "Acme Events");
    if (!ws.ok) throw new Error("create failed");
    const inv = await createInvite(owner.id, ws.value.id, "member", "mate@example.com");
    if (!inv.ok) throw new Error("invite failed");
    // Token is stored hashed, never raw.
    const db = await getDb();
    const stored = await db.prepare("SELECT token_hash FROM workspace_invites WHERE id = ?").get(inv.value.inviteId) as { token_hash: string };
    expect(stored.token_hash).not.toContain(inv.value.token);
    await (await getDb()).prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(mate.id);
    const accepted = await acceptInvite(mate.id, "mate@example.com", inv.value.token);
    expect(accepted).toEqual({ ok: true, value: { workspaceId: ws.value.id, role: "member" } });
    const event = await makeEvent("Team Dinner");
    await claimEvent(event.id, owner.id);
    expect(await resolveTeamEventRole(mate.id, event.id)).toBeNull(); // unassigned = personal
    expect((await assignEventToWorkspace(owner.id, event.id, ws.value.id)).ok).toBe(true);
    expect(await resolveTeamEventRole(mate.id, event.id)).toBe("member");
    expect(await listWorkspaceEventIds(mate.id, ws.value.id)).toEqual({ ok: true, value: [event.id] });
  });

  it("cross-account IDOR attempts all fail without existence leak", async () => {
    on();
    const { account: owner } = await createAccount("a@example.com", PW);
    const { account: outsider } = await createAccount("b@example.com", PW);
    const ws = await createWorkspace(owner.id, "Acme");
    if (!ws.ok) throw new Error("create failed");
    const event = await makeEvent("Private Dinner");
    await claimEvent(event.id, owner.id);
    await assignEventToWorkspace(owner.id, event.id, ws.value.id);
    expect(await listMyWorkspaces(outsider.id)).toEqual([]);
    expect(await listMembers(outsider.id, ws.value.id)).toEqual({ ok: false, reason: "not-found" });
    expect(await listWorkspaceEventIds(outsider.id, ws.value.id)).toEqual({ ok: false, reason: "not-found" });
    expect(await resolveTeamEventRole(outsider.id, event.id)).toBeNull();
    expect(await createInvite(outsider.id, ws.value.id, "viewer", null)).toEqual({ ok: false, reason: "not-found" });
    expect(await removeMember(outsider.id, ws.value.id, owner.id)).toEqual({ ok: false, reason: "not-found" });
    // Outsider cannot pull owner's event into outsider's own workspace.
    const theirs = await createWorkspace(outsider.id, "Theirs");
    if (!theirs.ok) throw new Error("create failed");
    expect(await assignEventToWorkspace(outsider.id, event.id, theirs.value.id))
      .toEqual({ ok: false, reason: "not-found" });
    // Owner cannot assign into a workspace they do not own.
    expect(await assignEventToWorkspace(owner.id, event.id, theirs.value.id))
      .toEqual({ ok: false, reason: "not-found" });
    // Demo never assignable / never team-resolved.
    expect(await assignEventToWorkspace(owner.id, "demo-meridian-labs-annual-dinner", ws.value.id))
      .toEqual({ ok: false, reason: "demo" });
    expect(await resolveTeamEventRole(owner.id, "demo-meridian-labs-annual-dinner")).toBeNull();
  });

  it("invite is single-use, revocable, expiring, email-bound, role-capped", async () => {
    on();
    const { account: owner } = await createAccount("o@example.com", PW);
    const { account: mate } = await createAccount("m@example.com", PW);
    const { account: third } = await createAccount("t@example.com", PW);
    const ws = await createWorkspace(owner.id, "Acme");
    if (!ws.ok) throw new Error("create failed");
    const inv = await createInvite(owner.id, ws.value.id, "admin", "m@example.com");
    if (!inv.ok) throw new Error("invite failed");
    // Wrong bound email: flat refusal, invite not consumed.
    expect(await acceptInvite(third.id, "t@example.com", inv.value.token)).toEqual({ ok: false, reason: "not-found" });
    await (await getDb()).prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(mate.id);
    expect((await acceptInvite(mate.id, "m@example.com", inv.value.token)).ok).toBe(true);
    // Replay by a third account fails (single-use).
    expect(await acceptInvite(third.id, "t@example.com", inv.value.token)).toEqual({ ok: false, reason: "not-found" });
    // Admin cannot invite another admin; can invite member, then revoke kills it.
    expect(await createInvite(mate.id, ws.value.id, "admin", null)).toEqual({ ok: false, reason: "forbidden" });
    const inv2 = await createInvite(mate.id, ws.value.id, "member", null);
    if (!inv2.ok) throw new Error("invite2 failed");
    expect((await revokeInvite(owner.id, ws.value.id, inv2.value.inviteId)).ok).toBe(true);
    expect(await acceptInvite(third.id, "t@example.com", inv2.value.token)).toEqual({ ok: false, reason: "not-found" });
    // Expired invite refuses.
    const inv3 = await createInvite(owner.id, ws.value.id, "viewer", null);
    if (!inv3.ok) throw new Error("invite3 failed");
    const db = await getDb();
    await db.prepare("UPDATE workspace_invites SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(inv3.value.inviteId);
    expect(await acceptInvite(third.id, "t@example.com", inv3.value.token)).toEqual({ ok: false, reason: "not-found" });
    // Admin cannot remove owner; owner can remove admin; access ends at once.
    expect(await removeMember(mate.id, ws.value.id, owner.id)).toEqual({ ok: false, reason: "forbidden" });
    expect((await removeMember(owner.id, ws.value.id, mate.id)).ok).toBe(true);
    expect(await listMembers(mate.id, ws.value.id)).toEqual({ ok: false, reason: "not-found" });
  });
});
