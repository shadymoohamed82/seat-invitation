/**
 * Slice C (check5) — counts report team states.
 * Product call: the report is aggregate counts only, so every team
 * role with "view" (owner/admin/member/viewer) may read it; a viewer
 * must never receive guest names/phones/tokens/entry codes/notes —
 * countsReport drops them by construction and this pins the payload
 * against a guest carrying every private field. The page must use
 * the unified caller (resolveReportAccess) so team, Better Auth,
 * host-cookie and secret-retirement states match the API instead of
 * the old hand-rolled owner/secret/deputy check that told a signed-in
 * team viewer the report was private and to use a host link.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { provisionHostSecret, DEMO_EVENT_ID } from "@/lib/host-auth";
import { provisionDeputy } from "@/lib/host-recovery";
import { resolveReportAccess } from "@/lib/report-access";
import { countsReport } from "@/lib/shared/persona-front-door";
import { eventStats } from "@/features/events";
import { POST as createWs } from "@/app/api/team/workspaces/route";
import { POST as createInviteRoute } from "@/app/api/team/workspaces/[id]/invites/route";
import { POST as acceptRoute } from "@/app/api/team/invites/accept/route";
import { PUT as assignRoute } from "@/app/api/team/events/[eventId]/workspace/route";
import { saveGuests } from "@/features/guests";
import { getDb } from "@/lib/db";
import { makeEvent, useTempDb } from "./setup";

const PW = "correct-horse-battery-staple";
let ip = 1;
interface Actor { accountId: string; email: string; cookie: string; csrf: string }
async function actor(): Promise<Actor> {
  const email = `${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PW);
  await (await getDb()).prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(account.id);
  const { token, csrfToken } = await createSession(account.id, "test");
  return { accountId: account.id, email, csrf: csrfToken, cookie: `si_session=${token}; si_csrf=${csrfToken}` };
}
function req(method: string, url: string, a?: Actor, body?: unknown) {
  const headers: Record<string, string> = { "x-vercel-forwarded-for": `198.51.101.${(ip++ % 250) + 1}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (a) { headers.Cookie = a.cookie; headers["x-csrf-token"] = a.csrf; }
  return new NextRequest(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
beforeEach(async () => { await useTempDb(); process.env.TEAM_WORKSPACES = "on"; });
afterEach(() => {
  delete process.env.TEAM_WORKSPACES;
  delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
});

async function setup() {
  const owner = await actor();
  const ws = (await (await createWs(req("POST", "http://x/api/team/workspaces", owner, { name: "Acme" }))).json()).workspace;
  const event = await makeEvent("Team Dinner");
  await claimEvent(event.id, owner.accountId);
  expect((await assignRoute(
    req("PUT", `http://x/api/team/events/${event.id}/workspace`, owner, { workspaceId: ws.id }),
    { params: Promise.resolve({ eventId: event.id }) },
  )).status).toBe(200);
  const joinAs = async (role: string) => {
    const mate = await actor();
    const inv = await createInviteRoute(
      req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, owner, { role, email: mate.email }),
      { params: Promise.resolve({ id: ws.id }) },
    );
    const { token } = await inv.json();
    expect((await acceptRoute(req("POST", "http://x/api/team/invites/accept", mate, { token }))).status).toBe(200);
    return mate;
  };
  const [guest] = await saveGuests(event.id, [{ name: "Private Guest", partySize: 2, phone: "+201000000000" }]);
  await (await getDb()).prepare("UPDATE guests SET note = 'private note' WHERE id = ?").run(guest.id);
  return { owner, event, guest, joinAs };
}
const access = (eventId: string, a?: Actor, hostSecret?: string) =>
  resolveReportAccess(eventId, { cookieHeader: a?.cookie ?? null, hostSecret: hostSecret ?? null });

describe("counts report access per role", () => {
  it("owner/admin/member/viewer read counts; only viewer is viewerOnly", async () => {
    const { owner, event, joinAs } = await setup();
    const admin = await joinAs("admin");
    const member = await joinAs("member");
    const viewer = await joinAs("viewer");
    for (const [a, teamRole] of [[admin, "admin"], [member, "member"], [viewer, "viewer"]] as const) {
      const got = await access(event.id, a);
      expect(got.allowed).toBe(true);
      expect(got.teamRole).toBe(teamRole);
      expect(got.viewerOnly).toBe(teamRole === "viewer");
    }
    const own = await access(event.id, owner);
    expect(own.allowed).toBe(true);
    expect(own.viewerOnly).toBe(false);
  });

  it("viewer payload is aggregate counts only — no name/phone/token/code/note", async () => {
    const { event, guest, joinAs } = await setup();
    const viewer = await joinAs("viewer");
    expect((await access(event.id, viewer)).allowed).toBe(true);
    const report = countsReport(await eventStats(event.id));
    expect(Object.keys(report).sort()).toEqual([
      "attendancePct", "awaiting", "checkedIn", "confirmed", "declined",
      "invited", "meals", "pendingApproval",
    ]);
    const raw = JSON.stringify(report);
    for (const secret of ["Private Guest", "+201000000000", "private note", guest.token, guest.entryCode]) {
      if (secret) expect(raw).not.toContain(secret);
    }
  });

  it("anonymous and stranger accounts are denied; demo stays open", async () => {
    const { event } = await setup();
    expect((await access(event.id)).allowed).toBe(false);
    expect((await access(event.id, await actor())).allowed).toBe(false);
    expect((await access(DEMO_EVENT_ID)).allowed).toBe(true);
  });

  it("host secret and deputy keep access under explicit authority rollback", async () => {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const { event } = await setup();
    const hostSecret = await provisionHostSecret(event.id);
    const { deputySecret } = await provisionDeputy(event.id, "Deputy");
    expect(hostSecret).toBeTruthy();
    expect((await access(event.id, undefined, hostSecret as string)).allowed).toBe(true);
    expect((await access(event.id, undefined, deputySecret)).allowed).toBe(true);
    expect((await access(event.id, undefined, "wrong-secret")).allowed).toBe(false);
  });

  it("account authority on: retired secret/deputy denied, owner + viewer kept", async () => {
    const { owner, event, joinAs } = await setup();
    const viewer = await joinAs("viewer");
    const hostSecret = await provisionHostSecret(event.id);
    const { deputySecret } = await provisionDeputy(event.id, "Deputy");
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "on";
    expect((await access(event.id, undefined, hostSecret as string)).allowed).toBe(false);
    expect((await access(event.id, undefined, deputySecret)).allowed).toBe(false);
    expect((await access(event.id, owner)).allowed).toBe(true);
    expect((await access(event.id, viewer)).allowed).toBe(true);
  });

  it("team rollback: viewer denied, owner kept", async () => {
    const { owner, event, joinAs } = await setup();
    const viewer = await joinAs("viewer");
    process.env.TEAM_WORKSPACES = "off";
    expect((await access(event.id, viewer)).allowed).toBe(false);
    expect((await access(event.id, owner)).allowed).toBe(true);
  });
});

describe("report page state clarity (source pins)", () => {
  const page = fs.readFileSync("src/app/events/[id]/report/page.tsx", "utf8");
  it("uses the unified caller, not a hand-rolled owner/secret check", () => {
    expect(page).toContain("resolveReportAccess");
    expect(page).not.toContain("verifyHostSecret");
    expect(page).not.toContain("verifyDeputySecret");
    expect(page).not.toContain("verifySessionToken");
  });
  it("team viewer sees their role, the counts-only why, and one next step", () => {
    expect(page).toContain("dict.teamRoleViewer");
    expect(page).toContain("dict.reportWhat");
    expect(page).toContain("dict.reportBackToEvent");
  });
  it("no-access state explains and offers one next step home", () => {
    expect(page).toContain("dict.reportNoAccessTitle");
    expect(page).toContain("dict.reportNoAccessWhat");
    expect(page).toContain('href="/home"');
  });
});
