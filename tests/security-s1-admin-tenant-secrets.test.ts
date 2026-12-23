/**
 * Security lane S1 — admin/tenant/secrets negative tests.
 *
 * Attack classes pinned here:
 *  1. Secret leakage into logs: the redactSecrets funnel must kill
 *     credential shapes that are NOT the 43-char base64url token —
 *     `Authorization: Bearer <cron/webhook secret>`, a database URL
 *     with an embedded password, JSON `hostSecret`/`guestToken`/
 *     `apiKey` fields, `x-api-key:` headers and `sk-…` provider
 *     keys. (Before the S1 fix, `Authorization: Bearer X` redacted
 *     only the word "Bearer" and left X in the log line.)
 *  2. Anonymous + signed-in non-operator refusal on every operator
 *     route the older access-operator suite does not enumerate
 *     (overview, metrics, erasure queue/action, activation codes,
 *     host-secret recovery, support access list/grant/use/revoke).
 *  3. Privilege escalation by mass assignment: registering with
 *     is_operator/isOperator/role fields never mints an operator.
 *  4. Cross-tenant IDOR on account-only event sub-routes that take
 *     an event id (client-label write, publish) — B gets 404/403
 *     on A's event and A's state is unchanged.
 * Scratch DB only (useTempDb); no live data, no real secrets —
 * every credential below is a synthetic fixture string.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { redactSecrets } from "@/lib/logger";
import { scrubForSentry } from "@/lib/sentry";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { GET as overviewRoute } from "@/app/api/operator/overview/route";
import { GET as metricsRoute } from "@/app/api/operator/metrics/route";
import { GET as erasureQueueRoute } from "@/app/api/operator/erasure/route";
import { POST as erasureActionRoute } from "@/app/api/operator/erasure/[id]/route";
import { POST as activationCodesRoute } from "@/app/api/operator/activation-codes/route";
import { POST as hostSecretRecoveryRoute } from "@/app/api/operator/events/[id]/host-secret-recovery/route";
import {
  GET as supportListRoute, POST as supportGrantRoute,
} from "@/app/api/operator/support-access/route";
import {
  GET as supportUseRoute, POST as supportRevokeRoute,
} from "@/app/api/operator/support-access/[id]/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { PUT as clientLabelRoute } from "@/app/api/events/[id]/client-label/route";
import { POST as publishRoute } from "@/app/api/events/[id]/publish/route";
import { makeEvent, useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
const nextIp = () => `198.51.104.${(ip++ % 250) + 1}`;

function req(method: string, url: string, opts: {
  body?: unknown; cookie?: string; csrf?: string;
} = {}) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method, headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

interface Actor { accountId: string; cookie: string; csrf: string }
async function actor(): Promise<Actor> {
  const { account } = await createAccount(`${randomUUID()}@example.com`, PASSWORD);
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
    csrf: csrfToken,
  };
}

beforeEach(async () => {
  await useTempDb();
});

describe("S1 secret leakage: log redaction beyond the 43-char shape", () => {
  it("redacts the credential after Bearer, not just the word Bearer", () => {
    const secret = "cron-fixture-secret-9f8e7d6c";
    const out = redactSecrets(`cron call failed Authorization: Bearer ${secret} retry`);
    expect(out).not.toContain(secret);
    expect(out).toContain("[REDACTED]");
    const bare = redactSecrets(`header was Bearer ${secret}`);
    expect(bare).not.toContain(secret);
    // The Sentry envelope scrubber is the same funnel, not a
    // weaker duplicate (S1: it had the identical Bearer hole).
    expect(scrubForSentry(`Authorization: Bearer ${secret}`)).not.toContain(secret);
  });

  it("redacts the password inside a database URL, keeps host diagnosable", () => {
    const out = redactSecrets(
      "connect failed postgres://appuser:db-fixture-pass@db.example.internal:5432/prod sslmode=require",
    );
    expect(out).not.toContain("db-fixture-pass");
    expect(out).toContain("db.example.internal");
  });

  it("redacts JSON credential fields (hostSecret/guestToken/apiKey)", () => {
    const out = redactSecrets(
      '{"hostSecret":"hs-fixture-value","guestToken":"gt-fixture-value","apiKey":"ak-fixture-value","eventId":"evt-1"}',
    );
    expect(out).not.toContain("hs-fixture-value");
    expect(out).not.toContain("gt-fixture-value");
    expect(out).not.toContain("ak-fixture-value");
    expect(out).toContain("evt-1");
  });

  it("redacts x-api-key headers and sk- provider key shapes", () => {
    const out = redactSecrets(
      "upstream 401 x-api-key: provider-fixture-key-123 and key sk-fixtureproviderkey1234567890 rejected",
    );
    expect(out).not.toContain("provider-fixture-key-123");
    expect(out).not.toContain("sk-fixtureproviderkey1234567890");
  });

  it("redacts bare activation/recovery codes and session/csrf cookie values", () => {
    // Activation code: 4 groups of 4 (activation.ts generateCode);
    // recovery code: 3 groups of 4 (host-recovery.ts) — both are
    // single-use credentials, neither is 43-char base64url.
    const activation = "ABCD-EFGH-JKMN-PQRS";
    const recovery = "ABCD-EFGH-JKMN";
    expect(redactSecrets(`issued ${activation} for event evt-1`))
      .not.toContain(activation);
    expect(redactSecrets(`recovery ${recovery} shown once`))
      .not.toContain(recovery);
    // Cookie values redact by key name whatever their shape, the
    // same rule Bearer already follows.
    const cookies = redactSecrets(
      "si_session=fixture-session-value; si_csrf=fixture-csrf-value; lang=ar");
    expect(cookies).not.toContain("fixture-session-value");
    expect(cookies).not.toContain("fixture-csrf-value");
    expect(cookies).toContain("lang=ar");
    // A UUID stays diagnosable: its 4-char groups are not codes.
    const uuid = "83581d90-a4b0-488c-aacb-6af1fe345454";
    expect(redactSecrets(`event ${uuid} failed`)).toContain(uuid);
  });

  it("still leaves ordinary diagnostic text untouched", () => {
    const msg = "publish failed for event evt-1 code VALIDATION_FAILED after 120ms";
    expect(redactSecrets(msg)).toBe(msg);
  });
});

describe("S1 operator gate: routes the older suite does not enumerate", () => {
  it("anonymous and non-operator get flat 403 OPERATOR_REQUIRED everywhere", async () => {
    const host = await actor();
    const p = (id: string) => ({ params: Promise.resolve({ id }) });
    const calls: [string, (a?: Actor) => Promise<Response>][] = [
      ["overview", (a) => overviewRoute(req("GET", "http://localhost/api/operator/overview", a))],
      ["metrics", (a) => metricsRoute(req("GET", "http://localhost/api/operator/metrics", a))],
      ["erasure queue", (a) => erasureQueueRoute(req("GET", "http://localhost/api/operator/erasure", a))],
      ["erasure action", (a) => erasureActionRoute(
        req("POST", "http://localhost/api/operator/erasure/x", { ...a, body: {} }), p("x"))],
      ["activation codes", (a) => activationCodesRoute(
        req("POST", "http://localhost/api/operator/activation-codes", { ...a, body: {} }))],
      ["host-secret recovery", (a) => hostSecretRecoveryRoute(
        req("POST", "http://localhost/api/operator/events/x/host-secret-recovery", { ...a, body: {} }), p("x"))],
      ["support list", (a) => supportListRoute(req("GET", "http://localhost/api/operator/support-access", a))],
      ["support grant", (a) => supportGrantRoute(
        req("POST", "http://localhost/api/operator/support-access", { ...a, body: {} }))],
      ["support use", (a) => supportUseRoute(
        req("GET", "http://localhost/api/operator/support-access/x", a), p("x"))],
      ["support revoke", (a) => supportRevokeRoute(
        req("POST", "http://localhost/api/operator/support-access/x", { ...a, body: {} }), p("x"))],
    ];
    for (const [name, call] of calls) {
      // Activation codes additionally hide behind the access-funnel
      // flag: flag off answers 404 (route does not exist) before
      // the operator gate — equally a refusal, never a code.
      const refused = name === "activation codes" ? [403, 404] : [403];
      const anon = await call();
      expect(refused, `anonymous ${name}`).toContain(anon.status);
      if (anon.status === 403) {
        expect((await anon.json()).code, `anonymous ${name}`).toBe("OPERATOR_REQUIRED");
      }
      const asHost = await call(host);
      expect(refused, `non-operator ${name}`).toContain(asHost.status);
      if (asHost.status === 403) {
        expect((await asHost.json()).code, `non-operator ${name}`).toBe("OPERATOR_REQUIRED");
      }
    }
  });
});

describe("S1 privilege escalation: mass assignment at register", () => {
  it("is_operator/isOperator/role in the register body never mint an operator", async () => {
    const email = `${randomUUID()}@example.com`;
    const res = await registerRoute(req("POST", "http://localhost/api/auth/register", {
      body: {
        email, password: PASSWORD,
        is_operator: 1, isOperator: true, role: "operator", operator: true,
      },
    }));
    // Strict schema refusal (400) or a plain account (201) are both
    // safe; an operator account is not.
    expect([201, 400]).toContain(res.status);
    const db = await getDb();
    const row = (await db.prepare(
      `SELECT is_operator FROM host_accounts WHERE email = ?`,
    ).get(email)) as { is_operator: number } | undefined;
    if (row) expect(row.is_operator).toBe(0);
    const ops = (await db.prepare(
      `SELECT COUNT(*) AS n FROM host_accounts WHERE is_operator = 1`,
    ).get()) as { n: number };
    expect(ops.n).toBe(0);
  });
});

describe("S1 tenant IDOR: account-only event sub-routes", () => {
  it("B cannot write A's client label or publish A's event", async () => {
    const a = await actor();
    const b = await actor();
    const event = await makeEvent("A Night S1");
    await claimEvent(event.id, a.accountId);
    const p = { params: Promise.resolve({ id: event.id }) };

    const label = await clientLabelRoute(
      req("PUT", `http://localhost/api/events/${event.id}/client-label`, {
        cookie: b.cookie, csrf: b.csrf, body: { label: "stolen" },
      }), p);
    expect(label.status).toBe(404);

    const publish = await publishRoute(
      req("POST", `http://localhost/api/events/${event.id}/publish`, {
        cookie: b.cookie, csrf: b.csrf,
      }), p);
    expect([403, 404]).toContain(publish.status);

    const anonLabel = await clientLabelRoute(
      req("PUT", `http://localhost/api/events/${event.id}/client-label`, {
        body: { label: "anon" },
      }), p);
    expect([401, 403]).toContain(anonLabel.status);
  });
});
