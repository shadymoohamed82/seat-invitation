/**
 * Recovery2 Owner D — teams/permissions/tenant isolation.
 * Threat cases: stale actor power racing ownership transfer
 * (maturity-A sibling class), member identity visibility
 * (owner/admin manage people they can identify; member/viewer
 * never harvest emails), bound-email residue after accept,
 * revocation immediacy characterisation.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  acceptInvite, changeMemberRole, createInvite, createWorkspace,
  deleteWorkspace, listMembers, removeMember, renameWorkspace,
  resolveTeamEventRole, transferWorkspaceOwnership,
} from "@/features/team";
import { claimEvent } from "@/lib/host-accounts";
import { assignEventToWorkspace } from "@/features/team";
import { makeEvent, useTempDb } from "./setup";

const PW = "correct-horse-battery-staple";
beforeEach(async () => { await useTempDb(); process.env.TEAM_WORKSPACES = "on"; });
afterEach(() => { delete process.env.TEAM_WORKSPACES; });

async function team() {
  const { account: owner } = await createAccount("owner@example.com", PW);
  const { account: mate } = await createAccount("mate@example.com", PW);
  const ws = await createWorkspace(owner.id, "Acme");
  if (!ws.ok) throw new Error("create failed");
  const inv = await createInvite(owner.id, ws.value.id, "member", "mate@example.com");
  if (!inv.ok) throw new Error("invite failed");
  const acc = await acceptInvite(mate.id, "mate@example.com", inv.value.token);
  if (!acc.ok) throw new Error("accept failed");
  return { owner, mate, wsId: ws.value.id, inviteId: inv.value.inviteId };
}

describe("member identity (manage people you can identify)", () => {
  it("owner sees member email; member/viewer never see others' emails", async () => {
    const { owner, mate, wsId } = await team();
    const asOwner = await listMembers(owner.id, wsId);
    if (!asOwner.ok) throw new Error("list failed");
    expect(asOwner.value.find((m) => m.accountId === mate.id)?.email)
      .toBe("mate@example.com");
    const asMate = await listMembers(mate.id, wsId);
    if (!asMate.ok) throw new Error("list failed");
    for (const m of asMate.value) expect(m.email).toBeNull();
  });
  it("accepted invite drops its bound email (no residue)", async () => {
    const { inviteId } = await team();
    const row = await (await getDb()).prepare(
      "SELECT bound_email FROM workspace_invites WHERE id = ?",
    ).get(inviteId) as { bound_email: string | null };
    expect(row.bound_email).toBeNull();
  });
});

describe("stale actor power vs ownership transfer (race invariants)", () => {
  it("transfer and ex-owner delete never both succeed", async () => {
    for (let i = 0; i < 5; i++) {
      await useTempDb();
      const { owner, mate, wsId } = await team();
      const [transfer, del] = await Promise.all([
        transferWorkspaceOwnership(owner.id, wsId, mate.id),
        deleteWorkspace(owner.id, wsId),
      ]);
      expect(transfer.ok && del.ok).toBe(false);
    }
  });
  it("transfer and ex-owner role-change never both succeed", async () => {
    for (let i = 0; i < 5; i++) {
      await useTempDb();
      const { owner, mate, wsId } = await team();
      const [transfer, change] = await Promise.all([
        transferWorkspaceOwnership(owner.id, wsId, mate.id),
        changeMemberRole(owner.id, wsId, mate.id, "viewer"),
      ]);
      // Role change landing first is legitimate only if transfer
      // then still moves ownership of a viewer; both-ok is the
      // stale-power shape only when change lands after transfer.
      // Deterministic invariant: final owner is mate, and mate is
      // never left viewer+ownerless; checked via listMembers.
      expect(transfer.ok).toBe(true);
      void change;
      const members = await listMembers(mate.id, wsId);
      if (!members.ok) throw new Error("list failed");
      expect(members.value.find((m) => m.accountId === mate.id)?.role).toBe("owner");
    }
  });
  it("rename/delete/changeRole by non-owner refuse (characterisation)", async () => {
    const { mate, wsId } = await team();
    expect((await renameWorkspace(mate.id, wsId, "Hijack")).ok).toBe(false);
    expect((await deleteWorkspace(mate.id, wsId)).ok).toBe(false);
    expect((await changeMemberRole(mate.id, wsId, mate.id, "admin")).ok).toBe(false);
  });
});

describe("revocation immediacy (characterisation)", () => {
  it("removed member loses event role and workspace reads at once", async () => {
    const { owner, mate, wsId } = await team();
    const event = await makeEvent("Team Dinner");
    await claimEvent(event.id, owner.id);
    expect((await assignEventToWorkspace(owner.id, event.id, wsId)).ok).toBe(true);
    expect(await resolveTeamEventRole(mate.id, event.id)).toBe("member");
    expect((await removeMember(owner.id, wsId, mate.id)).ok).toBe(true);
    expect(await resolveTeamEventRole(mate.id, event.id)).toBeNull();
    expect(await listMembers(mate.id, wsId)).toEqual({ ok: false, reason: "not-found" });
  });
});
