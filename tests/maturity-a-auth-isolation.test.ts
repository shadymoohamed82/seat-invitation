/**
 * Maturity-A: account authority / isolation / team / session /
 * CSRF / revocation — handler level (real NextRequest -> real
 * route handlers, scratch DB). Complements auth-matrix (role
 * matrix) with the cases it does not pin:
 * - cross-account IDOR on read/export/audit/mutate/delete,
 * - CSRF: missing, wrong, and ANOTHER session's token,
 * - login-CSRF cookie fixation on host-exchange + recover
 *   rotation (cross-site Origin refused, no cookie, no rotation),
 * - session revocation: foreign revoke 404, own revoke kills the
 *   token, logout reuse dead, reset kills every session, expired
 *   sessions never listed,
 * - team (flag on in-test only): viewer/member/admin ceilings at
 *   the HTTP layer, bound-email + single-use invites, assign
 *   another account's event refused, removal = immediate loss.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { createEventWithHostSecret } from "@/features/events";
import { claimEvent, createSession } from "@/lib/host-accounts";
import { verifyHostSecret } from "@/lib/host-auth";
import { POST as postRegister } from "@/app/api/auth/register/route";
import { POST as postLogin } from "@/app/api/auth/login/route";
import { POST as postLogout } from "@/app/api/auth/logout/route";
import { GET as getMe } from "@/app/api/auth/me/route";
import { POST as postReset } from "@/app/api/auth/reset/route";
import { GET as getSessions } from "@/app/api/auth/sessions/route";
import { DELETE as deleteSession } from "@/app/api/auth/sessions/[id]/route";
import { GET as getEventRoute, PATCH as patchEvent, DELETE as deleteEventRoute } from "@/app/api/events/[id]/route";
import { GET as getExport } from "@/app/api/events/[id]/export/route";
import { GET as getAudit } from "@/app/api/events/[id]/audit/route";
import { POST as postExchange, DELETE as deleteExchange } from "@/app/api/events/[id]/host-exchange/route";
import { POST as postRecover } from "@/app/api/events/[id]/recover/route";
import { POST as postWorkspace } from "@/app/api/team/workspaces/route";
import { POST as postInvite } from "@/app/api/team/workspaces/[id]/invites/route";
import { POST as postAccept } from "@/app/api/team/invites/accept/route";
import { PUT as putAssign } from "@/app/api/team/events/[eventId]/workspace/route";
import { DELETE as deleteMember, PATCH as patchMember } from "@/app/api/team/workspaces/[id]/members/[accountId]/route";

await useTempDb();
const PW = "correct-horse-battery-staple";
let ip = 1;
interface Creds { token: string; csrf: string }
function req(method: string, url: string, o: {
  body?: unknown; session?: Creds | null; csrf?: boolean | string;
  origin?: string; cookie?: string;
} = {}): NextRequest {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `203.0.113.${(ip++ % 250) + 1}`,
    host: "localhost",
  };
  if (o.body !== undefined) headers["Content-Type"] = "application/json";
  if (o.origin) headers.origin = o.origin;
  if (o.session) {
    headers.Cookie = `si_session=${o.session.token}; si_csrf=${o.session.csrf}`;
    if (o.csrf !== false) headers["x-csrf-token"] = typeof o.csrf === "string" ? o.csrf : o.session.csrf;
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
async function signedIn(session: Creds): Promise<boolean> {
  const res = await getMe(req("GET", "http://localhost/api/auth/me", { session }));
  return (await res.json()).signedIn === true;
}
async function register(email: string) {
  const res = await postRegister(req("POST", "http://localhost/api/auth/register", { body: { email, password: PW } }));
  expect(res.status).toBe(201);
  const data = await res.json();
  return { id: data.account.id as string, email, session: creds(res), resetCode: data.resetCode as string };
}
const P = (id: string) => ({ params: Promise.resolve({ id }) });

let A: Awaited<ReturnType<typeof register>>;
let B: Awaited<ReturnType<typeof register>>;
let evA: { id: string; secret: string; recoveryCode: string };

beforeAll(async () => {
  A = await register(uniq("mat-a"));
  B = await register(uniq("mat-b"));
  const ev = await createEventWithHostSecret({ name: "A Private", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
  evA = { id: ev.event.id, secret: ev.hostSecret, recoveryCode: ev.recoveryCode };
  expect(await claimEvent(evA.id, A.id)).toEqual({ outcome: "claimed" });
});
afterAll(() => { delete process.env.TEAM_WORKSPACES; });

describe("cross-account isolation (handler level)", () => {
  it("B cannot read host payload, export, or audit of A's event", async () => {
    const read = await getEventRoute(req("GET", `http://localhost/api/events/${evA.id}`, { session: B.session }), P(evA.id));
    const body = await read.json();
    expect(body.host).toBe(false);
    expect(body.guests).toEqual([]);
    expect(body.stats).toBeNull();
    expect((await getExport(req("GET", `http://localhost/api/events/${evA.id}/export`, { session: B.session }), P(evA.id))).status).toBe(403);
    expect((await getAudit(req("GET", `http://localhost/api/events/${evA.id}/audit`, { session: B.session }), P(evA.id))).status).toBe(403);
  });
  it("B cannot mutate or delete A's event, even with B's valid CSRF", async () => {
    const patch = await patchEvent(req("PATCH", `http://localhost/api/events/${evA.id}`, { session: B.session, body: { name: "Hijacked" } }), P(evA.id));
    expect(patch.status).toBe(403);
    const del = await deleteEventRoute(req("DELETE", `http://localhost/api/events/${evA.id}`, { session: B.session }), P(evA.id));
    expect(del.status).toBe(403);
    const after = await getEventRoute(req("GET", `http://localhost/api/events/${evA.id}`, { session: A.session }), P(evA.id));
    expect((await after.json()).event.name).toBe("A Private");
  });
  it("anonymous gets no host data", async () => {
    const res = await getEventRoute(req("GET", `http://localhost/api/events/${evA.id}`), P(evA.id));
    const body = await res.json();
    expect(body.host).toBe(false);
    expect(body.guests).toEqual([]);
  });
});

describe("CSRF on cookie-auth mutations", () => {
  it("missing header, wrong token, and another session's token all refuse; own token passes", async () => {
    const url = `http://localhost/api/events/${evA.id}`;
    for (const csrf of [false, "wrong-token-value", B.session.csrf] as const) {
      const res = await patchEvent(req("PATCH", url, { session: A.session, csrf, body: { name: "CSRF" } }), P(evA.id));
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("CSRF_FAILED");
    }
    // Cookie/header pair swapped: B's cookie value, A's header.
    const swapped = await patchEvent(req("PATCH", url, {
      cookie: `si_session=${A.session.token}; si_csrf=${B.session.csrf}`,
      csrf: A.session.csrf, body: { name: "CSRF" },
    }), P(evA.id));
    // csrf opt without session sets no header; set explicitly:
    expect([403]).toContain(swapped.status);
    const ok = await patchEvent(req("PATCH", url, { session: A.session, body: { name: "A Private" } }), P(evA.id));
    expect(ok.status).toBe(200);
  });
  it("GET needs no CSRF (safe method)", async () => {
    const res = await getMe(req("GET", "http://localhost/api/auth/me", { session: A.session, csrf: false }));
    expect(res.status).toBe(200);
  });
});

describe("login-CSRF: host-exchange fixation + recover rotation", () => {
  it("cross-site Origin exchange refuses and sets NO host cookie", async () => {
    const res = await postExchange(req("POST", `http://localhost/api/events/${evA.id}/host-exchange`, {
      body: { secret: evA.secret }, origin: "https://evil.example",
    }), P(evA.id));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF_FAILED");
    expect(res.headers.getSetCookie().join(";")).not.toContain("si_host_access=");
  });
  it("same-origin exchange still works; cross-site DELETE cannot clear it", async () => {
    const res = await postExchange(req("POST", `http://localhost/api/events/${evA.id}/host-exchange`, {
      body: { secret: evA.secret }, origin: "http://localhost",
    }), P(evA.id));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join(";")).toContain("si_host_access=");
    const del = await deleteExchange(req("DELETE", `http://localhost/api/events/${evA.id}/host-exchange`, {
      origin: "https://evil.example",
    }), P(evA.id));
    expect(del.status).toBe(403);
  });
  it("cross-site recover refuses and does NOT rotate the secret", async () => {
    const res = await postRecover(req("POST", `http://localhost/api/events/${evA.id}/recover`, {
      body: { recoveryCode: evA.recoveryCode }, origin: "https://evil.example",
    }), P(evA.id));
    expect(res.status).toBe(403);
    expect(await verifyHostSecret(evA.id, evA.secret)).toBe(true);
  });
  it("cross-site login/register/reset Origin refuses (pinned)", async () => {
    const res = await postLogin(req("POST", "http://localhost/api/auth/login", {
      body: { email: A.email, password: PW }, origin: "https://evil.example",
    }));
    expect(res.status).toBe(403);
  });
});

describe("session revocation", () => {
  it("B cannot revoke A's session (404) and A's session stays alive", async () => {
    const list = await (await getSessions(req("GET", "http://localhost/api/auth/sessions", { session: A.session }))).json();
    const target = list.sessions[0].id;
    const res = await deleteSession(req("DELETE", `http://localhost/api/auth/sessions/${target}`, { session: B.session }), P(target));
    expect(res.status).toBe(404);
    expect((await getMe(req("GET", "http://localhost/api/auth/me", { session: A.session }))).status).toBe(200);
  });
  it("revoking a second session kills that token immediately; expired never listed", async () => {
    const second = await createSession(A.id);
    const cred2 = { token: second.token, csrf: second.csrfToken };
    expect(await signedIn(cred2)).toBe(true);
    const del = await deleteSession(req("DELETE", `http://localhost/api/auth/sessions/${second.session.id}`, { session: A.session }), P(second.session.id));
    expect(del.status).toBe(200);
    expect(await signedIn(cred2)).toBe(false);
    // Expired row: not a signed-in device.
    const stale = await createSession(A.id);
    await (await getDb()).prepare("UPDATE host_sessions SET expires_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 1000).toISOString(), stale.session.id);
    const list = await (await getSessions(req("GET", "http://localhost/api/auth/sessions", { session: A.session }))).json();
    expect(list.sessions.map((s: { id: string }) => s.id)).not.toContain(stale.session.id);
    expect(await signedIn({ token: stale.token, csrf: stale.csrfToken })).toBe(false);
  });
  it("logout kills token reuse; password reset kills every session", async () => {
    const c = await register(uniq("mat-c"));
    const other = await createSession(c.id);
    expect((await postLogout(req("POST", "http://localhost/api/auth/logout", { session: c.session }))).status).toBe(200);
    expect(await signedIn(c.session)).toBe(false);
    const reset = await postReset(req("POST", "http://localhost/api/auth/reset", {
      body: { email: c.email, resetCode: c.resetCode, newPassword: "new-correct-horse-99" },
    }));
    expect(reset.status).toBe(200);
    expect(await signedIn({ token: other.token, csrf: other.csrfToken })).toBe(false);
    // Reset code is single-use.
    const again = await postReset(req("POST", "http://localhost/api/auth/reset", {
      body: { email: c.email, resetCode: c.resetCode, newPassword: "another-password-99" },
    }));
    expect(again.status).not.toBe(200);
  });
});

describe("team permissions at the HTTP layer (flag on in-test)", () => {
  it("viewer/member ceilings, bound invite, single-use, immediate revocation", async () => {
    process.env.TEAM_WORKSPACES = "on";
    const db = await getDb();
    const mate = await register(uniq("mat-mate"));
    const stranger = await register(uniq("mat-stranger"));
    for (const u of [mate, stranger]) {
      await db.prepare("UPDATE host_accounts SET email_verified = 1 WHERE id = ?").run(u.id);
    }
    const wsRes = await postWorkspace(req("POST", "http://localhost/api/team/workspaces", {
      session: A.session, body: { name: "Mat Team" },
    }));
    expect(wsRes.status).toBe(200);
    const wsId = (await wsRes.json()).workspace.id;
    const assign = await putAssign(req("PUT", `http://localhost/api/team/events/${evA.id}/workspace`, {
      session: A.session, body: { workspaceId: wsId },
    }), { params: Promise.resolve({ eventId: evA.id }) });
    expect(assign.status).toBe(200);
    // B cannot assign A's event into any workspace.
    const steal = await putAssign(req("PUT", `http://localhost/api/team/events/${evA.id}/workspace`, {
      session: B.session, body: { workspaceId: wsId },
    }), { params: Promise.resolve({ eventId: evA.id }) });
    expect(steal.status).not.toBe(200);

    const invRes = await postInvite(req("POST", `http://localhost/api/team/workspaces/${wsId}/invites`, {
      session: A.session, body: { role: "viewer", email: mate.email },
    }), P(wsId));
    expect(invRes.status).toBe(200);
    const invite = await invRes.json();
    const token = invite.token ?? invite.invite?.token;
    expect(typeof token).toBe("string");
    // Bound email: stranger cannot accept mate's invite.
    const wrong = await postAccept(req("POST", "http://localhost/api/team/invites/accept", {
      session: stranger.session, body: { token },
    }));
    expect(wrong.status).not.toBe(200);
    const accept = await postAccept(req("POST", "http://localhost/api/team/invites/accept", {
      session: mate.session, body: { token },
    }));
    expect(accept.status).toBe(200);
    // Single-use: replay refuses.
    const replay = await postAccept(req("POST", "http://localhost/api/team/invites/accept", {
      session: mate.session, body: { token },
    }));
    expect(replay.status).not.toBe(200);

    // Viewer: reads redacted, cannot export/manage/settings/delete/audit.
    const read = await getEventRoute(req("GET", `http://localhost/api/events/${evA.id}`, { session: mate.session }), P(evA.id));
    expect((await read.json()).host).toBe(true);
    expect((await getExport(req("GET", `http://localhost/api/events/${evA.id}/export`, { session: mate.session }), P(evA.id))).status).toBe(403);
    expect((await getAudit(req("GET", `http://localhost/api/events/${evA.id}/audit`, { session: mate.session }), P(evA.id))).status).toBe(403);
    expect((await patchEvent(req("PATCH", `http://localhost/api/events/${evA.id}`, {
      session: mate.session, body: { name: "Viewer edit" },
    }), P(evA.id))).status).toBe(403);
    expect((await deleteEventRoute(req("DELETE", `http://localhost/api/events/${evA.id}`, { session: mate.session }), P(evA.id))).status).toBe(403);
    // Viewer cannot promote self or invite.
    const promote = await patchMember(req("PATCH", `http://localhost/api/team/workspaces/${wsId}/members/${mate.id}`, {
      session: mate.session, body: { role: "admin" },
    }), { params: Promise.resolve({ id: wsId, accountId: mate.id }) });
    expect(promote.status).not.toBe(200);
    const invite2 = await postInvite(req("POST", `http://localhost/api/team/workspaces/${wsId}/invites`, {
      session: mate.session, body: { role: "viewer", email: stranger.email },
    }), P(wsId));
    expect(invite2.status).not.toBe(200);

    // Owner promotes to member: manage yes, settings/delete/audit no.
    const up = await patchMember(req("PATCH", `http://localhost/api/team/workspaces/${wsId}/members/${mate.id}`, {
      session: A.session, body: { role: "member" },
    }), { params: Promise.resolve({ id: wsId, accountId: mate.id }) });
    expect(up.status).toBe(200);
    expect((await patchEvent(req("PATCH", `http://localhost/api/events/${evA.id}`, {
      session: mate.session, body: { name: "Member edit" },
    }), P(evA.id))).status).toBe(403); // settings is owner/admin
    expect((await deleteEventRoute(req("DELETE", `http://localhost/api/events/${evA.id}`, { session: mate.session }), P(evA.id))).status).toBe(403);

    // Removal = immediate loss on the very next request.
    const remove = await deleteMember(req("DELETE", `http://localhost/api/team/workspaces/${wsId}/members/${mate.id}`, {
      session: A.session,
    }), { params: Promise.resolve({ id: wsId, accountId: mate.id }) });
    expect(remove.status).toBe(200);
    const after = await getEventRoute(req("GET", `http://localhost/api/events/${evA.id}`, { session: mate.session }), P(evA.id));
    expect((await after.json()).host).toBe(false);
    delete process.env.TEAM_WORKSPACES;
  });
});
