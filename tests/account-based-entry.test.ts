/**
 * Design3 slice 6 — account-based organizer entry (Shady 2026-12-14
 * 19:19 EET): one account per organizer, login → all own events;
 * team members are independent accounts with per-member permissions;
 * the host secret link is legacy/recovery only.
 *
 * Pinned here (scratch DB only):
 * - a pasted legacy host link parses to {eventId, secret} and
 *   nothing else does (guest links, secret-less links, junk);
 * - claiming is CAS: two accounts racing one unowned event → one
 *   winner, one owned_by_other, exactly one audit row;
 * - "shared with you" lists only workspace events the caller does
 *   not own, with their role — outsiders and flag-off see nothing;
 * - per-member role change is owner-only, never grants owner,
 *   never touches the owner row, audited; everyone else denied.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { parseHostLink } from "@/lib/shared/host-link-parse";
import {
  acceptInvite, assignEventToWorkspace, changeMemberRole, createInvite,
  createWorkspace, listSharedWithMe, resolveTeamEventRole,
} from "@/features/team";
import { makeEvent, useTempDb } from "./setup";

const PW = "correct-horse-battery-staple";
beforeEach(async () => { await useTempDb(); });
afterEach(() => { delete process.env.TEAM_WORKSPACES; });
const on = () => { process.env.TEAM_WORKSPACES = "on"; };

describe("legacy host-link parser (paste-to-claim)", () => {
  it("accepts full and relative host links, secret from ?host= only", () => {
    expect(parseHostLink("https://seat-invitation.vercel.app/events/abc-123?host=s3cret-token"))
      .toEqual({ eventId: "abc-123", secret: "s3cret-token" });
    expect(parseHostLink("/events/abc-123?lang=ar&host=s3cret-token"))
      .toEqual({ eventId: "abc-123", secret: "s3cret-token" });
    expect(parseHostLink("  https://x.example/events/abc-123/?host=s3cret-token#top "))
      .toEqual({ eventId: "abc-123", secret: "s3cret-token" });
  });
  it("rejects guest links, secret-less links and junk", () => {
    for (const bad of [
      "https://x.example/invite/guest-token-123",
      "https://x.example/events/abc-123",
      "https://x.example/events/abc-123?host=",
      "https://x.example/events/abc-123/settings?host=s3cret",
      "javascript:alert(1)",
      "not a link",
      "",
      "https://x.example/events/?host=s3cret",
      "https://x.example/door?event=abc-123",
    ]) expect(parseHostLink(bad)).toBeNull();
  });
});

describe("claim CAS + audit (legacy migration)", () => {
  it("two accounts racing one unowned event: one winner, one audit row", async () => {
    const { account: a } = await createAccount("a@example.com", PW);
    const { account: b } = await createAccount("b@example.com", PW);
    const event = await makeEvent("Legacy Dinner");
    const [ra, rb] = await Promise.all([
      claimEvent(event.id, a.id), claimEvent(event.id, b.id),
    ]);
    const outcomes = [ra.outcome, rb.outcome].sort();
    expect(outcomes).toEqual(["claimed", "owned_by_other"]);
    const db = await getDb();
    const audits = await db.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE event_id = ? AND action = 'event_claimed'",
    ).get(event.id) as { n: number };
    expect(Number(audits.n)).toBe(1);
    // Re-claim by the winner is idempotent, still one audit row.
    const winner = ra.outcome === "claimed" ? a : b;
    expect((await claimEvent(event.id, winner.id)).outcome).toBe("already_mine");
    const again = await db.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE event_id = ? AND action = 'event_claimed'",
    ).get(event.id) as { n: number };
    expect(Number(again.n)).toBe(1);
  });
});

async function teamFixture() {
  on();
  const { account: owner } = await createAccount("owner@example.com", PW);
  const { account: mate } = await createAccount("mate@example.com", PW);
  const { account: outsider } = await createAccount("out@example.com", PW);
  const ws = await createWorkspace(owner.id, "Acme Events");
  if (!ws.ok) throw new Error("ws failed");
  const inv = await createInvite(owner.id, ws.value.id, "viewer", "mate@example.com");
  if (!inv.ok) throw new Error("invite failed");
  await (await getDb()).prepare(
    "UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(mate.id);
  await acceptInvite(mate.id, "mate@example.com", inv.value.token);
  const event = await makeEvent("Shared Dinner");
  await claimEvent(event.id, owner.id);
  await assignEventToWorkspace(owner.id, event.id, ws.value.id);
  return { owner, mate, outsider, wsId: ws.value.id, event };
}

describe("shared-with-you list (account home)", () => {
  it("member sees the shared event with role; owner/outsider do not", async () => {
    const { owner, mate, outsider, event } = await teamFixture();
    const shared = await listSharedWithMe(mate.id);
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({ id: event.id, role: "viewer" });
    expect(await listSharedWithMe(owner.id)).toEqual([]); // own ≠ shared
    expect(await listSharedWithMe(outsider.id)).toEqual([]); // IDOR: nothing
  });
  it("explicit rollback: empty even for a real member", async () => {
    const { mate } = await teamFixture();
    process.env.TEAM_WORKSPACES = "off";
    expect(await listSharedWithMe(mate.id)).toEqual([]);
  });
});

describe("per-member role change (deny-by-default)", () => {
  it("owner promotes viewer→member; access follows immediately; audited", async () => {
    const { owner, mate, wsId, event } = await teamFixture();
    expect(await resolveTeamEventRole(mate.id, event.id)).toBe("viewer");
    const res = await changeMemberRole(owner.id, wsId, mate.id, "member");
    expect(res.ok).toBe(true);
    expect(await resolveTeamEventRole(mate.id, event.id)).toBe("member");
    const db = await getDb();
    const audits = await db.prepare(
      "SELECT COUNT(*) AS n FROM workspace_audit_log WHERE workspace_id = ? AND action = 'member_role_changed'",
    ).get(wsId) as { n: number };
    expect(Number(audits.n)).toBe(1);
  });
  it("nobody else can change roles; owner is untouchable; no owner grant", async () => {
    const { owner, mate, outsider, wsId } = await teamFixture();
    // Member self-promotion, outsider, promoting TO owner, demoting owner.
    expect((await changeMemberRole(mate.id, wsId, mate.id, "admin")).ok).toBe(false);
    expect((await changeMemberRole(outsider.id, wsId, mate.id, "admin")).ok).toBe(false);
    expect((await changeMemberRole(owner.id, wsId, mate.id, "owner")).ok).toBe(false);
    expect((await changeMemberRole(owner.id, wsId, owner.id, "viewer")).ok).toBe(false);
    expect((await changeMemberRole(owner.id, wsId, outsider.id, "member")).ok).toBe(false);
    process.env.TEAM_WORKSPACES = "off";
    expect(await changeMemberRole(owner.id, wsId, mate.id, "member"))
      .toEqual({ ok: false, reason: "disabled" });
  });
});

import { executeEventCreation } from "@/features/events";
import { verifyHostSecret } from "@/lib/host-auth";
import { resolveEventCaller } from "@/lib/auth-middleware";
import { NextRequest } from "next/server";

describe("account authority (ORGANIZER_ACCOUNT_AUTHORITY)", () => {
  afterEach(() => { delete process.env.ORGANIZER_ACCOUNT_AUTHORITY; });
  const input = { name: "Authority Dinner", date: "2027-05-01T19:00:00" } as never;

  it("flag on: account creation issues NO secret/recovery, born owned", async () => {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "on";
    const { account } = await createAccount("born@example.com", PW);
    const created = await executeEventCreation(input, { saveAccount: account });
    expect(created.hostSecret).toBeNull();
    expect(created.recoveryCode).toBeNull();
    expect(created.claimed).toBe(true);
    const db = await getDb();
    const rowDb = await db.prepare(
      "SELECT owner_account_id, host_secret_hash, recovery_hash FROM events WHERE id = ?",
    ).get(created.event.id) as Record<string, unknown>;
    expect(rowDb.owner_account_id).toBe(account.id);
    expect(rowDb.host_secret_hash).toBeNull();
    expect(rowDb.recovery_hash).toBeNull();
  });

  it("explicit rollback: creation still issues the legacy secret", async () => {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const { account } = await createAccount("legacy@example.com", PW);
    const created = await executeEventCreation(input, { saveAccount: account });
    expect(typeof created.hostSecret).toBe("string");
    expect(created.claimed).toBe(true);
  });

  it("claim-then-retire: legacy secret proves once, then dies", async () => {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const legacy = await executeEventCreation(input, { saveAccount: null });
    const secret = legacy.hostSecret as string;
    expect(await verifyHostSecret(legacy.event.id, secret)).toBe(true);
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "on";
    const { account } = await createAccount("claimer@example.com", PW);
    expect((await claimEvent(legacy.event.id, account.id)).outcome).toBe("claimed");
    expect(await verifyHostSecret(legacy.event.id, secret)).toBe(false);
    const db = await getDb();
    const audits = await db.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE event_id = ? AND action = 'host_secret_retired'",
    ).get(legacy.event.id) as { n: number };
    expect(Number(audits.n)).toBe(1);
    // Secret caller is nobody now; unowned legacy still resolves.
    const req = new NextRequest(
      `https://x.example/api/events/${legacy.event.id}?host=${encodeURIComponent(secret)}`);
    expect((await resolveEventCaller(req, legacy.event.id)).role).toBeNull();
  });

  it("flag on: unowned legacy secret still resolves until claimed", async () => {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const legacy = await executeEventCreation(input, { saveAccount: null });
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "on";
    const req = new NextRequest(
      `https://x.example/api/events/${legacy.event.id}?host=${encodeURIComponent(legacy.hostSecret as string)}`);
    const caller = await resolveEventCaller(req, legacy.event.id);
    expect(caller.role).toBe("host");
    expect(caller.via).toBe("secret");
  });
});
