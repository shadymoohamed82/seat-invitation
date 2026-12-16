/**
 * Slice C states matrix — team viewer is observe-only.
 * The main event GET already redacts guest credentials for a viewer
 * and export is denied to viewers; the approvals queue ("view")
 * must not hand the same credentials back through pendingGuests:
 * token = guest impersonation, entryCode = door credential,
 * phone/note/answers = private guest data. Member (manage) and the
 * owner keep the full working payload; anonymous/guest/no-account
 * callers get nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { POST as createWs } from "@/app/api/team/workspaces/route";
import { POST as createInviteRoute } from "@/app/api/team/workspaces/[id]/invites/route";
import { POST as acceptRoute } from "@/app/api/team/invites/accept/route";
import { PUT as assignRoute } from "@/app/api/team/events/[eventId]/workspace/route";
import { GET as approvals } from "@/app/api/events/[id]/approvals/route";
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
afterEach(() => { delete process.env.TEAM_WORKSPACES; });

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
  // One general-link guest waiting for approval, with every private field set.
  const [guest] = await saveGuests(event.id, [{ name: "Pending Guest", partySize: 2, phone: "+201000000000" }]);
  await (await getDb()).prepare(
    "UPDATE guests SET source = 'general', approved = 0, note = 'private note', answers = ? WHERE id = ?",
  ).run(JSON.stringify({ Meal: "Vegan" }), guest.id);
  return { owner, event, guest, joinAs };
}
const queue = (a: Actor | undefined, eventId: string) =>
  approvals(req("GET", `http://x/api/events/${eventId}/approvals`, a), { params: Promise.resolve({ id: eventId }) });

describe("approvals queue viewer redaction", () => {
  it("viewer sees the queue shape but no guest credentials or private fields", async () => {
    const { event, guest, joinAs } = await setup();
    const viewer = await joinAs("viewer");
    const res = await queue(viewer, event.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pendingGuests).toHaveLength(1);
    const pending = body.pendingGuests[0];
    expect(pending.id).toBe(guest.id);
    expect(pending.name).toBe("Pending Guest");
    expect(pending.token).toBeNull();
    expect(pending.entryCode).toBeNull();
    expect(pending.phone).toBeNull();
    expect(pending.note).toBeNull();
    expect(pending.answers).toBeNull();
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(guest.token);
    expect(raw).not.toContain(guest.entryCode);
    expect(raw).not.toContain("+201000000000");
    expect(raw).not.toContain("private note");
  });

  it("member and owner keep the full working payload; anonymous is denied", async () => {
    const { owner, event, guest, joinAs } = await setup();
    const member = await joinAs("member");
    for (const a of [member, owner]) {
      const res = await queue(a, event.id);
      expect(res.status).toBe(200);
      const pending = (await res.json()).pendingGuests[0];
      expect(pending.token).toBe(guest.token);
      expect(pending.entryCode).toBe(guest.entryCode);
      expect(pending.phone).toBe("+201000000000");
    }
    expect((await queue(undefined, event.id)).status).toBe(403);
  });
});
