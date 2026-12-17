/**
 * Quality round — account-first integrity (handler level).
 *
 * The account is the source of event ownership + permissions.
 * Pinned here:
 * - workspace ownership transfer does NOT transfer event ownership:
 *   the new workspace owner (not the event owner) is capped below
 *   credential/destructive actions (delete, host-secret regenerate,
 *   deputy provisioning, door PIN, audit) while keeping admin-level
 *   manage/settings/export; the event owner keeps full host rights;
 * - under ORGANIZER_ACCOUNT_AUTHORITY=on, an owned event's legacy
 *   secret/deputy can no longer be exchanged for (or renew) a
 *   host-access cookie — the exchange route must retire with the
 *   same rule authorizeEvent already applies; legacy UNOWNED
 *   events keep exchanging until claimed (safe transition);
 * - guest invite tokens and door credentials are scoped
 *   credentials: neither authorizes host routes, and one event's
 *   door credential opens no other event's door.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEventWithHostSecret, getEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { claimEvent } from "@/lib/host-accounts";
import { rotateDoorCredential } from "@/lib/door-credential";
import {
  acceptInvite, assignEventToWorkspace, createInvite,
  createWorkspace, transferWorkspaceOwnership,
} from "@/features/team";
import { POST as postRegister } from "@/app/api/auth/register/route";
import { PATCH as patchEvent, DELETE as deleteEventRoute } from "@/app/api/events/[id]/route";
import { GET as getExport } from "@/app/api/events/[id]/export/route";
import { GET as getAudit } from "@/app/api/events/[id]/audit/route";
import { PUT as putHostSecret } from "@/app/api/events/[id]/host-secret/route";
import { POST as postDeputy } from "@/app/api/events/[id]/deputy/route";
import { POST as postExchange } from "@/app/api/events/[id]/host-exchange/route";
import { GET as getDoorGuests } from "@/app/api/checkin/guests/route";

await useTempDb();
const PW = "correct-horse-battery-staple";
let ip = 1;
interface Creds { token: string; csrf: string }
function req(method: string, url: string, o: {
  body?: unknown; session?: Creds | null; cookie?: string;
  headers?: Record<string, string>;
} = {}): NextRequest {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `203.0.113.${(ip++ % 250) + 1}`,
    host: "localhost", ...o.headers,
  };
  if (o.body !== undefined) headers["Content-Type"] = "application/json";
  if (o.session) {
    headers.Cookie = `si_session=${o.session.token}; si_csrf=${o.session.csrf}`;
    headers["x-csrf-token"] = o.session.csrf;
  }
  if (o.cookie) headers.Cookie = o.cookie;
  return new NextRequest(new URL(url), {
    method, headers,
    body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
}
function creds(res: Response): Creds {
  const c = res.headers.getSetCookie();
  const get = (n: string) => c.find((x) => x.startsWith(`${n}=`))?.split(";")[0].slice(n.length + 1);
  const token = get("si_session"); const csrf = get("si_csrf");
  if (!token || !csrf) throw new Error(`no cookies ${res.status}`);
  return { token, csrf };
}
const uniq = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
async function register(email: string) {
  const res = await postRegister(req("POST", "http://localhost/api/auth/register", { body: { email, password: PW } }));
  expect(res.status).toBe(201);
  const data = await res.json();
  return { id: data.account.id as string, email, session: creds(res) };
}
const P = (id: string) => ({ params: Promise.resolve({ id }) });

let owner: Awaited<ReturnType<typeof register>>;
let mate: Awaited<ReturnType<typeof register>>;
let ev: { id: string; secret: string };
let guestToken: string;
let doorCred: string;

beforeAll(async () => {
  process.env.TEAM_WORKSPACES = "on";
  owner = await register(uniq("qa-owner"));
  mate = await register(uniq("qa-mate"));
  await (await getDb()).prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(mate.id);
  const created = await createEventWithHostSecret({
    name: "Owner Night", date: "2027-03-12T19:00:00", venueId: "grand-hall",
  });
  ev = { id: created.event.id, secret: created.hostSecret };
  expect((await claimEvent(ev.id, owner.id)).outcome).toBe("claimed");
  const guests = await saveGuests(ev.id, [{ name: "Guest One", partySize: 1 }]);
  guestToken = guests[0].token!;
  doorCred = (await rotateDoorCredential(ev.id))!;
  // Workspace: owner creates, mate joins as admin, event assigned,
  // then workspace ownership transfers to mate. Event ownership
  // does not move.
  const ws = await createWorkspace(owner.id, "QA Workspace");
  if (!ws.ok) throw new Error("workspace");
  const invite = await createInvite(owner.id, ws.value.id, "admin", mate.email);
  if (!invite.ok) throw new Error("invite");
  const accepted = await acceptInvite(mate.id, mate.email, invite.value.token);
  if (!accepted.ok) throw new Error("accept");
  expect((await assignEventToWorkspace(owner.id, ev.id, ws.value.id)).ok).toBe(true);
  expect((await transferWorkspaceOwnership(owner.id, ws.value.id, mate.id)).ok).toBe(true);
});
afterAll(() => {
  delete process.env.TEAM_WORKSPACES;
  delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
});

describe("workspace transfer is not event transfer", () => {
  it("new workspace owner keeps admin-level work (settings, export)", async () => {
    const patch = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ev.id}`, { session: mate.session, body: { name: "Owner Night (mate edit)" } }),
      P(ev.id));
    expect(patch.status).toBe(200);
    const exp = await getExport(
      req("GET", `http://localhost/api/events/${ev.id}/export`, { session: mate.session }), P(ev.id));
    expect(exp.status).toBe(200);
  });
  it("new workspace owner cannot delete, mint credentials, set PIN, or read audit", async () => {
    const del = await deleteEventRoute(
      req("DELETE", `http://localhost/api/events/${ev.id}`, { session: mate.session }), P(ev.id));
    expect(del.status).toBe(403);
    expect(await getEvent(ev.id)).not.toBeNull();
    const secret = await putHostSecret(
      req("PUT", `http://localhost/api/events/${ev.id}/host-secret`, { session: mate.session, body: {} }),
      P(ev.id));
    expect(secret.status).toBe(403);
    const deputy = await postDeputy(
      req("POST", `http://localhost/api/events/${ev.id}/deputy`, { session: mate.session, body: { name: "Helper" } }),
      P(ev.id));
    expect(deputy.status).toBe(403);
    const pin = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ev.id}`, { session: mate.session, body: { doorPin: "4321" } }),
      P(ev.id));
    expect(pin.status).toBe(403);
    const audit = await getAudit(
      req("GET", `http://localhost/api/events/${ev.id}/audit`, { session: mate.session }), P(ev.id));
    expect(audit.status).toBe(403);
  });
  it("event owner keeps full host rights after transfer", async () => {
    const audit = await getAudit(
      req("GET", `http://localhost/api/events/${ev.id}/audit`, { session: owner.session }), P(ev.id));
    expect(audit.status).toBe(200);
  });
});

describe("host-exchange retires with account authority", () => {
  it("owned event: secret exchange and cookie renew refuse under authority; unowned still exchanges", async () => {
    // Mint a cookie while the flag is off (today's product).
    const minted = await postExchange(
      req("POST", `http://localhost/api/events/${ev.id}/host-exchange`, { body: { secret: ev.secret } }),
      P(ev.id));
    expect(minted.status).toBe(200);
    const cookies = minted.headers.getSetCookie();
    const access = cookies.find((x) => x.startsWith("si_host_access="))?.split(";")[0];
    const csrf = cookies.find((x) => x.startsWith("si_host_csrf="))?.split(";")[0];
    const csrfValue = csrf?.slice("si_host_csrf=".length);
    expect(access && csrf && csrfValue).toBeTruthy();

    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "on";
    try {
      const exchange = await postExchange(
        req("POST", `http://localhost/api/events/${ev.id}/host-exchange`, { body: { secret: ev.secret } }),
        P(ev.id));
      expect(exchange.status).toBe(403);
      const renew = await postExchange(
        req("POST", `http://localhost/api/events/${ev.id}/host-exchange`, {
          body: {}, cookie: `${access}; ${csrf}`,
          headers: { "x-csrf-token": csrfValue! },
        }), P(ev.id));
      expect(renew.status).toBe(403);
      // Legacy unowned event: safe transition, exchange still works.
      const legacy = await createEventWithHostSecret({
        name: "Legacy Night", date: "2027-03-12T19:00:00", venueId: "grand-hall",
      });
      const legacyExchange = await postExchange(
        req("POST", `http://localhost/api/events/${legacy.event.id}/host-exchange`,
          { body: { secret: legacy.hostSecret } }),
        P(legacy.event.id));
      expect(legacyExchange.status).toBe(200);
    } finally {
      delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
    }
  });
});

describe("guest and door credentials stay scoped", () => {
  it("guest token and door credential authorize no host route", async () => {
    const asHost = await getExport(
      req("GET", `http://localhost/api/events/${ev.id}/export?host=${guestToken}`), P(ev.id));
    expect(asHost.status).toBe(403);
    const doorAsHost = await getExport(
      req("GET", `http://localhost/api/events/${ev.id}/export`,
        { headers: { "x-door-credential": doorCred } }), P(ev.id));
    expect(doorAsHost.status).toBe(403);
    const doorDelete = await deleteEventRoute(
      req("DELETE", `http://localhost/api/events/${ev.id}`,
        { headers: { "x-door-credential": doorCred } }), P(ev.id));
    expect(doorDelete.status).toBe(403);
    expect(await getEvent(ev.id)).not.toBeNull();
  });
  it("one event's door credential opens no other event's door", async () => {
    const other = await createEventWithHostSecret({
      name: "Other Night", date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    await rotateDoorCredential(other.event.id);
    const cross = await getDoorGuests(req("GET",
      `http://localhost/api/checkin/guests?event=${other.event.id}`,
      { headers: { "x-door-credential": doorCred } }));
    expect(cross.status).toBe(403);
    const own = await getDoorGuests(req("GET",
      `http://localhost/api/checkin/guests?event=${ev.id}`,
      { headers: { "x-door-credential": doorCred } }));
    expect(own.status).toBe(200);
  });
});
