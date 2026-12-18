/**
 * Activate slice A (Shady 2026-12-17): account authority + team
 * workspaces are the DEFAULT product — no clients/data exist, so
 * the core completes and activates instead of shipping dark.
 * Unset env = ON for both; only an explicit off/0/false rolls back.
 *
 * Proven here through the REAL route handlers (scratch DB):
 * register -> create born-owned with NO host secret -> team
 * workspace + bound invite (unverified password account) ->
 * role change -> revocation -> cross-account denied; anonymous
 * creation and secret-minting duplicates refused; legacy secret
 * claims once then retires; explicit-off rollback still works.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
import { auditFlagEnv, flagState, STAGED_FLAGS } from "@/lib/shared/flag-registry";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as createEventRoute } from "@/app/api/events/route";
import { GET as eventRoute } from "@/app/api/events/[id]/route";
import { POST as guestsRoute } from "@/app/api/events/[id]/guests/route";
import { GET as exportRoute } from "@/app/api/events/[id]/export/route";
import { POST as duplicateRoute } from "@/app/api/events/[id]/duplicate/route";
import { POST as claimRoute } from "@/app/api/events/[id]/claim/route";
import { GET as listWs, POST as createWs } from "@/app/api/team/workspaces/route";
import { POST as createInviteRoute } from "@/app/api/team/workspaces/[id]/invites/route";
import { POST as acceptRoute } from "@/app/api/team/invites/accept/route";
import { PUT as assignRoute } from "@/app/api/team/events/[eventId]/workspace/route";
import {
  DELETE as removeMemberRoute,
  PATCH as changeRoleRoute,
} from "@/app/api/team/workspaces/[id]/members/[accountId]/route";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/features/events";
import { useTempDb } from "./setup";

const FLAGS = ["ORGANIZER_ACCOUNT_AUTHORITY", "TEAM_WORKSPACES"] as const;
let ip = 1;
const future = () => new Date(Date.now() + 60 * 86400_000).toISOString();

interface Actor { accountId: string; email: string; cookie: string; csrf: string }
function req(method: string, url: string, a?: Actor, body?: unknown) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `203.0.113.${(ip++ % 250) + 1}`,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (a) { headers.Cookie = a.cookie; headers["x-csrf-token"] = a.csrf; }
  return new NextRequest(url, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const P = (id: string) => ({ params: Promise.resolve({ id }) });

async function register(email = `org-${randomUUID()}@example.com`): Promise<Actor> {
  const res = await registerRoute(req("POST", "http://x/api/auth/register", undefined,
    { email, password: "organizer-password-1" }));
  expect(res.status, await res.clone().text()).toBe(201);
  const { account } = await res.json();
  const set = res.headers.getSetCookie();
  const pick = (n: string) =>
    set.find((c) => c.startsWith(`${n}=`))?.split(";")[0].slice(n.length + 1) ?? "";
  return {
    accountId: account.id, email, csrf: pick("si_csrf"),
    cookie: `si_session=${pick("si_session")}; si_csrf=${pick("si_csrf")}`,
  };
}

beforeEach(async () => {
  for (const f of FLAGS) delete process.env[f]; // unset = the shipped default
  await useTempDb();
});
afterEach(() => { for (const f of FLAGS) delete process.env[f]; });

describe("default-on flag semantics", () => {
  it("unset/on/typo = on; only explicit off/0/false rolls back", () => {
    for (const enabled of [accountAuthorityEnabled, teamWorkspacesEnabled]) {
      const key = enabled === accountAuthorityEnabled
        ? "ORGANIZER_ACCOUNT_AUTHORITY" : "TEAM_WORKSPACES";
      expect(enabled({})).toBe(true);
      expect(enabled({ [key]: "on" })).toBe(true);
      expect(enabled({ [key]: "" })).toBe(true);
      // A typo fails toward account authority, never toward a
      // losable secret link / a vanished team surface.
      expect(enabled({ [key]: "ON" })).toBe(true);
      expect(enabled({ [key]: "yes" })).toBe(true);
      for (const off of ["off", "0", "false", "OFF", " off "]) {
        expect(enabled({ [key]: off })).toBe(false);
      }
    }
  });

  it("registry agrees: default-on flags engaged unset, off only explicit", () => {
    for (const env of FLAGS) {
      expect(STAGED_FLAGS.find((f) => f.env === env)?.defaultOn).toBe(true);
      expect(flagState(env, {})).toBe("engaged");
      expect(flagState(env, { [env]: "on" })).toBe("engaged");
      expect(flagState(env, { [env]: "off" })).toBe("off");
      expect(flagState(env, { [env]: "0" })).toBe("off");
      expect(flagState(env, { [env]: "false" })).toBe("off");
    }
    // Slice B + S5 defaults: agent tools and rule-gated
    // automation on (explicit off is the rollback for both).
    expect(flagState("AGENT_TOOLS", {})).toBe("engaged");
    expect(flagState("AGENT_AUTOMATION", {})).toBe("engaged");
    expect(flagState("AGENT_AUTOMATION", { AGENT_AUTOMATION: "off" })).toBe("off");
    expect(auditFlagEnv({}).engaged).toEqual(expect.arrayContaining([...FLAGS]));
    expect(auditFlagEnv({ TEAM_WORKSPACES: "off" }).engaged)
      .not.toContain("TEAM_WORKSPACES");
  });
});

describe("default-on journey: register -> owned event -> team -> revoke", () => {
  it("the whole account/team path works with no env set at all", async () => {
    // Anonymous creation is refused: there is no secret link to
    // fall back on, and nothing is created.
    const anon = await createEventRoute(req("POST", "http://x/api/events", undefined,
      { name: "Anon Night", date: future() }));
    expect(anon.status).toBe(403);
    expect((await anon.json()).code).toBe("ACCOUNT_REQUIRED");

    const owner = await register();
    // No saveToAccount field at all: born owned, no secret issued.
    const createdRes = await createEventRoute(req("POST", "http://x/api/events", owner,
      { name: "Authority Dinner", date: future() }));
    expect(createdRes.status, await createdRes.clone().text()).toBe(201);
    const created = await createdRes.json();
    expect(created.hostSecret).toBeNull();
    expect(created.recoveryCode).toBeNull();
    expect(created.hostLink).toBeNull();
    expect(created.claimed).toBe(true);
    const eventId = created.event.id as string;
    const row = await (await getDb()).prepare(
      "SELECT owner_account_id, host_secret_hash, recovery_hash FROM events WHERE id = ?",
    ).get(eventId) as Record<string, unknown>;
    expect(row.owner_account_id).toBe(owner.accountId);
    expect(row.host_secret_hash).toBeNull();
    expect(row.recovery_hash).toBeNull();

    // A guest with working credentials, for viewer redaction below.
    const guestsRes = await guestsRoute(
      req("POST", `http://x/api/events/${eventId}/guests`, owner,
        { rows: [{ name: "Guest A", partySize: 1, phone: "+201000000000" }] }),
      P(eventId));
    expect(guestsRes.status, await guestsRes.clone().text()).toBe(201);

    // Cross-account: another signed-in account sees no host data.
    const outsider = await register();
    const outView = await (await eventRoute(
      req("GET", `http://x/api/events/${eventId}`, outsider), P(eventId))).json();
    expect(outView.host).toBe(false);
    expect(outView.guests).toEqual([]);
    expect(outView.stats).toBeNull();

    // Team: workspace + assign own event + bound invite.
    const wsRes = await createWs(req("POST", "http://x/api/team/workspaces", owner,
      { name: "Acme Events" }));
    expect(wsRes.status, await wsRes.clone().text()).toBe(200);
    const ws = (await wsRes.json()).workspace;
    const assigned = await assignRoute(
      req("PUT", `http://x/api/team/events/${eventId}/workspace`, owner,
        { workspaceId: ws.id }),
      { params: Promise.resolve({ eventId }) });
    expect(assigned.status).toBe(200);
    // Outsider cannot pull the event into anything / see the team.
    const outList = await (await listWs(
      req("GET", "http://x/api/team/workspaces", outsider))).json();
    expect(outList.workspaces).toEqual([]);

    const mate = await register();
    const invRes = await createInviteRoute(
      req("POST", `http://x/api/team/workspaces/${ws.id}/invites`, owner,
        { role: "viewer", email: mate.email }), P(ws.id));
    expect(invRes.status, await invRes.clone().text()).toBe(200);
    const { token } = await invRes.json();
    // Password-registered (unverified email — no verification flow
    // exists, nothing is sent): bound token + matching signed-in
    // email proves control for this invite and accepts.
    const accepted = await acceptRoute(
      req("POST", "http://x/api/team/invites/accept", mate, { token }));
    expect(accepted.status, await accepted.clone().text()).toBe(200);
    expect((await accepted.json()).role).toBe("viewer");
    // Acceptance does not falsely mark the mailbox verified.
    const mateRow = await (await getDb()).prepare(
      "SELECT email_verified FROM host_accounts WHERE id = ?",
    ).get(mate.accountId) as { email_verified: unknown };
    expect([0, false]).toContain(mateRow.email_verified);
    // Single-use: replaying the token refuses flat.
    const replay = await acceptRoute(
      req("POST", "http://x/api/team/invites/accept", mate, { token }));
    expect(replay.status).toBe(404);

    // Viewer observes redacted guests and cannot export them.
    const viewerView = await (await eventRoute(
      req("GET", `http://x/api/events/${eventId}`, mate), P(eventId))).json();
    expect(viewerView.host).toBe(true);
    expect(viewerView.teamRole).toBe("viewer");
    expect(viewerView.guests).toHaveLength(1);
    expect(viewerView.guests[0].phone ?? null).toBeNull();
    expect(viewerView.guests[0].token ?? null).toBeNull();
    expect(viewerView.guests[0].entryCode ?? null).toBeNull();
    const viewerExport = await exportRoute(
      req("GET", `http://x/api/events/${eventId}/export`, mate), P(eventId));
    expect(viewerExport.status).toBe(403);

    // Owner promotes viewer -> member; working payload follows.
    const promoted = await changeRoleRoute(
      req("PATCH", `http://x/api/team/workspaces/${ws.id}/members/${mate.accountId}`,
        owner, { role: "member" }),
      { params: Promise.resolve({ id: ws.id, accountId: mate.accountId }) });
    expect(promoted.status, await promoted.clone().text()).toBe(200);
    const memberView = await (await eventRoute(
      req("GET", `http://x/api/events/${eventId}`, mate), P(eventId))).json();
    expect(memberView.teamRole).toBe("member");
    expect(memberView.guests[0].phone).toBe("+201000000000");

    // Revocation is immediate: next request is a stranger again.
    const removed = await removeMemberRoute(
      req("DELETE", `http://x/api/team/workspaces/${ws.id}/members/${mate.accountId}`, owner),
      { params: Promise.resolve({ id: ws.id, accountId: mate.accountId }) });
    expect(removed.status).toBe(200);
    const afterView = await (await eventRoute(
      req("GET", `http://x/api/events/${eventId}`, mate), P(eventId))).json();
    expect(afterView.host).toBe(false);
    expect(afterView.guests).toEqual([]);
  });
});

describe("default-on creation bypasses stay closed", () => {
  it("anonymous demo duplicate and legacy-secret duplicate mint no secret event", async () => {
    await ensureDemoSeeded();
    const demoDup = await duplicateRoute(
      req("POST", `http://x/api/events/${DEMO_EVENT_ID}/duplicate`, undefined,
        { name: "Copy", date: future(), withGuests: false }),
      P(DEMO_EVENT_ID));
    expect(demoDup.status).toBe(403);
    expect((await demoDup.json()).code).toBe("ACCOUNT_REQUIRED");

    // A legacy secret event (minted under explicit rollback) may
    // still be READ by its secret until claimed, but duplicating
    // it must not mint a fresh secret event under default-on.
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const legacyRes = await createEventRoute(req("POST", "http://x/api/events", undefined,
      { name: "Legacy Night", date: future() }));
    expect(legacyRes.status).toBe(201);
    const legacy = await legacyRes.json();
    expect(typeof legacy.hostSecret).toBe("string");
    delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
    const dup = await duplicateRoute(
      req("POST",
        `http://x/api/events/${legacy.event.id}/duplicate?host=${encodeURIComponent(legacy.hostSecret)}`,
        undefined, { name: "Copy", date: future(), withGuests: false }),
      P(legacy.event.id));
    expect(dup.status).toBe(403);
    expect((await dup.json()).code).toBe("ACCOUNT_REQUIRED");
  });

  it("signed-in duplicate of the demo is born owned and secretless", async () => {
    await ensureDemoSeeded();
    const owner = await register();
    const dup = await duplicateRoute(
      req("POST", `http://x/api/events/${DEMO_EVENT_ID}/duplicate`, owner,
        { name: "My Night", date: future(), withGuests: false }),
      P(DEMO_EVENT_ID));
    expect(dup.status, await dup.clone().text()).toBe(201);
    const body = await dup.json();
    expect(body.hostSecret).toBeNull();
    expect(body.hostLink).toBeNull();
    const row = await (await getDb()).prepare(
      "SELECT owner_account_id, host_secret_hash FROM events WHERE id = ?",
    ).get(body.event.id) as Record<string, unknown>;
    expect(row.owner_account_id).toBe(owner.accountId);
    expect(row.host_secret_hash).toBeNull();
  });
});

describe("legacy claim-retire under default-on", () => {
  async function legacyEvent() {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const res = await createEventRoute(req("POST", "http://x/api/events", undefined,
      { name: "Legacy Night", date: future() }));
    expect(res.status).toBe(201);
    const body = await res.json();
    delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
    return body as { event: { id: string }; hostSecret: string };
  }

  it("secret proves ownership once at claim, then dies", async () => {
    const legacy = await legacyEvent();
    const owner = await register();
    const claimed = await claimRoute(
      req("POST", `http://x/api/events/${legacy.event.id}/claim`, owner,
        { secret: legacy.hostSecret }),
      P(legacy.event.id));
    expect(claimed.status, await claimed.clone().text()).toBe(200);
    const secretView = await (await eventRoute(
      req("GET",
        `http://x/api/events/${legacy.event.id}?host=${encodeURIComponent(legacy.hostSecret)}`),
      P(legacy.event.id))).json();
    expect(secretView.host).toBe(false);
    expect(secretView.guests).toEqual([]);
  });

  it("an owner who claimed pre-activation retires the secret with no proof re-typed", async () => {
    const legacy = await legacyEvent();
    const owner = await register();
    // Claimed while rolled back: secret stayed alive then.
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    const first = await claimRoute(
      req("POST", `http://x/api/events/${legacy.event.id}/claim`, owner,
        { secret: legacy.hostSecret }),
      P(legacy.event.id));
    expect(first.status).toBe(200);
    delete process.env.ORGANIZER_ACCOUNT_AUTHORITY;
    // Default-on: the signed-in owner re-claims with NO secret and
    // the legacy hashes retire (rollback can never resurrect them).
    const again = await claimRoute(
      req("POST", `http://x/api/events/${legacy.event.id}/claim`, owner, {}),
      P(legacy.event.id));
    expect(again.status, await again.clone().text()).toBe(200);
    expect((await again.json()).alreadyOwned).toBe(true);
    const row = await (await getDb()).prepare(
      "SELECT host_secret_hash, recovery_hash FROM events WHERE id = ?",
    ).get(legacy.event.id) as Record<string, unknown>;
    expect(row.host_secret_hash).toBeNull();
    expect(row.recovery_hash).toBeNull();
  });
});

describe("explicit-off rollback", () => {
  it("off/0/false restores legacy creation and hides team routes", async () => {
    process.env.ORGANIZER_ACCOUNT_AUTHORITY = "off";
    process.env.TEAM_WORKSPACES = "false";
    const anon = await createEventRoute(req("POST", "http://x/api/events", undefined,
      { name: "Rollback Night", date: future() }));
    expect(anon.status).toBe(201);
    expect(typeof (await anon.json()).hostSecret).toBe("string");
    const owner = await register();
    expect((await listWs(req("GET", "http://x/api/team/workspaces", owner))).status)
      .toBe(404);
  });
});
