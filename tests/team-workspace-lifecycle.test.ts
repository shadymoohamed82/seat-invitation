/**
 * Workspace lifecycle (check3 slice C): rename / transfer / delete
 * — owner-only writes the permission matrix always named but no
 * code implemented. Flag OFF = disabled/404 (today's product);
 * flag on (scratch DB): deny-by-default, events survive deletion
 * as personal, transfer never leaves zero/two owners and kills
 * the old owner's admin-role pending invites.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import {
  acceptInvite, assignEventToWorkspace, createInvite, createWorkspace,
  deleteWorkspace, listMembers, listMyWorkspaces, removeMember,
  renameWorkspace, resolveTeamEventRole, transferWorkspaceOwnership,
  workspaceRole,
} from "@/features/team";
import {
  DELETE as deleteWsRoute, PATCH as patchWsRoute,
} from "@/app/api/team/workspaces/[id]/route";
import { makeEvent, useTempDb } from "./setup";

const PW = "correct-horse-battery-staple";
beforeEach(async () => { await useTempDb(); });
afterEach(() => { delete process.env.TEAM_WORKSPACES; });
const on = () => { process.env.TEAM_WORKSPACES = "on"; };

async function verified(email: string) {
  const { account } = await createAccount(email, PW);
  await (await getDb()).prepare(
    "UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(account.id);
  return account;
}
async function join(ownerId: string, wsId: string, mate: { id: string }, email: string, role: "admin" | "member") {
  const inv = await createInvite(ownerId, wsId, role, email);
  if (!inv.ok) throw new Error("invite failed");
  const accepted = await acceptInvite(mate.id, email, inv.value.token);
  if (!accepted.ok) throw new Error("accept failed");
}

describe("explicit rollback (TEAM_WORKSPACES=off)", () => {
  it("lifecycle functions refuse and routes answer 404", async () => {
    process.env.TEAM_WORKSPACES = "off";
    const owner = await verified("off@example.com");
    expect(await renameWorkspace(owner.id, "ws", "New"))
      .toEqual({ ok: false, reason: "disabled" });
    expect(await transferWorkspaceOwnership(owner.id, "ws", "x"))
      .toEqual({ ok: false, reason: "disabled" });
    expect(await deleteWorkspace(owner.id, "ws"))
      .toEqual({ ok: false, reason: "disabled" });
    const params = { params: Promise.resolve({ id: "ws" }) };
    const patch = await patchWsRoute(new NextRequest(
      "http://x/api/team/workspaces/ws",
      { method: "PATCH", body: JSON.stringify({ name: "New" }),
        headers: { "Content-Type": "application/json" } }), params);
    expect(patch.status).toBe(404);
    const del = await deleteWsRoute(new NextRequest(
      "http://x/api/team/workspaces/ws", { method: "DELETE" }), params);
    expect(del.status).toBe(404);
  });
});

describe("rename / transfer / delete (flag on, scratch DB)", () => {
  it("rename is owner-only; outsider gets not-found, admin forbidden", async () => {
    on();
    const owner = await verified("o@example.com");
    const admin = await verified("a@example.com");
    const outsider = await verified("x@example.com");
    const ws = await createWorkspace(owner.id, "Acme");
    if (!ws.ok) throw new Error("create failed");
    await join(owner.id, ws.value.id, admin, "a@example.com", "admin");
    expect(await renameWorkspace(outsider.id, ws.value.id, "Hijack"))
      .toEqual({ ok: false, reason: "not-found" });
    expect(await renameWorkspace(admin.id, ws.value.id, "Hijack"))
      .toEqual({ ok: false, reason: "forbidden" });
    expect(await renameWorkspace(owner.id, ws.value.id, "   "))
      .toEqual({ ok: false, reason: "invalid" });
    expect(await renameWorkspace(owner.id, ws.value.id, "  Acme Events  "))
      .toEqual({ ok: true, value: { id: ws.value.id, name: "Acme Events", role: "owner" } });
    expect((await listMyWorkspaces(admin.id))[0]?.name).toBe("Acme Events");
  });

  it("transfer: one owner throughout, old owner admin, their admin invites die, then they may leave", async () => {
    on();
    const owner = await verified("o2@example.com");
    const mate = await verified("m2@example.com");
    const outsider = await verified("x2@example.com");
    const ws = await createWorkspace(owner.id, "Acme");
    if (!ws.ok) throw new Error("create failed");
    await join(owner.id, ws.value.id, mate, "m2@example.com", "member");
    // Pending admin-role invite minted by the current owner.
    const pending = await createInvite(owner.id, ws.value.id, "admin", null);
    if (!pending.ok) throw new Error("invite failed");
    expect(await transferWorkspaceOwnership(mate.id, ws.value.id, mate.id))
      .toEqual({ ok: false, reason: "forbidden" });
    expect(await transferWorkspaceOwnership(owner.id, ws.value.id, outsider.id))
      .toEqual({ ok: false, reason: "not-found" });
    expect(await transferWorkspaceOwnership(owner.id, ws.value.id, owner.id))
      .toEqual({ ok: false, reason: "forbidden" });
    expect((await transferWorkspaceOwnership(owner.id, ws.value.id, mate.id)).ok).toBe(true);
    expect(await workspaceRole(mate.id, ws.value.id)).toBe("owner");
    expect(await workspaceRole(owner.id, ws.value.id)).toBe("admin");
    // The demoted owner's admin invite is dead (flat not-found).
    expect(await acceptInvite(outsider.id, "x2@example.com", pending.value.token))
      .toEqual({ ok: false, reason: "not-found" });
    // No longer trapped: the old owner may leave.
    expect((await removeMember(owner.id, ws.value.id, owner.id)).ok).toBe(true);
    expect(await workspaceRole(owner.id, ws.value.id)).toBeNull();
  });

  it("delete: owner-only, events return to personal, access ends at once", async () => {
    on();
    const owner = await verified("o3@example.com");
    const mate = await verified("m3@example.com");
    const outsider = await verified("x3@example.com");
    const ws = await createWorkspace(owner.id, "Acme");
    if (!ws.ok) throw new Error("create failed");
    await join(owner.id, ws.value.id, mate, "m3@example.com", "member");
    const event = await makeEvent("Team Dinner");
    await claimEvent(event.id, owner.id);
    expect((await assignEventToWorkspace(owner.id, event.id, ws.value.id)).ok).toBe(true);
    expect(await resolveTeamEventRole(mate.id, event.id)).toBe("member");
    expect(await deleteWorkspace(outsider.id, ws.value.id))
      .toEqual({ ok: false, reason: "not-found" });
    expect(await deleteWorkspace(mate.id, ws.value.id))
      .toEqual({ ok: false, reason: "forbidden" });
    expect((await deleteWorkspace(owner.id, ws.value.id)).ok).toBe(true);
    expect(await listMyWorkspaces(owner.id)).toEqual([]);
    expect(await listMembers(mate.id, ws.value.id))
      .toEqual({ ok: false, reason: "not-found" });
    expect(await resolveTeamEventRole(mate.id, event.id)).toBeNull();
    const db = await getDb();
    const row = await db.prepare(
      "SELECT workspace_id, owner_account_id FROM events WHERE id = ?")
      .get(event.id) as { workspace_id: string | null; owner_account_id: string };
    expect(row.workspace_id).toBeNull();
    expect(row.owner_account_id).toBe(owner.id);
  });
});
