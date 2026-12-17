/**
 * Team workspaces wiring (premium slice 3): routes + authorizeEvent
 * + UI entry behind TEAM_WORKSPACES (default-on; explicit off = 404).
 * Scratch DB only. Roles owner>admin>member>viewer, deny-by-default;
 * manual hashed-token invite, nothing sent automatically.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { authorizeEvent } from "@/lib/auth-middleware";
import { GET as listWs, POST as createWs } from "@/app/api/team/workspaces/route";
import { GET as getWs } from "@/app/api/team/workspaces/[id]/route";
import { POST as createInviteRoute } from "@/app/api/team/workspaces/[id]/invites/route";
import { DELETE as revokeInviteRoute } from "@/app/api/team/workspaces/[id]/invites/[inviteId]/route";
import { DELETE as removeMemberRoute } from "@/app/api/team/workspaces/[id]/members/[accountId]/route";
import { POST as acceptRoute } from "@/app/api/team/invites/accept/route";
import { PUT as assignRoute } from "@/app/api/team/events/[eventId]/workspace/route";
import { PATCH as patchEvent } from "@/app/api/events/[id]/route";
import { makeEvent, useTempDb } from "./setup";
import { getDb } from "@/lib/db";

const PW = "correct-horse-battery-staple";
let ip = 1;
interface Actor { accountId: string; email: string; cookie: string; csrf: string }
async function actor(): Promise<Actor> {
  const email = `${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PW);
  // Team invite accept requires a verified email (close-secB);
  // these actors are verified team users.
  await (await getDb()).prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(account.id);
  const { token, csrfToken } = await createSession(account.id, "test");
  return {
    accountId: account.id, email, csrf: csrfToken,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
  };
}
function req(method: string, url: string, a?: Actor, body?: unknown, csrf = true) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `198.51.100.${(ip++ % 250) + 1}`,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (a) { headers.Cookie = a.cookie; if (csrf) headers["x-csrf-token"] = a.csrf; }
  return new NextRequest(url, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const on = () => { process.env.TEAM_WORKSPACES = "on"; };
beforeEach(async () => { await useTempDb(); });
afterEach(() => { delete process.env.TEAM_WORKSPACES; });

/** Owner + workspace + assigned own event; returns ids. Flag must be on. */
async function setupTeam() {
  const owner = await actor();
  const created = await createWs(req("POST", "http://x/api/team/workspaces", owner, { name: "Acme Events" }));
  expect(created.status).toBe(200);
  const ws = (await created.json()).workspace;
  const event = await makeEvent("Team Dinner");
  await claimEvent(event.id, owner.accountId);
  const assigned = await assignRoute(
    req("PUT", `http://x/api/team/events/${event.id}/workspace`, owner, { workspaceId: ws.id }),
    { params: Promise.resolve({ eventId: event.id }) },
  );
  expect(assigned.status).toBe(200);
  return { owner, ws, event };
}
async function joinAs(owner: Actor, wsId: string, role: string): Promise<Actor> {
  const mate = await actor();
  const inv = await createInviteRoute(
    req("POST", `http://x/api/team/workspaces/${wsId}/invites`, owner, { role, email: mate.email }),
    { params: Promise.resolve({ id: wsId }) },
  );
  expect(inv.status).toBe(200);
  const { token } = await inv.json();
  const accepted = await acceptRoute(req("POST", "http://x/api/team/invites/accept", mate, { token }));
  expect(accepted.status).toBe(200);
  return mate;
}

describe("explicit rollback = team surface gone", () => {
  it("team routes answer 404 and authorizeEvent denies members", async () => {
    on();
    const { owner, ws, event } = await setupTeam();
    const mate = await joinAs(owner, ws.id, "admin");
    process.env.TEAM_WORKSPACES = "off";
    expect((await listWs(req("GET", "http://x/api/team/workspaces", owner))).status).toBe(404);
    expect((await createWs(req("POST", "http://x/api/team/workspaces", owner, { name: "X" }))).status).toBe(404);
    expect((await getWs(req("GET", `http://x/api/team/workspaces/${ws.id}`, mate),
      { params: Promise.resolve({ id: ws.id }) })).status).toBe(404);
    const auth = await authorizeEvent(req("GET", `http://x/api/events/${event.id}`, mate), event.id, "view");
    expect(auth.ok).toBe(false);
    // The event owner is untouched by the flag either way.
    const ownerAuth = await authorizeEvent(req("GET", `http://x/api/events/${event.id}`, owner), event.id, "view");
    expect(ownerAuth.ok).toBe(true);
  });
});

describe("authorizeEvent team matrix (flag on)", () => {
  it("viewer reads only; member manages; admin configures + AI; credential actions denied", async () => {
    on();
    const { owner, ws, event } = await setupTeam();
    const viewer = await joinAs(owner, ws.id, "viewer");
    const member = await joinAs(owner, ws.id, "member");
    const admin = await joinAs(owner, ws.id, "admin");
    const can = async (a: Actor, action: Parameters<typeof authorizeEvent>[2]) =>
      (await authorizeEvent(req("GET", "http://x/", a), event.id, action)).ok;
    expect(await can(viewer, "view")).toBe(true);
    expect(await can(viewer, "manage")).toBe(false);
    expect(await can(member, "manage")).toBe(true);
    expect(await can(member, "settings")).toBe(false);
    expect(await can(member, "ai")).toBe(false);
    expect(await can(admin, "settings")).toBe(true);
    expect(await can(admin, "ai")).toBe(true);
    for (const action of ["deleteEvent", "manageDeputy", "regenerateSecret", "viewAudit"] as const) {
      expect(await can(admin, action)).toBe(false);
      expect(await can(member, action)).toBe(false);
      expect(await can(viewer, action)).toBe(false);
    }
    // Personal (unassigned) event: membership grants nothing.
    const personal = await makeEvent("Personal");
    await claimEvent(personal.id, owner.accountId);
    expect((await authorizeEvent(req("GET", "http://x/", admin), personal.id, "view")).ok).toBe(false);
  });

  it("cookie-auth team mutation needs CSRF; removal ends access at once", async () => {
    on();
    const { owner, ws, event } = await setupTeam();
    const member = await joinAs(owner, ws.id, "member");
    const noCsrf = await authorizeEvent(
      req("POST", "http://x/", member, {}, false), event.id, "manage", { mutating: true });
    expect(noCsrf.ok).toBe(false);
    if (!noCsrf.ok) expect(noCsrf.response.status).toBe(403);
    const withCsrf = await authorizeEvent(
      req("POST", "http://x/", member, {}), event.id, "manage", { mutating: true });
    expect(withCsrf.ok).toBe(true);
    if (withCsrf.ok) {
      expect(withCsrf.caller.role).toBe("team");
      expect(withCsrf.caller.teamRole).toBe("member");
    }
    const removed = await removeMemberRoute(
      req("DELETE", `http://x/api/team/workspaces/${ws.id}/members/${member.accountId}`, owner),
      { params: Promise.resolve({ id: ws.id, accountId: member.accountId }) },
    );
    expect(removed.status).toBe(200);
    expect((await authorizeEvent(req("GET", "http://x/", member), event.id, "view")).ok).toBe(false);
  });

  it("admin cannot change the door PIN through settings (owner-only)", async () => {
    on();
    const { owner, ws, event } = await setupTeam();
    const admin = await joinAs(owner, ws.id, "admin");
    const res = await patchEvent(
      req("PATCH", `http://x/api/events/${event.id}`, admin, { doorPin: "4321" }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(403);
  });
});

describe("team routes isolation / IDOR (flag on)", () => {
  it("outsider gets not-found shapes; cannot invite, remove, read or assign", async () => {
    on();
    const { owner, ws, event } = await setupTeam();
    const outsider = await actor();
    expect((await listWs(req("GET", "http://x/api/team/workspaces", outsider))).status).toBe(200);
    const mine = await (await listWs(req("GET", "http://x/api/team/workspaces", outsider))).json();
    expect(mine.workspaces).toEqual([]);
    expect((await getWs(req("GET", `http://x/api/team/workspaces/${ws.id}`, outsider),
      { params: Promise.resolve({ id: ws.id }) })).status).toBe(404);
    expect((await createInviteRoute(
      req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, outsider, { role: "viewer" }),
      { params: Promise.resolve({ id: ws.id }) })).status).toBe(404);
    expect((await removeMemberRoute(
      req("DELETE", `http://x/api/team/workspaces/${ws.id}/members/${owner.accountId}`, outsider),
      { params: Promise.resolve({ id: ws.id, accountId: owner.accountId }) })).status).toBe(404);
    // Outsider cannot assign the owner's event into any workspace.
    const theirs = await (await createWs(
      req("POST", "http://x/api/team/workspaces", outsider, { name: "Theirs" }))).json();
    expect((await assignRoute(
      req("PUT", `http://x/api/team/events/${event.id}/workspace`, outsider,
        { workspaceId: theirs.workspace.id }),
      { params: Promise.resolve({ eventId: event.id }) })).status).toBe(404);
    // Anonymous: 401, never data.
    expect((await listWs(req("GET", "http://x/api/team/workspaces"))).status).toBe(401);
    // Mutation without CSRF refuses.
    expect((await createWs(req("POST", "http://x/api/team/workspaces", owner, { name: "NoCsrf" }, false))).status).toBe(403);
  });

  it("invite accept is single-use under concurrency; revoke kills the link", async () => {
    on();
    const { owner, ws } = await setupTeam();
    const a = await actor(); const b = await actor();
    const inv = await (await createInviteRoute(
      req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, owner, { role: "member" }),
      { params: Promise.resolve({ id: ws.id }) })).json();
    expect(inv.invitePath).toContain("/team?invite=");
    const [r1, r2] = await Promise.all([
      acceptRoute(req("POST", "http://x/api/team/invites/accept", a, { token: inv.token })),
      acceptRoute(req("POST", "http://x/api/team/invites/accept", b, { token: inv.token })),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 404]);
    const inv2 = await (await createInviteRoute(
      req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, owner, { role: "viewer" }),
      { params: Promise.resolve({ id: ws.id }) })).json();
    expect((await revokeInviteRoute(
      req("DELETE", `http://x/api/team/workspaces/${ws.id}/invites/${inv2.inviteId}`, owner),
      { params: Promise.resolve({ id: ws.id, inviteId: inv2.inviteId }) })).status).toBe(200);
    const c = await actor();
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", c, { token: inv2.token }))).status).toBe(404);
    // Role cap at the route: admin cannot invite admin.
    const admin = await joinAs(owner, ws.id, "admin");
    expect((await createInviteRoute(
      req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, admin, { role: "admin" }),
      { params: Promise.resolve({ id: ws.id }) })).status).toBe(403);
  });
});
