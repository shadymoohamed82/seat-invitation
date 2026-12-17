/**
 * The permission matrix, proved over HTTP (v2.11, Phase 3).
 *
 * Real NextRequest objects against the real route handlers — this
 * proves the HTTP behaviour (status codes, error codes, CSRF,
 * tenant isolation), not just the library functions. The matrix
 * (auth-middleware.ts EVENT_PERMISSIONS):
 *   view / manage / settings — host + deputy
 *   deleteEvent / manageDeputy / regenerateSecret / viewAudit — host only
 * and the deliberate v2.11 tightenings: a deputy could delete events
 * and read the audit trail before this round; now both are 403.
 *
 * Callers: A = the owning account, B = a signed-in stranger account,
 * secret = the event's host secret (?host=), deputy = the deputy's
 * secret (?host= — the same param carries either secret), nobody =
 * no credential at all.
 *
 * Rate-limit hygiene: every request carries a fresh
 * `x-vercel-forwarded-for` IP by default (import/auth presets are 10/min
 * per identity), so matrix calls never trip a bucket by accident.
 * The Vercel header is what identifies a caller now (Wave 5, P2-13:
 * a bare X-Forwarded-For is untrusted input off Vercel, so the
 * harness simulates the Vercel edge by sending the edge-written
 * header — the X-Forwarded-For alongside it is what the edge would
 * have overwritten it to). The two tests that ARE about rate limiting
 * say so and share an IP on purpose.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { createEventWithHostSecret, getEvent } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { provisionHostSecret, verifyHostSecret } from "@/lib/host-auth";
import { provisionDeputy } from "@/lib/host-recovery";
import { claimEvent, createSession } from "@/lib/host-accounts";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/features/events";
import { GET as getEventRoute, PATCH as patchEvent, DELETE as deleteEventRoute } from "@/app/api/events/[id]/route";
import { GET as getAudit } from "@/app/api/events/[id]/audit/route";
import { POST as postDeputy } from "@/app/api/events/[id]/deputy/route";
import { POST as postGuests } from "@/app/api/events/[id]/guests/route";
import { POST as postSeatingRule, GET as getSeatingRules } from "@/app/api/events/[id]/seating-rules/route";
import { PUT as putHostSecret } from "@/app/api/events/[id]/host-secret/route";
import { POST as postClaim } from "@/app/api/events/[id]/claim/route";
import { POST as postRecover } from "@/app/api/events/[id]/recover/route";
import { POST as postRegister } from "@/app/api/auth/register/route";
import { POST as postLogin } from "@/app/api/auth/login/route";
import { POST as postLogout } from "@/app/api/auth/logout/route";
import { GET as getMe } from "@/app/api/auth/me/route";
import { POST as postReset } from "@/app/api/auth/reset/route";
import { POST as postResetCode } from "@/app/api/auth/reset-code/route";
import { GET as getSessions } from "@/app/api/auth/sessions/route";
import { DELETE as deleteSession } from "@/app/api/auth/sessions/[id]/route";

// This file proves the LEGACY secret/deputy matrix under the
// explicit rollback baseline (vitest.setup.ts); the default-on
// account matrix is proven in activate-account-team-default.
await useTempDb();

const PASSWORD = "correct-horse-battery-staple";
const params = (id: string) => ({ params: Promise.resolve({ id }) });

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

interface SessionCreds {
  token: string;
  csrf: string;
}

function req(
  method: string,
  url: string,
  opts: {
    ip?: string;
    body?: unknown;
    session?: SessionCreds | null;
    csrf?: boolean | string;
    hostSecret?: string | null;
  } = {},
): NextRequest {
  // One IP per request, sent as the Vercel edge would send it
  // (x-vercel-forwarded-for is the trusted identity; x-forwarded-for
  // is what the edge overwrote it to — see rate-limit.ts P2-13).
  const ip = opts.ip ?? nextIp();
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": ip,
    "x-forwarded-for": ip,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.session) {
    headers.Cookie = `si_session=${opts.session.token}; si_csrf=${opts.session.csrf}`;
    if (opts.csrf !== false) {
      headers["x-csrf-token"] = typeof opts.csrf === "string" ? opts.csrf : opts.session.csrf;
    }
  }
  const fullUrl =
    opts.hostSecret !== undefined && opts.hostSecret !== null
      ? `${url}${url.includes("?") ? "&" : "?"}host=${encodeURIComponent(opts.hostSecret)}`
      : url;
  return new NextRequest(new URL(fullUrl), {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

function parseCookies(res: Response): SessionCreds {
  const setCookie = res.headers.getSetCookie();
  const token = setCookie
    .find((c) => c.startsWith("si_session="))
    ?.split(";")[0]
    .slice("si_session=".length);
  const csrf = setCookie
    .find((c) => c.startsWith("si_csrf="))
    ?.split(";")[0]
    .slice("si_csrf=".length);
  if (!token || !csrf) throw new Error(`no session cookies in ${res.status}: ${JSON.stringify(setCookie)}`);
  return { token, csrf };
}

async function registerAccount(email: string): Promise<{ id: string; session: SessionCreds; resetCode: string }> {
  const res = await postRegister(
    req("POST", "http://localhost/api/auth/register", { body: { email, password: PASSWORD } }),
  );
  expect(res.status, `register ${email}`).toBe(201);
  const data = await res.json();
  return { id: data.account.id, session: parseCookies(res), resetCode: data.resetCode };
}

function uniq(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

describe("permission matrix — event owned by A", () => {
  let a: { id: string; session: SessionCreds };
  let b: { id: string; session: SessionCreds };
  let ownedByA: { id: string; secret: string; recoveryCode: string };
  let unowned: { id: string; secret: string; recoveryCode: string };
  let ownedByB: { id: string; secret: string };
  let deputySecret: string;

  beforeAll(async () => {
    a = await registerAccount(uniq("matrix-a"));
    b = await registerAccount(uniq("matrix-b"));
    const evA = await createEventWithHostSecret({
      name: "Matrix owned by A",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    ownedByA = { id: evA.event.id, secret: evA.hostSecret, recoveryCode: evA.recoveryCode };
    expect(await claimEvent(ownedByA.id, a.id)).toEqual({ outcome: "claimed" });
    const evU = await createEventWithHostSecret({
      name: "Matrix unowned",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    unowned = { id: evU.event.id, secret: evU.hostSecret, recoveryCode: evU.recoveryCode };
    const evB = await createEventWithHostSecret({
      name: "Matrix owned by B",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    ownedByB = { id: evB.event.id, secret: evB.hostSecret };
    expect(await claimEvent(ownedByB.id, b.id)).toEqual({ outcome: "claimed" });
    deputySecret = (await provisionDeputy(ownedByA.id, "Dana Deputy")).deputySecret;
  });

  it("GET event: host data is visible to the owner, the secret link and the deputy — never to B or nobody", async () => {
    const asOwner = await getEventRoute(
      req("GET", `http://localhost/api/events/${ownedByA.id}`, { session: a.session }),
      params(ownedByA.id),
    );
    expect(asOwner.status).toBe(200);
    const ownerData = await asOwner.json();
    expect(ownerData.host).toBe(true);
    expect(ownerData.stats).not.toBeNull();

    const asSecret = await getEventRoute(
      req("GET", `http://localhost/api/events/${ownedByA.id}`, { hostSecret: ownedByA.secret }),
      params(ownedByA.id),
    );
    expect((await asSecret.json()).host).toBe(true);

    const asDeputy = await getEventRoute(
      req("GET", `http://localhost/api/events/${ownedByA.id}`, { hostSecret: deputySecret }),
      params(ownedByA.id),
    );
    expect((await asDeputy.json()).host).toBe(true);

    const asStranger = await getEventRoute(
      req("GET", `http://localhost/api/events/${ownedByA.id}`, { session: b.session }),
      params(ownedByA.id),
    );
    expect(asStranger.status).toBe(200);
    const strangerData = await asStranger.json();
    expect(strangerData.host).toBe(false);
    expect(strangerData.guests).toEqual([]);
    expect(strangerData.stats).toBeNull();

    const asNobody = await getEventRoute(
      req("GET", `http://localhost/api/events/${ownedByA.id}`),
      params(ownedByA.id),
    );
    expect((await asNobody.json()).host).toBe(false);
  });

  it("PATCH settings: owner + CSRF 200, owner without CSRF 403 CSRF_FAILED, B 403, deputy 200, deputy doorPin 403, nobody 403", async () => {
    const ownerOk = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        session: a.session,
        body: { name: "Matrix renamed by owner" },
      }),
      params(ownedByA.id),
    );
    expect(ownerOk.status).toBe(200);
    expect((await getEvent(ownedByA.id))?.name).toBe("Matrix renamed by owner");

    const ownerNoCsrf = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        session: a.session,
        csrf: false,
        body: { name: "Matrix renamed without CSRF" },
      }),
      params(ownedByA.id),
    );
    expect(ownerNoCsrf.status).toBe(403);
    expect((await ownerNoCsrf.json()).code).toBe("CSRF_FAILED");
    expect((await getEvent(ownedByA.id))?.name).toBe("Matrix renamed by owner");

    const ownerWrongCsrf = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        session: a.session,
        csrf: "not-the-csrf-token",
        body: { name: "Matrix renamed with wrong CSRF" },
      }),
      params(ownedByA.id),
    );
    expect(ownerWrongCsrf.status).toBe(403);
    expect((await ownerWrongCsrf.json()).code).toBe("CSRF_FAILED");

    const stranger = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        session: b.session,
        body: { name: "Matrix renamed by B" },
      }),
      params(ownedByA.id),
    );
    expect(stranger.status).toBe(403);

    const deputyOk = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        hostSecret: deputySecret,
        body: { name: "Matrix renamed by deputy" },
      }),
      params(ownedByA.id),
    );
    expect(deputyOk.status).toBe(200);
    expect((await getEvent(ownedByA.id))?.name).toBe("Matrix renamed by deputy");

    const deputyPin = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        hostSecret: deputySecret,
        body: { doorPin: "4321" },
      }),
      params(ownedByA.id),
    );
    expect(deputyPin.status).toBe(403);
    expect((await getEvent(ownedByA.id))?.doorPin).toBeNull();

    const nobody = await patchEvent(
      req("PATCH", `http://localhost/api/events/${ownedByA.id}`, {
        body: { name: "Matrix renamed by nobody" },
      }),
      params(ownedByA.id),
    );
    expect(nobody.status).toBe(403);
  });

  it("DELETE: deputy 403 (the v2.11 tightening), B 403, owner 200 on a scratch event, nobody 403", async () => {
    const deputy = await deleteEventRoute(
      req("DELETE", `http://localhost/api/events/${ownedByA.id}`, { hostSecret: deputySecret }),
      params(ownedByA.id),
    );
    expect(deputy.status).toBe(403);
    expect(await getEvent(ownedByA.id)).toBeTruthy();

    const stranger = await deleteEventRoute(
      req("DELETE", `http://localhost/api/events/${ownedByA.id}`, { session: b.session }),
      params(ownedByA.id),
    );
    expect(stranger.status).toBe(403);

    const nobody = await deleteEventRoute(
      req("DELETE", `http://localhost/api/events/${ownedByA.id}`),
      params(ownedByA.id),
    );
    expect(nobody.status).toBe(403);

    const scratch = await makeEvent(`Matrix delete scratch ${Date.now()}`);
    expect(await claimEvent(scratch.id, a.id)).toEqual({ outcome: "claimed" });
    const owner = await deleteEventRoute(
      req("DELETE", `http://localhost/api/events/${scratch.id}`, { session: a.session }),
      params(scratch.id),
    );
    expect(owner.status).toBe(200);
    expect(await getEvent(scratch.id)).toBeUndefined();
  });

  it("GET audit: deputy 403 (the v2.11 tightening), owner 200, B 403, nobody 403", async () => {
    const deputy = await getAudit(
      req("GET", `http://localhost/api/events/${ownedByA.id}/audit`, { hostSecret: deputySecret }),
      params(ownedByA.id),
    );
    expect(deputy.status).toBe(403);

    const owner = await getAudit(
      req("GET", `http://localhost/api/events/${ownedByA.id}/audit`, { session: a.session }),
      params(ownedByA.id),
    );
    expect(owner.status).toBe(200);
    const data = await owner.json();
    expect(Array.isArray(data.audit)).toBe(true);
    expect(data.audit.some((row: { action: string }) => row.action === "event_claimed")).toBe(true);

    const stranger = await getAudit(
      req("GET", `http://localhost/api/events/${ownedByA.id}/audit`, { session: b.session }),
      params(ownedByA.id),
    );
    expect(stranger.status).toBe(403);

    const nobody = await getAudit(
      req("GET", `http://localhost/api/events/${ownedByA.id}/audit`),
      params(ownedByA.id),
    );
    expect(nobody.status).toBe(403);
  });

  it("POST deputy: deputy secret 403, owner 201 on a scratch event, B 403", async () => {
    const byDeputy = await postDeputy(
      req("POST", `http://localhost/api/events/${ownedByA.id}/deputy`, {
        hostSecret: deputySecret,
        body: { name: "Second Deputy" },
      }),
      params(ownedByA.id),
    );
    expect(byDeputy.status).toBe(403);

    const byStranger = await postDeputy(
      req("POST", `http://localhost/api/events/${ownedByA.id}/deputy`, {
        session: b.session,
        body: { name: "B's Deputy" },
      }),
      params(ownedByA.id),
    );
    expect(byStranger.status).toBe(403);

    // A scratch event, so naming a deputy here cannot disturb the
    // deputy this describe relies on.
    const scratch = await makeEvent(`Matrix deputy scratch ${Date.now()}`);
    expect(await claimEvent(scratch.id, a.id)).toEqual({ outcome: "claimed" });
    const byOwner = await postDeputy(
      req("POST", `http://localhost/api/events/${scratch.id}/deputy`, {
        session: a.session,
        body: { name: "Scratch Deputy" },
      }),
      params(scratch.id),
    );
    expect(byOwner.status).toBe(201);
    const data = await byOwner.json();
    expect(data.deputyName).toBe("Scratch Deputy");
    expect(data.deputySecret).toBeTruthy();
  });

  it("POST guests + seating rules: deputy may manage, B and nobody may not (tenant isolation)", async () => {
    const deputyGuests = await postGuests(
      req("POST", `http://localhost/api/events/${ownedByA.id}/guests`, {
        hostSecret: deputySecret,
        body: { rows: [{ name: "Deputy Guest", partySize: 1 }] },
      }),
      params(ownedByA.id),
    );
    expect(deputyGuests.status).toBe(201);

    const strangerGuests = await postGuests(
      req("POST", `http://localhost/api/events/${ownedByA.id}/guests`, {
        session: b.session,
        body: { rows: [{ name: "B Guest", partySize: 1 }] },
      }),
      params(ownedByA.id),
    );
    expect(strangerGuests.status).toBe(403);

    const nobodyGuests = await postGuests(
      req("POST", `http://localhost/api/events/${ownedByA.id}/guests`, {
        body: { rows: [{ name: "Nobody Guest", partySize: 1 }] },
      }),
      params(ownedByA.id),
    );
    expect(nobodyGuests.status).toBe(403);

    // Seating rules: B is 403 on A's event; the deputy may add one.
    // (must_apart needs two guests — the service says so.)
    const saved = await saveGuests(ownedByA.id, [
      { name: "Rule Guest A", partySize: 1 },
      { name: "Rule Guest B", partySize: 1 },
    ]);
    const strangerRule = await postSeatingRule(
      req("POST", `http://localhost/api/events/${ownedByA.id}/seating-rules`, {
        session: b.session,
        body: { kind: "must_apart", guestAId: saved[0].id, guestBId: saved[1].id },
      }),
      params(ownedByA.id),
    );
    expect(strangerRule.status).toBe(403);

    const deputyRule = await postSeatingRule(
      req("POST", `http://localhost/api/events/${ownedByA.id}/seating-rules`, {
        hostSecret: deputySecret,
        body: { kind: "must_apart", guestAId: saved[0].id, guestBId: saved[1].id },
      }),
      params(ownedByA.id),
    );
    expect(deputyRule.status).toBe(201);

    const strangerRead = await getSeatingRules(
      req("GET", `http://localhost/api/events/${ownedByA.id}/seating-rules`, { session: b.session }),
      params(ownedByA.id),
    );
    expect(strangerRead.status).toBe(403);
  });

  it("PUT host-secret: owner + CSRF 200 and the new secret works, owner without CSRF 403, deputy 403", async () => {
    const scratch = await makeEvent(`Matrix secret scratch ${Date.now()}`);
    expect(await claimEvent(scratch.id, a.id)).toEqual({ outcome: "claimed" });
    const oldSecret = (await provisionHostSecret(scratch.id))!;

    const noCsrf = await putHostSecret(
      req("PUT", `http://localhost/api/events/${scratch.id}/host-secret`, {
        session: a.session,
        csrf: false,
        body: {},
      }),
      params(scratch.id),
    );
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");

    const deputy = await putHostSecret(
      req("PUT", `http://localhost/api/events/${ownedByA.id}/host-secret`, {
        hostSecret: deputySecret,
        body: {},
      }),
      params(ownedByA.id),
    );
    expect(deputy.status).toBe(403);

    const owner = await putHostSecret(
      req("PUT", `http://localhost/api/events/${scratch.id}/host-secret`, {
        session: a.session,
        body: {},
      }),
      params(scratch.id),
    );
    expect(owner.status).toBe(200);
    const data = await owner.json();
    expect(data.hostSecret).toBeTruthy();
    expect(data.hostSecret).not.toBe(oldSecret);
    expect(await verifyHostSecret(scratch.id, data.hostSecret)).toBe(true);
    expect(await verifyHostSecret(scratch.id, oldSecret)).toBe(false);
  });

  it("secret link + recovery still work after claiming (additive, never retired)", async () => {
    const asSecret = await getEventRoute(
      req("GET", `http://localhost/api/events/${ownedByA.id}`, { hostSecret: ownedByA.secret }),
      params(ownedByA.id),
    );
    expect((await asSecret.json()).host).toBe(true);

    // Recovery provisions a FRESH host secret (v2.7 — the old link
    // dies); the recovery code itself survives and can be used again.
    const recovered = await postRecover(
      req("POST", `http://localhost/api/events/${ownedByA.id}/recover`, {
        body: { recoveryCode: ownedByA.recoveryCode },
      }),
      params(ownedByA.id),
    );
    expect(recovered.status).toBe(200);
    const data = await recovered.json();
    expect(data.hostSecret).toBeTruthy();
    expect(data.hostSecret).not.toBe(ownedByA.secret);
    expect(await verifyHostSecret(ownedByA.id, data.hostSecret)).toBe(true);
    expect(await verifyHostSecret(ownedByA.id, ownedByA.secret)).toBe(false);
    // The fixture tracks the CURRENT secret from here on (later
    // tests claim with it).
    ownedByA.secret = data.hostSecret;
    const recoveredAgain = await postRecover(
      req("POST", `http://localhost/api/events/${ownedByA.id}/recover`, {
        body: { recoveryCode: ownedByA.recoveryCode },
      }),
      params(ownedByA.id),
    );
    expect(recoveredAgain.status).toBe(200);
    ownedByA.secret = (await recoveredAgain.json()).hostSecret;
    expect(await verifyHostSecret(ownedByA.id, ownedByA.secret)).toBe(true);
  });

  it("POST claim: B with a valid secret on A-owned 409 ALREADY_CLAIMED, wrong secret 403, no proof 403, demo 403", async () => {
    const byStranger = await postClaim(
      req("POST", `http://localhost/api/events/${ownedByA.id}/claim`, {
        session: b.session,
        body: { secret: ownedByA.secret },
      }),
      params(ownedByA.id),
    );
    expect(byStranger.status).toBe(409);
    expect((await byStranger.json()).code).toBe("ALREADY_CLAIMED");

    const wrongSecret = await postClaim(
      req("POST", `http://localhost/api/events/${unowned.id}/claim`, {
        session: b.session,
        body: { secret: "not-the-secret" },
      }),
      params(unowned.id),
    );
    expect(wrongSecret.status).toBe(403);
    expect((await wrongSecret.json()).code).toBe("WRONG_SECRET");

    const noProof = await postClaim(
      req("POST", `http://localhost/api/events/${unowned.id}/claim`, {
        session: b.session,
        body: {},
      }),
      params(unowned.id),
    );
    expect(noProof.status).toBe(403);

    await ensureDemoSeeded();
    const demo = await postClaim(
      req("POST", `http://localhost/api/events/${DEMO_EVENT_ID}/claim`, {
        session: a.session,
        body: { secret: "anything" },
      }),
      params(DEMO_EVENT_ID),
    );
    expect(demo.status).toBe(403);
  });

  it("POST claim with the recovery code claims an unowned event, and without CSRF it is 403 CSRF_FAILED", async () => {
    const noCsrf = await postClaim(
      req("POST", `http://localhost/api/events/${unowned.id}/claim`, {
        session: b.session,
        csrf: false,
        body: { recoveryCode: unowned.recoveryCode },
      }),
      params(unowned.id),
    );
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");

    const ok = await postClaim(
      req("POST", `http://localhost/api/events/${unowned.id}/claim`, {
        session: b.session,
        body: { recoveryCode: unowned.recoveryCode },
      }),
      params(unowned.id),
    );
    expect(ok.status).toBe(200);
    const data = await ok.json();
    expect(data.claimed).toBe(true);
    expect(data.alreadyOwned).toBe(false);
    // B now owns it: B sees host data, A does not.
    const asB = await getEventRoute(
      req("GET", `http://localhost/api/events/${unowned.id}`, { session: b.session }),
      params(unowned.id),
    );
    expect((await asB.json()).host).toBe(true);
    const asA = await getEventRoute(
      req("GET", `http://localhost/api/events/${unowned.id}`, { session: a.session }),
      params(unowned.id),
    );
    expect((await asA.json()).host).toBe(false);
  });
});

describe("auth routes", () => {
  it("register refuses a duplicate email with 409 ACCOUNT_EXISTS, and login is the same 401 for unknown email and wrong password", async () => {
    const email = uniq("dup");
    const first = await registerAccount(email);
    expect(first.resetCode).toBeTruthy();
    const dup = await postRegister(
      req("POST", "http://localhost/api/auth/register", { body: { email, password: PASSWORD } }),
    );
    expect(dup.status).toBe(409);
    expect((await dup.json()).code).toBe("ACCOUNT_EXISTS");

    const wrongPass = await postLogin(
      req("POST", "http://localhost/api/auth/login", { body: { email, password: "wrong-password-1" } }),
    );
    expect(wrongPass.status).toBe(401);
    expect((await wrongPass.json()).code).toBe("INVALID_CREDENTIALS");

    const unknown = await postLogin(
      req("POST", "http://localhost/api/auth/login", {
        body: { email: uniq("unknown"), password: "wrong-password-1" },
      }),
    );
    expect(unknown.status).toBe(401);
    expect((await unknown.json()).code).toBe("INVALID_CREDENTIALS");

    const ok = await postLogin(
      req("POST", "http://localhost/api/auth/login", { body: { email, password: PASSWORD } }),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).account.email).toBe(email);
  });

  it("per-email login bucket: 5 wrong logins from different IPs, then the 6th is 429 — a different email is unaffected", async () => {
    const email = uniq("bucket");
    await registerAccount(email);
    for (let i = 0; i < 5; i++) {
      const res = await postLogin(
        req("POST", "http://localhost/api/auth/login", {
          body: { email, password: "wrong-password-1" },
        }),
      );
      expect(res.status, `attempt ${i + 1}`).toBe(401);
    }
    const sixth = await postLogin(
      req("POST", "http://localhost/api/auth/login", { body: { email, password: "wrong-password-1" } }),
    );
    expect(sixth.status).toBe(429);
    // A different email from the same IP is a different bucket.
    const other = await postLogin(
      req("POST", "http://localhost/api/auth/login", {
        ip: "203.0.113.250",
        body: { email: uniq("bucket-other"), password: "wrong-password-1" },
      }),
    );
    expect(other.status).toBe(401);
  });

  it("me: anonymous is signedIn false, signed-in lists the account and its owned events", async () => {
    const anon = await getMe(req("GET", "http://localhost/api/auth/me"));
    expect((await anon.json()).signedIn).toBe(false);

    const { id, session } = await registerAccount(uniq("me"));
    const ev = await makeEvent(`Me owned ${Date.now()}`);
    expect(await claimEvent(ev.id, id)).toEqual({ outcome: "claimed" });
    const mine = await getMe(req("GET", "http://localhost/api/auth/me", { session }));
    const data = await mine.json();
    expect(data.signedIn).toBe(true);
    expect(data.account.id).toBe(id);
    expect(data.events.some((e: { id: string }) => e.id === ev.id)).toBe(true);
  });

  it("logout without CSRF is 403; with CSRF it signs out and the session is dead afterwards", async () => {
    const { session } = await registerAccount(uniq("logout"));
    const noCsrf = await postLogout(
      req("POST", "http://localhost/api/auth/logout", { session, csrf: false }),
    );
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");
    // Still signed in after the failed logout.
    expect((await (await getMe(req("GET", "http://localhost/api/auth/me", { session }))).json()).signedIn).toBe(true);

    const ok = await postLogout(req("POST", "http://localhost/api/auth/logout", { session }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).signedOut).toBe(true);
    expect((await (await getMe(req("GET", "http://localhost/api/auth/me", { session }))).json()).signedIn).toBe(false);
  });

  it("sessions: list shows my sessions, revoking another account's session is 404, revoking my own works", async () => {
    const a = await registerAccount(uniq("sess-a"));
    const b = await registerAccount(uniq("sess-b"));
    // A second session for A (another device).
    const { token, csrfToken } = await createSession(a.id, "Second device");
    const second: SessionCreds = { token, csrf: csrfToken };

    const list = await getSessions(req("GET", "http://localhost/api/auth/sessions", { session: a.session }));
    expect(list.status).toBe(200);
    const sessions = (await list.json()).sessions;
    expect(sessions.length).toBeGreaterThanOrEqual(2);
    expect(sessions.some((s: { current: boolean }) => s.current)).toBe(true);
    const otherId = sessions.find((s: { current: boolean }) => !s.current)!.id;

    // B cannot revoke A's session — it reads as "not found", never
    // as "someone else's".
    const byB = await deleteSession(
      req("DELETE", `http://localhost/api/auth/sessions/${otherId}`, { session: b.session }),
      { params: Promise.resolve({ id: otherId }) },
    );
    expect(byB.status).toBe(404);
    expect((await byB.json()).code).toBe("SESSION_NOT_FOUND");

    const byA = await deleteSession(
      req("DELETE", `http://localhost/api/auth/sessions/${otherId}`, { session: a.session }),
      { params: Promise.resolve({ id: otherId }) },
    );
    expect(byA.status).toBe(200);
    expect((await byA.json()).revoked).toBe(true);
    // The revoked session is dead: its cookie no longer signs in.
    expect(
      (await (await getMe(req("GET", "http://localhost/api/auth/me", { session: second }))).json()).signedIn,
    ).toBe(false);
    // A's original session still works.
    expect(
      (await (await getMe(req("GET", "http://localhost/api/auth/me", { session: a.session }))).json()).signedIn,
    ).toBe(true);
  });

  it("reset: wrong code 403 WRONG_RESET_CODE, right code 200 — old password dies, new one works, sessions die", async () => {
    const email = uniq("reset-route");
    const { session, resetCode } = await registerAccount(email);
    const wrong = await postReset(
      req("POST", "http://localhost/api/auth/reset", {
        body: { email, resetCode: "WRONG-CODE-1234", newPassword: "new-password-123" },
      }),
    );
    expect(wrong.status).toBe(403);
    expect((await wrong.json()).code).toBe("WRONG_RESET_CODE");

    const ok = await postReset(
      req("POST", "http://localhost/api/auth/reset", {
        body: { email, resetCode, newPassword: "new-password-123" },
      }),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).reset).toBe(true);

    const oldLogin = await postLogin(
      req("POST", "http://localhost/api/auth/login", { body: { email, password: PASSWORD } }),
    );
    expect(oldLogin.status).toBe(401);
    const newLogin = await postLogin(
      req("POST", "http://localhost/api/auth/login", { body: { email, password: "new-password-123" } }),
    );
    expect(newLogin.status).toBe(200);
    // The pre-reset session is dead.
    expect(
      (await (await getMe(req("GET", "http://localhost/api/auth/me", { session }))).json()).signedIn,
    ).toBe(false);
  });

  it("per-account rate-limit keying: A fills the auth bucket 10x from one IP, then 429s — B from the same IP still gets 200", async () => {
    const a = await registerAccount(uniq("rl-a"));
    const b = await registerAccount(uniq("rl-b"));
    const sharedIp = "198.51.100.77";
    for (let i = 0; i < 10; i++) {
      const res = await postResetCode(
        req("POST", "http://localhost/api/auth/reset-code", { ip: sharedIp, session: a.session, body: {} }),
      );
      expect(res.status, `A call ${i + 1}`).toBe(200);
    }
    const eleventh = await postResetCode(
      req("POST", "http://localhost/api/auth/reset-code", { ip: sharedIp, session: a.session, body: {} }),
    );
    expect(eleventh.status).toBe(429);
    // B shares the IP but not the bucket: the key is the account.
    const bFirst = await postResetCode(
      req("POST", "http://localhost/api/auth/reset-code", { ip: sharedIp, session: b.session, body: {} }),
    );
    expect(bFirst.status).toBe(200);
  });
});
