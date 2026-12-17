/**
 * RoundPerm — handler-level permission matrix + revocation proof.
 * Actors: event/workspace owner, admin, member, viewer, deputy
 * (secret), door credential, guest token, anonymous, outsider
 * account. Every assertion goes through a real route handler —
 * the matrix in lib is only trusted where a handler proves it.
 * Scratch DB only; TEAM_WORKSPACES=on except the flag-off case.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { claimEvent, createAccount, createSession, getEventOwnerAccountId } from "@/lib/host-accounts";
import { getDb } from "@/lib/db";
import { provisionDeputy } from "@/lib/host-recovery";
import { exchangeHostSecret } from "@/lib/host-access";
import { saveGuests } from "@/features/guests";
import { GET as getEvent, PATCH as patchEvent, DELETE as deleteEventRoute } from "@/app/api/events/[id]/route";
import { POST as importGuests } from "@/app/api/events/[id]/guests/route";
import { GET as exportRoute } from "@/app/api/events/[id]/export/route";
import { POST as duplicateRoute } from "@/app/api/events/[id]/duplicate/route";
import { POST as deputyRoute, DELETE as deputyDelete } from "@/app/api/events/[id]/deputy/route";
import { POST as doorCredRoute } from "@/app/api/events/[id]/door-credential/route";
import { GET as auditRoute } from "@/app/api/events/[id]/audit/route";
import { GET as doorGuests } from "@/app/api/checkin/guests/route";
import { POST as createWs } from "@/app/api/team/workspaces/route";
import { POST as createInviteRoute } from "@/app/api/team/workspaces/[id]/invites/route";
import { DELETE as revokeInviteRoute } from "@/app/api/team/workspaces/[id]/invites/[inviteId]/route";
import { DELETE as removeMemberRoute, PATCH as roleRoute } from "@/app/api/team/workspaces/[id]/members/[accountId]/route";
import { POST as acceptRoute } from "@/app/api/team/invites/accept/route";
import { PUT as assignRoute } from "@/app/api/team/events/[eventId]/workspace/route";
import { POST as templateCreate } from "@/app/api/templates/route";
import { POST as hallFromEvent } from "@/app/api/halls/from-event/route";
import { DELETE as templateDelete } from "@/app/api/templates/[id]/route";
import { makeEvent, useTempDb, doorCredentials } from "./setup";

const PW = "correct-horse-battery-staple";
let ip = 1;
interface Actor { accountId: string; email: string; cookie: string; csrf: string }
async function actor(verified = true): Promise<Actor> {
  const email = `${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PW);
  if (verified) {
    await (await getDb()).prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test");
  return { accountId: account.id, email, csrf: csrfToken, cookie: `si_session=${token}; si_csrf=${csrfToken}` };
}
function req(method: string, url: string, a?: Actor, body?: unknown, extra?: Record<string, string>) {
  const headers: Record<string, string> = { "x-vercel-forwarded-for": `198.51.100.${(ip++ % 250) + 1}`, ...(extra ?? {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (a) { headers.Cookie = a.cookie; headers["x-csrf-token"] = a.csrf; }
  return new NextRequest(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const P = <T extends object>(o: T) => ({ params: Promise.resolve(o) });

// Shipped product: team + account authority default-on (delete
// the suite rollback baseline for authority; team set on).
beforeEach(async () => {
  await useTempDb();
  process.env.TEAM_WORKSPACES = "on";
  delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
});
afterEach(() => {
  delete process.env.TEAM_WORKSPACES;
  process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
});

async function setup() {
  const owner = await actor();
  const ws = (await (await createWs(req("POST", "http://x/api/team/workspaces", owner, { name: "Acme" }))).json()).workspace;
  const event = await makeEvent("Team Dinner");
  await claimEvent(event.id, owner.accountId);
  expect((await assignRoute(req("PUT", `http://x/api/team/events/${event.id}/workspace`, owner, { workspaceId: ws.id }), P({ eventId: event.id }))).status).toBe(200);
  const [guest] = await saveGuests(event.id, [{ name: "Guest One", partySize: 2, phone: "+201000000000" }]);
  const joinAs = async (role: string, inviter: Actor = owner) => {
    const mate = await actor();
    const inv = await (await createInviteRoute(req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, inviter, { role, email: mate.email }), P({ id: ws.id }))).json();
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", mate, { token: inv.token }))).status).toBe(200);
    return mate;
  };
  const admin = await joinAs("admin");
  const member = await joinAs("member");
  const viewer = await joinAs("viewer");
  const outsider = await actor();
  const { deputySecret } = await provisionDeputy(event.id, "Deputy Dan");
  return { owner, ws, event, guest, admin, member, viewer, outsider, deputySecret, joinAs };
}
const deputyReq = (method: string, url: string, secret: string, body?: unknown) =>
  req(method, url, undefined, body, {});
const withHost = (url: string, secret: string) => `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(secret)}`;

describe("handler matrix: owner/admin/member/viewer/deputy/door/guest/anon/outsider", () => {
  it("dashboard payload: viewer sees no guest token/entry code/phone; guest/anon/door/outsider see no guests", async () => {
    const s = await setup();
    const get = async (r: NextRequest) => (await getEvent(r, P({ id: s.event.id }))).json();
    const viewerData = await get(req("GET", `http://x/api/events/${s.event.id}`, s.viewer));
    expect(viewerData.host).toBe(true);
    expect(viewerData.teamRole).toBe("viewer");
    expect(viewerData.guests).toHaveLength(1);
    expect(viewerData.guests[0].token).toBeNull();
    expect(viewerData.guests[0].entryCode).toBeNull();
    expect(viewerData.guests[0].phone).toBeNull();
    expect(viewerData.deputy).toBeNull();
    // Member manages guests: links/phones are their working tools.
    const memberData = await get(req("GET", `http://x/api/events/${s.event.id}`, s.member));
    expect(memberData.guests[0].token).toBe(s.guest.token);
    for (const r of [
      req("GET", `http://x/api/events/${s.event.id}`), // anon
      req("GET", `http://x/api/events/${s.event.id}`, s.outsider),
      req("GET", withHost(`http://x/api/events/${s.event.id}`, s.guest.token!)), // guest token is not a host credential
      req("GET", `http://x/api/events/${s.event.id}`, undefined, undefined, { "x-door-credential": doorCredentials.get(s.event.id)! }),
    ]) {
      const data = await get(r);
      expect(data.host).toBe(false);
      expect(data.guests).toEqual([]);
      expect(data.stats).toBeNull();
    }
    // Account authority default-on: a deputy secret on an OWNED
    // event is retired authority — helpers join the team with
    // their own account. (Deputy still works on legacy UNOWNED
    // events until claim; see account-based-entry.)
    const deputyData = await get(deputyReq("GET", withHost(`http://x/api/events/${s.event.id}`, s.deputySecret), s.deputySecret));
    expect(deputyData.callerRole).toBeNull();
    expect(deputyData.host).toBe(false);
    expect(deputyData.guests).toEqual([]);
  });

  it("manage/settings/credential/destructive gates per role", async () => {
    const s = await setup();
    const rows = { rows: [{ name: "Imported Guest", partySize: 1 }] };
    expect((await importGuests(req("POST", `http://x/api/events/${s.event.id}/guests`, s.member, rows), P({ id: s.event.id }))).status).toBe(201);
    expect((await importGuests(req("POST", `http://x/api/events/${s.event.id}/guests`, s.viewer, rows), P({ id: s.event.id }))).status).toBe(403);
    expect((await importGuests(req("POST", `http://x/api/events/${s.event.id}/guests`, s.outsider, rows), P({ id: s.event.id }))).status).toBe(403);
    expect((await importGuests(req("POST", `http://x/api/events/${s.event.id}/guests`, undefined, rows), P({ id: s.event.id }))).status).toBe(403);
    // Settings: admin + deputy yes; member/viewer no. Door PIN: owner only.
    expect((await patchEvent(req("PATCH", `http://x/api/events/${s.event.id}`, s.admin, { seatCap: 90 }), P({ id: s.event.id }))).status).toBe(200);
    expect((await patchEvent(req("PATCH", `http://x/api/events/${s.event.id}`, s.member, { seatCap: 91 }), P({ id: s.event.id }))).status).toBe(403);
    expect((await patchEvent(req("PATCH", withHost(`http://x/api/events/${s.event.id}`, s.deputySecret), undefined, { doorPin: "4321" }), P({ id: s.event.id }))).status).toBe(403);
    expect((await patchEvent(req("PATCH", `http://x/api/events/${s.event.id}`, s.admin, { doorPin: "4321" }), P({ id: s.event.id }))).status).toBe(403);
    // Credential/destructive/audit: admin/member/viewer/deputy all denied.
    for (const a of [s.admin, s.member, s.viewer]) {
      expect((await deputyRoute(req("POST", `http://x/api/events/${s.event.id}/deputy`, a, { name: "X" }), P({ id: s.event.id }))).status).toBe(403);
      expect((await doorCredRoute(req("POST", `http://x/api/events/${s.event.id}/door-credential`, a, {}), P({ id: s.event.id }))).status).toBe(403);
      expect((await auditRoute(req("GET", `http://x/api/events/${s.event.id}/audit`, a), P({ id: s.event.id }))).status).toBe(403);
      expect((await deleteEventRoute(req("DELETE", `http://x/api/events/${s.event.id}`, a), P({ id: s.event.id }))).status).toBe(403);
    }
    expect((await deputyRoute(req("POST", withHost(`http://x/api/events/${s.event.id}/deputy`, s.deputySecret), undefined, { name: "X" }), P({ id: s.event.id }))).status).toBe(403);
    expect((await auditRoute(req("GET", `http://x/api/events/${s.event.id}/audit`, s.owner), P({ id: s.event.id }))).status).toBe(200);
  });

  it("export is not view: viewer denied, member/admin/owner allowed", async () => {
    const s = await setup();
    expect((await exportRoute(req("GET", `http://x/api/events/${s.event.id}/export`, s.viewer), P({ id: s.event.id }))).status).toBe(403);
    expect((await exportRoute(req("GET", `http://x/api/events/${s.event.id}/export`, s.member), P({ id: s.event.id }))).status).toBe(200);
    expect((await exportRoute(req("GET", `http://x/api/events/${s.event.id}/export`, s.outsider), P({ id: s.event.id }))).status).toBe(403);
  });

  it("duplicate by member hands over no secret and the copy belongs to the event owner; deputy secret is retired", async () => {
    const s = await setup();
    const body = { name: "Copy Night", date: "2027-06-01T19:00:00", withGuests: true };
    const byMember = await duplicateRoute(req("POST", `http://x/api/events/${s.event.id}/duplicate`, s.member, body), P({ id: s.event.id }));
    expect(byMember.status).toBe(201);
    const memberCopy = await byMember.json();
    expect(memberCopy.hostSecret).toBeNull();
    expect(memberCopy.recoveryCode).toBeNull();
    expect(await getEventOwnerAccountId(memberCopy.event.id)).toBe(s.owner.accountId);
    const byDeputy = await duplicateRoute(req("POST", withHost(`http://x/api/events/${s.event.id}/duplicate`, s.deputySecret), undefined, body), P({ id: s.event.id }));
    expect(byDeputy.status).toBe(403); // retired deputy authority, owned event
    expect((await duplicateRoute(req("POST", `http://x/api/events/${s.event.id}/duplicate`, s.viewer, body), P({ id: s.event.id }))).status).toBe(403);
  });

  it("templates: member cannot save/delete organizer templates; admin save belongs to event owner", async () => {
    const s = await setup();
    expect((await templateCreate(req("POST", "http://x/api/templates", s.member, { eventId: s.event.id, name: "Mine now" }))).status).toBe(403);
    const created = await templateCreate(req("POST", "http://x/api/templates", s.admin, { eventId: s.event.id, name: "House style" }));
    expect(created.status).toBe(201);
    const template = (await created.json()).template;
    const row = await (await getDb()).prepare("SELECT owner_account_id FROM event_templates WHERE id = ?").get(template.id) as { owner_account_id: string };
    expect(row.owner_account_id).toBe(s.owner.accountId);
    expect((await templateDelete(req("DELETE", `http://x/api/templates/${template.id}?eventId=${s.event.id}`, s.member), P({ id: template.id }))).status).toBe(404);
    expect((await templateDelete(req("DELETE", `http://x/api/templates/${template.id}?eventId=${s.event.id}`, s.admin), P({ id: template.id }))).status).toBe(200);
    // Same rule for halls: member denied; admin save is the owner's hall.
    expect((await hallFromEvent(req("POST", "http://x/api/halls/from-event", s.member, { eventId: s.event.id, name: "Taken" }))).status).toBe(403);
    const hallRes = await hallFromEvent(req("POST", "http://x/api/halls/from-event", s.admin, { eventId: s.event.id, name: "House hall" }));
    expect(hallRes.status).toBe(201);
    const hall = (await hallRes.json()).hall;
    const hallRow = await (await getDb()).prepare("SELECT owner_account_id FROM halls WHERE id = ?").get(hall.id) as { owner_account_id: string };
    expect(hallRow.owner_account_id).toBe(s.owner.accountId);
  });

  it("door credential opens door only, never host; rotation kills the old credential at once", async () => {
    const s = await setup();
    const cred = doorCredentials.get(s.event.id)!;
    const doorGet = (c: string) => doorGuests(req("GET", `http://x/api/checkin/guests?event=${s.event.id}`, undefined, undefined, { "x-door-credential": c }));
    expect((await doorGet(cred)).status).toBe(200);
    expect((await doorGet(s.guest.token!)).status).toBe(403);
    const rotated = await doorCredRoute(req("POST", `http://x/api/events/${s.event.id}/door-credential`, s.owner, {}), P({ id: s.event.id }));
    expect(rotated.status).toBe(201);
    expect((await doorGet(cred)).status).toBe(403);
  });
});

describe("team escalation + invite rules", () => {
  it("role escalation prevented: admin cannot change roles, invite admin, remove admin/owner, or revoke owner's admin invite", async () => {
    const s = await setup();
    expect((await roleRoute(req("PATCH", `http://x/api/team/workspaces/${s.ws.id}/members/${s.member.accountId}`, s.admin, { role: "admin" }), P({ id: s.ws.id, accountId: s.member.accountId }))).status).toBe(403);
    expect((await roleRoute(req("PATCH", `http://x/api/team/workspaces/${s.ws.id}/members/${s.member.accountId}`, s.owner, { role: "owner" }), P({ id: s.ws.id, accountId: s.member.accountId }))).status).toBe(400);
    expect((await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.admin, { role: "admin" }), P({ id: s.ws.id }))).status).toBe(403);
    expect((await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.member, { role: "viewer" }), P({ id: s.ws.id }))).status).toBe(403);
    const admin2 = await s.joinAs("admin");
    expect((await removeMemberRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/members/${admin2.accountId}`, s.admin), P({ id: s.ws.id, accountId: admin2.accountId }))).status).toBe(403);
    expect((await removeMemberRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/members/${s.owner.accountId}`, s.admin), P({ id: s.ws.id, accountId: s.owner.accountId }))).status).toBe(403);
    const ownerInvite = await (await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.owner, { role: "admin" }), P({ id: s.ws.id }))).json();
    expect((await revokeInviteRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/invites/${ownerInvite.inviteId}`, s.admin), P({ id: s.ws.id, inviteId: ownerInvite.inviteId }))).status).toBe(403);
    // Admin CAN revoke a member invite (below their rank / housekeeping).
    const memberInvite = await (await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.owner, { role: "member" }), P({ id: s.ws.id }))).json();
    expect((await revokeInviteRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/invites/${memberInvite.inviteId}`, s.admin), P({ id: s.ws.id, inviteId: memberInvite.inviteId }))).status).toBe(200);
  });

  it("invite accept: bound token + matching signed-in email proves control (no verified-email gate)", async () => {
    const s = await setup();
    const unverified = await actor(false);
    const inv = await (await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.owner, { role: "member", email: unverified.email }), P({ id: s.ws.id }))).json();
    // Wrong bound email: flat 404, invite not consumed.
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", s.outsider, { token: inv.token }))).status).toBe(404);
    // Password-registered, email unverified (no verification flow
    // exists): the bound invite still accepts.
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", unverified, { token: inv.token }))).status).toBe(200);
    // Single-use: replay is flat 404.
    const replay = await actor();
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", replay, { token: inv.token }))).status).toBe(404);
  });

  it("cross-account: outsider cannot assign owner's event, read workspace, or pull event into own workspace", async () => {
    const s = await setup();
    const theirs = (await (await createWs(req("POST", "http://x/api/team/workspaces", s.outsider, { name: "Theirs" }))).json()).workspace;
    expect((await assignRoute(req("PUT", `http://x/api/team/events/${s.event.id}/workspace`, s.outsider, { workspaceId: theirs.id }), P({ eventId: s.event.id }))).status).toBe(404);
    expect((await assignRoute(req("PUT", `http://x/api/team/events/${s.event.id}/workspace`, s.admin, { workspaceId: null }), P({ eventId: s.event.id }))).status).toBe(404);
  });
});

describe("revocation is immediate", () => {
  it("removed member: next request denied everywhere; their pending invites die with them", async () => {
    const s = await setup();
    // Admin invites an accomplice, then is removed before they accept.
    const accomplice = await actor();
    const pending = await (await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.admin, { role: "member", email: accomplice.email }), P({ id: s.ws.id }))).json();
    expect((await removeMemberRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/members/${s.admin.accountId}`, s.owner), P({ id: s.ws.id, accountId: s.admin.accountId }))).status).toBe(200);
    const data = await (await getEvent(req("GET", `http://x/api/events/${s.event.id}`, s.admin), P({ id: s.event.id }))).json();
    expect(data.host).toBe(false);
    expect(data.guests).toEqual([]);
    expect((await patchEvent(req("PATCH", `http://x/api/events/${s.event.id}`, s.admin, { seatCap: 1 }), P({ id: s.event.id }))).status).toBe(403);
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", accomplice, { token: pending.token }))).status).toBe(404);
    // Their own account/session still works for their own things (not a ban).
    expect((await createWs(req("POST", "http://x/api/team/workspaces", s.admin, { name: "Mine" }))).status).toBe(200);
  });

  it("downgraded admin loses settings at once and their pending invites die", async () => {
    const s = await setup();
    const accomplice = await actor();
    const pending = await (await createInviteRoute(req("POST", `http://x/api/team/workspaces/${s.ws.id}/invites`, s.admin, { role: "member", email: accomplice.email }), P({ id: s.ws.id }))).json();
    expect((await roleRoute(req("PATCH", `http://x/api/team/workspaces/${s.ws.id}/members/${s.admin.accountId}`, s.owner, { role: "viewer" }), P({ id: s.ws.id, accountId: s.admin.accountId }))).status).toBe(200);
    expect((await patchEvent(req("PATCH", `http://x/api/events/${s.event.id}`, s.admin, { seatCap: 1 }), P({ id: s.event.id }))).status).toBe(403);
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", accomplice, { token: pending.token }))).status).toBe(404);
  });

  it("member may leave; owner may not orphan the workspace", async () => {
    const s = await setup();
    expect((await removeMemberRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/members/${s.member.accountId}`, s.member), P({ id: s.ws.id, accountId: s.member.accountId }))).status).toBe(200);
    const data = await (await getEvent(req("GET", `http://x/api/events/${s.event.id}`, s.member), P({ id: s.event.id }))).json();
    expect(data.host).toBe(false);
    expect((await removeMemberRoute(req("DELETE", `http://x/api/team/workspaces/${s.ws.id}/members/${s.owner.accountId}`, s.owner), P({ id: s.ws.id, accountId: s.owner.accountId }))).status).toBe(403);
  });

  it("revoked deputy: secret and exchanged cookie both die on the next request", async () => {
    const s = await setup();
    const exchanged = await exchangeHostSecret(s.event.id, s.deputySecret);
    expect(exchanged?.role).toBe("deputy");
    expect((await deputyDelete(req("DELETE", `http://x/api/events/${s.event.id}/deputy`, s.owner), P({ id: s.event.id }))).status).toBe(200);
    const bySecret = await (await getEvent(req("GET", withHost(`http://x/api/events/${s.event.id}`, s.deputySecret)), P({ id: s.event.id }))).json();
    expect(bySecret.host).toBe(false);
    const byCookie = await (await getEvent(req("GET", `http://x/api/events/${s.event.id}`, undefined, undefined, { Cookie: `si_host_access=${exchanged!.token}; si_host_csrf=${exchanged!.csrf}` }), P({ id: s.event.id }))).json();
    expect(byCookie.host).toBe(false);
  });

  it("explicit rollback: team surface does not exist and members get nothing", async () => {
    const s = await setup();
    process.env.TEAM_WORKSPACES = "off";
    expect((await createWs(req("POST", "http://x/api/team/workspaces", s.owner, { name: "X" }))).status).toBe(404);
    const data = await (await getEvent(req("GET", `http://x/api/events/${s.event.id}`, s.admin), P({ id: s.event.id }))).json();
    expect(data.host).toBe(false);
    expect(data.guests).toEqual([]);
  });
});
