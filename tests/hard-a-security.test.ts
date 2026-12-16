/**
 * Hardening slice A — regression tests for the audit fixes:
 * login timing enumeration, malformed password-hash params,
 * unparseable session/step-up expiry (fail-closed, never immortal),
 * login-CSRF Origin check on credential POSTs, unbounded JSON
 * bodies on approvals/host-secret/host-exchange, and the two
 * host reads that had no rate limit (panel-context, hall photo).
 * Scratch DB only; flags stay OFF (Better Auth exercised through
 * its env parameter, never flipped in process env).
 */
import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { makeEvent, useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import {
  authenticateAccount, createAccount, createSession,
  hashPassword, verifyPassword, verifySessionToken,
} from "@/lib/host-accounts";
import { resolveBetterSession } from "@/lib/shared/better-session";
import { crossSiteOrigin } from "@/lib/auth-middleware";
import { hasFreshStepUp } from "@/features/access";
import { POST as postLogin } from "@/app/api/auth/login/route";
import { POST as postApprovals } from "@/app/api/events/[id]/approvals/route";
import { POST as postHostSecret } from "@/app/api/events/[id]/host-secret/route";
import { POST as postHostExchange } from "@/app/api/events/[id]/host-exchange/route";
import { GET as getPanelContext } from "@/app/api/ai/panel-context/route";
import { GET as getHallPhoto } from "@/app/api/halls/[id]/photo/route";

await useTempDb();

let ipCounter = 1;
function req(method: string, url: string, opts: {
  body?: string; headers?: Record<string, string>;
} = {}): NextRequest {
  const ip = `198.51.100.${(ipCounter++ % 250) + 1}`;
  return new NextRequest(new URL(url), {
    method,
    headers: {
      "x-vercel-forwarded-for": ip, "x-forwarded-for": ip,
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...opts.headers,
    },
    body: opts.body,
  });
}
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const sha256 = (v: string) => crypto.createHash("sha256").update(v, "utf8").digest("hex");

let accountId: string;
let sessionId: string;
let eventId: string;

beforeAll(async () => {
  const { account } = await createAccount("hard-a@example.com", "correct-horse-battery-staple");
  accountId = account.id;
  sessionId = (await createSession(account.id)).session.id;
  eventId = (await makeEvent("Hard A Night")).id;
});

describe("password verification hardening", () => {
  it("real hash verifies; wrong password and malformed rows refuse", async () => {
    const stored = await hashPassword("correct-horse-battery-staple");
    expect(await verifyPassword("correct-horse-battery-staple", stored)).toBe(true);
    expect(await verifyPassword("wrong-password-entirely", stored)).toBe(false);
    const parts = stored.split("$");
    // Weakened / inflated scrypt params are never honoured.
    for (const n of ["2", "1048576"]) {
      const tampered = [...parts]; tampered[2] = n;
      expect(await verifyPassword("correct-horse-battery-staple", tampered.join("$"))).toBe(false);
    }
    // Short salt / short key rows refuse instead of comparing tiny.
    const shortKey = [...parts]; shortKey[6] = "ab".repeat(4);
    expect(await verifyPassword("correct-horse-battery-staple", shortKey.join("$"))).toBe(false);
    const shortSalt = [...parts]; shortSalt[5] = "ab";
    expect(await verifyPassword("correct-horse-battery-staple", shortSalt.join("$"))).toBe(false);
  });

  it("unknown email pays scrypt cost (no timing enumeration)", async () => {
    const started = Date.now();
    expect(await authenticateAccount("nobody-hard-a@example.com", "whatever-password-1")).toBeNull();
    expect(Date.now() - started).toBeGreaterThanOrEqual(10);
    expect(await authenticateAccount("hard-a@example.com", "wrong-password-entirely")).toBeNull();
    expect((await authenticateAccount("hard-a@example.com", "correct-horse-battery-staple"))?.id)
      .toBe(accountId);
  });
});

describe("expiry fails closed", () => {
  it("legacy session with unparseable expiry is dead, not immortal", async () => {
    const token = "hard-a-invalid-expiry-token";
    const db = await getDb();
    await db.prepare(
      `INSERT INTO host_sessions (id, account_id, token_hash, csrf_hash, expires_at, created_at, last_seen_at, device_label)
       VALUES (?, ?, ?, ?, 'not-a-date', ?, ?, NULL)`,
    ).run("hard-a-bad-session", accountId, sha256(token), sha256("csrf"),
      new Date().toISOString(), new Date().toISOString());
    expect(await verifySessionToken(token)).toBeNull();
  });

  it("better-auth session with unparseable expiry is dead", async () => {
    const db = await getDb();
    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO auth_sessions (id, account_id, token, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, 'not-a-date', ?, ?)`,
    ).run("hard-a-ba-session", accountId, "hard-a-ba-token", now, now);
    const reader = {
      cookies: { get: (name: string) =>
        name === "better-auth.session_token" ? { value: "hard-a-ba-token.sig" } : undefined },
    };
    expect(await resolveBetterSession(reader, { AUTH_BETTER_ENABLED: "on" })).toBeNull();
    // Flag off stays off regardless.
    expect(await resolveBetterSession(reader, {})).toBeNull();
  });

  it("future or invalid step-up stamps never satisfy; fresh does", async () => {
    const db = await getDb();
    const stamp = async (value: string | null) => {
      await db.prepare(`UPDATE host_sessions SET step_up_at = ?, step_up_method = 'password' WHERE id = ?`)
        .run(value, sessionId);
    };
    await stamp(new Date(Date.now() + 60 * 60 * 1000).toISOString());
    expect(await hasFreshStepUp(sessionId)).toBe(false);
    await stamp("not-a-date");
    expect(await hasFreshStepUp(sessionId)).toBe(false);
    await stamp(new Date().toISOString());
    expect(await hasFreshStepUp(sessionId)).toBe(true);
    await stamp(null);
  });
});

describe("login-CSRF Origin check", () => {
  it("crossSiteOrigin: foreign refuses, same/absent pass, garbage refuses", () => {
    const mk = (origin?: string) => req("POST", "http://x/api/auth/login",
      origin ? { headers: { origin, host: "x" } } : { headers: { host: "x" } });
    expect(crossSiteOrigin(mk("https://evil.example"))).toBe(true);
    expect(crossSiteOrigin(mk("http://x"))).toBe(false);
    expect(crossSiteOrigin(mk())).toBe(false);
    expect(crossSiteOrigin(mk("not a url"))).toBe(true);
  });

  it("login POST from a foreign Origin is 403 CSRF_FAILED before credentials", async () => {
    const body = JSON.stringify({ email: "hard-a@example.com", password: "correct-horse-battery-staple" });
    const foreign = await postLogin(req("POST", "http://x/api/auth/login",
      { body, headers: { origin: "https://evil.example", host: "x" } }));
    expect(foreign.status).toBe(403);
    expect((await foreign.json()).code).toBe("CSRF_FAILED");
    // Same-origin and no-Origin callers keep today's behaviour.
    const same = await postLogin(req("POST", "http://x/api/auth/login",
      { body: JSON.stringify({ email: "hard-a@example.com", password: "wrong-password-entirely" }),
        headers: { origin: "http://x", host: "x" } }));
    expect(same.status).toBe(401);
  });
});

describe("bounded JSON bodies", () => {
  it("oversized approvals/host-secret/host-exchange bodies are 413", async () => {
    const big = JSON.stringify({ pad: "x".repeat(32 * 1024) });
    expect((await postApprovals(
      req("POST", `http://x/api/events/${eventId}/approvals`, { body: big }), p(eventId),
    )).status).toBe(413);
    expect((await postHostSecret(
      req("POST", `http://x/api/events/${eventId}/host-secret`, { body: big }), p(eventId),
    )).status).toBe(413);
    expect((await postHostExchange(
      req("POST", `http://x/api/events/${eventId}/host-exchange`, { body: big }), p(eventId),
    )).status).toBe(413);
  });

  it("normal-sized invalid secret still answers the same 403", async () => {
    const res = await postHostExchange(
      req("POST", `http://x/api/events/${eventId}/host-exchange`,
        { body: JSON.stringify({ secret: "not-the-secret" }) }), p(eventId));
    expect(res.status).toBe(403);
    // Empty body = renew attempt without a cookie = same 403.
    const empty = await postHostExchange(
      req("POST", `http://x/api/events/${eventId}/host-exchange`, { body: "" }), p(eventId));
    expect(empty.status).toBe(403);
  });
});

describe("rate-limited host reads keep their contracts", () => {
  it("panel-context anonymous still answers visible:false (200)", async () => {
    const res = await getPanelContext(req("GET", `http://x/api/ai/panel-context?eventId=${eventId}`));
    expect(res.status).toBe(200);
    expect((await res.json()).visible).toBe(false);
  });

  it("hall photo anonymous still answers 401", async () => {
    const res = await getHallPhoto(req("GET", "http://x/api/halls/nope/photo"), p("nope"));
    expect(res.status).toBe(401);
  });
});
