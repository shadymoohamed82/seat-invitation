/**
 * Access-control slice 4 + atlas W2-02 — operator surface:
 * grant / revoke / refund / extend / cap-change / move, ledger,
 * audit, host own pass history, step-up (passkey-satisfiable).
 *
 * Locked semantics: Shady alone (is_operator DB flag, never a UI
 * grant, no secret URL); every mutation needs a typed reason, a
 * fresh step-up, and lands in the append-only audit log; no guest
 * data is reachable from any operator read; refund execution
 * follows slice 3's refundPolicy and guest protection is
 * structural (a revoked/refunded published night still opens for
 * guests); cap raise reconciles overflow debt; operator passkey
 * is mandatory before the lock goes live — password step-up is
 * refused once ACCESS_LOCK_MODE=enforce (go-live gate, named).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  evaluateAccess,
  getCapReconcileState,
  grantPass,
  listHostPassHistory,
  listOperatorAudit,
  listOperatorLedger,
  movePass,
  operatorStepUpGate,
  publishEvent,
  revokePass,
  searchOperatorAccounts,
  setPassCap,
  extendPass,
  STEP_UP_TTL_MS,
} from "@/features/access";
import { POST as stepUpRoute } from "@/app/api/operator/step-up/route";
import { POST as grantRoute } from "@/app/api/operator/passes/route";
import { POST as passActionRoute } from "@/app/api/operator/passes/[id]/route";
import { GET as ledgerRoute } from "@/app/api/operator/ledger/route";
import { GET as auditRoute } from "@/app/api/operator/audit/route";
import { GET as searchRoute } from "@/app/api/operator/search/route";
import { GET as hostPassesRoute } from "@/app/api/account/passes/route";
import { makeEvent, useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
const nextIp = () => `198.51.103.${(ip++ % 250) + 1}`;

function req(method: string, url: string, opts: { body?: unknown; cookie?: string; csrf?: string } = {}) {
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

interface Actor { accountId: string; email: string; cookie: string; csrf: string }
async function actor(operator = false): Promise<Actor> {
  const email = `${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PASSWORD);
  if (operator) {
    // The ONLY way is_operator is ever set: direct DB action.
    await (await getDb()).prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test device");
  return { accountId: account.id, email, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}

async function stepUp(a: Actor, password = PASSWORD) {
  return stepUpRoute(req("POST", "http://localhost/api/operator/step-up", {
    body: { method: "password", password }, cookie: a.cookie, csrf: a.csrf,
  }));
}
async function grant(a: Actor, body: Record<string, unknown>) {
  return grantRoute(req("POST", "http://localhost/api/operator/passes", {
    body, cookie: a.cookie, csrf: a.csrf,
  }));
}
async function act(a: Actor, passId: string, body: Record<string, unknown>) {
  return passActionRoute(
    req("POST", `http://localhost/api/operator/passes/${passId}`, { body, cookie: a.cookie, csrf: a.csrf }),
    { params: Promise.resolve({ id: passId }) },
  );
}
async function auditRows(action?: string) {
  const db = await getDb();
  const sql = action
    ? `SELECT * FROM access_audit_log WHERE action = ? ORDER BY created_at`
    : `SELECT * FROM access_audit_log ORDER BY created_at`;
  return (await db.prepare(sql).all(...(action ? [action] : []))) as Record<string, unknown>[];
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.restoreAllMocks();
});

describe("operator gate — non-operator 403 on every operator route", () => {
  it("anonymous and signed-in non-operator are refused everywhere; host history is own-only", async () => {
    const host = await actor();
    const routes: [string, () => Promise<Response>][] = [
      ["step-up", () => stepUpRoute(req("POST", "http://localhost/api/operator/step-up", { body: { method: "password", password: PASSWORD } }))],
      ["grant", () => grantRoute(req("POST", "http://localhost/api/operator/passes", { body: {} }))],
      ["pass action", () => passActionRoute(req("POST", "http://localhost/api/operator/passes/x", { body: {} }), { params: Promise.resolve({ id: "x" }) })],
      ["ledger", () => ledgerRoute(req("GET", "http://localhost/api/operator/ledger"))],
      ["audit", () => auditRoute(req("GET", "http://localhost/api/operator/audit"))],
      ["search", () => searchRoute(req("GET", "http://localhost/api/operator/search?q=a"))],
    ];
    for (const [name, call] of routes) {
      const anon = await call();
      expect(anon.status, `anonymous ${name}`).toBe(403);
      expect((await anon.json()).code).toBe("OPERATOR_REQUIRED");
    }
    // Signed-in host (not operator): same refusal, every route.
    const asHost: [string, () => Promise<Response>][] = [
      ["step-up", () => stepUp(host)],
      ["grant", () => grant(host, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "self grant" })],
      ["pass action", () => act(host, "x", { action: "revoke", reason: "self" })],
      ["ledger", () => ledgerRoute(req("GET", "http://localhost/api/operator/ledger", { cookie: host.cookie }))],
      ["audit", () => auditRoute(req("GET", "http://localhost/api/operator/audit", { cookie: host.cookie }))],
      ["search", () => searchRoute(req("GET", "http://localhost/api/operator/search?q=a", { cookie: host.cookie }))],
    ];
    for (const [name, call] of asHost) {
      const res = await call();
      expect(res.status, `host ${name}`).toBe(403);
      expect((await res.json()).code).toBe("OPERATOR_REQUIRED");
    }
    // No pass was minted by any of that.
    const db = await getDb();
    const count = (await db.prepare(`SELECT COUNT(*) AS n FROM event_passes`).get()) as { n: number };
    expect(count.n).toBe(0);
  });

  it("operator mutation without CSRF is refused; without step-up is STEP_UP_REQUIRED", async () => {
    const op = await actor(true);
    const host = await actor();
    const noCsrf = await grantRoute(req("POST", "http://localhost/api/operator/passes", {
      body: { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" },
      cookie: op.cookie,
    }));
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).code).toBe("CSRF_FAILED");
    const noStep = await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" });
    expect(noStep.status).toBe(403);
    expect((await noStep.json()).code).toBe("STEP_UP_REQUIRED");
  });
});

describe("step-up — passkey-satisfiable shape, go-live gate named", () => {
  it("wrong password refused; right password stamps the session for STEP_UP_TTL_MS", async () => {
    const op = await actor(true);
    const wrong = await stepUp(op, "not-the-password-123");
    expect(wrong.status).toBe(401);
    expect((await wrong.json()).code).toBe("INVALID_CREDENTIALS");
    const ok = await stepUp(op);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.method).toBe("password");
    expect(new Date(body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(STEP_UP_TTL_MS);
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("passkey method is honestly unavailable until auth lands — never faked", async () => {
    const op = await actor(true);
    const res = await stepUpRoute(req("POST", "http://localhost/api/operator/step-up", {
      body: { method: "passkey", assertion: "forged" }, cookie: op.cookie, csrf: op.csrf,
    }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("OPERATOR_PASSKEY_REQUIRED");
    // And it stamped nothing: a grant still needs step-up.
    const host = await actor();
    const g = await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" });
    expect((await g.json()).code).toBe("STEP_UP_REQUIRED");
  });

  it("GO-LIVE GATE: password step-up is refused once the lock enforces (passkey mandatory before lock live)", async () => {
    expect(operatorStepUpGate({ mode: "off", method: "password" }).allowed).toBe(true);
    expect(operatorStepUpGate({ mode: "shadow", method: "password" }).allowed).toBe(true);
    expect(operatorStepUpGate({ mode: "enforce", method: "password" }).allowed).toBe(false);
    expect(operatorStepUpGate({ mode: "enforce", method: "passkey" }).allowed).toBe(true);
    process.env.ACCESS_LOCK_MODE = "enforce";
    const op = await actor(true);
    const res = await stepUp(op);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("OPERATOR_PASSKEY_REQUIRED");
  });

  it("a stale step-up stamp no longer authorises a mutation", async () => {
    const op = await actor(true);
    const host = await actor();
    expect((await stepUp(op)).status).toBe(200);
    const stale = new Date(Date.now() - STEP_UP_TTL_MS - 1000).toISOString();
    await (await getDb()).prepare(`UPDATE host_sessions SET step_up_at = ? WHERE account_id = ?`).run(stale, op.accountId);
    const g = await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" });
    expect(g.status).toBe(403);
    expect((await g.json()).code).toBe("STEP_UP_REQUIRED");
  });
});

describe("grant — reason, audit, idempotency, validation", () => {
  it("grant without a reason is refused and writes nothing", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const res = await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "fiverr", sourceRef: "ord-1" });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("REASON_REQUIRED");
    expect(await auditRows("pass_granted")).toHaveLength(0);
  });

  it("grant mints an available pass with 12-month expiry and one audit row with reason", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const res = await grant(op, {
      targetAccountId: host.accountId, guestCap: 300, source: "fiverr",
      sourceRef: "ord-42", priceMinor: 9900, currency: "USD", reason: "Fiverr order paid",
    });
    expect(res.status).toBe(201);
    const { pass } = await res.json();
    expect(pass.status).toBe("available");
    expect(pass.guestCap).toBe(300);
    expect(pass.accountId).toBe(host.accountId);
    const months = (new Date(pass.expiresAt).getTime() - Date.now()) / (30 * 24 * 3600 * 1000);
    expect(months).toBeGreaterThan(11);
    expect(months).toBeLessThan(13);
    const rows = await auditRows("pass_granted");
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_account_id).toBe(op.accountId);
    expect(rows[0].actor_kind).toBe("operator");
    expect(rows[0].target_account_id).toBe(host.accountId);
    expect(rows[0].reason).toBe("Fiverr order paid");
  });

  it("replaying the same source+sourceRef grants once (idempotent)", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const body = { targetAccountId: host.accountId, guestCap: 120, source: "manual", sourceRef: "code-7", reason: "manual activation" };
    const first = await grant(op, body);
    const second = await grant(op, body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect((await second.json()).duplicate).toBe(true);
    const db = await getDb();
    const count = (await db.prepare(`SELECT COUNT(*) AS n FROM event_passes`).get()) as { n: number };
    expect(count.n).toBe(1);
    expect(await auditRows("pass_granted")).toHaveLength(1);
  });

  it("concurrent double grant and double refund move money once, audit once", async () => {
    const op = await actor(true);
    const host = await actor();
    const grantInput = {
      operatorAccountId: op.accountId, targetAccountId: host.accountId,
      guestCap: 120, source: "manual", sourceRef: "transfer-8841",
      reason: "InstaPay verified by hand",
    };
    const grants = await Promise.all([grantPass(grantInput), grantPass(grantInput)]);
    expect(grants.every((g) => g.ok)).toBe(true);
    expect(grants.filter((g) => g.ok && !g.duplicate)).toHaveLength(1);
    expect(await auditRows("pass_granted")).toHaveLength(1);
    const passId = grants[0].ok ? grants[0].pass.id : "";
    const refunds = await Promise.all([
      revokePass({ operatorAccountId: op.accountId, passId, reason: "refund verified", mode: "refund" }),
      revokePass({ operatorAccountId: op.accountId, passId, reason: "refund verified", mode: "refund" }),
    ]);
    expect(refunds.filter((r) => r.ok)).toHaveLength(1);
    expect(refunds.filter((r) => !r.ok && r.code === "PASS_STATE_CONFLICT")).toHaveLength(1);
    expect(await auditRows("pass_refunded")).toHaveLength(1);
  });

  it("unknown target, bad cap and bad source are named refusals", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const missing = await grant(op, { targetAccountId: randomUUID(), guestCap: 120, source: "manual", reason: "operator decision" });
    expect(missing.status).toBe(404);
    const badCap = await grant(op, { targetAccountId: host.accountId, guestCap: 0, source: "manual", reason: "operator decision" });
    expect(badCap.status).toBe(400);
    const badSource = await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "bitcoin", reason: "operator decision" });
    expect(badSource.status).toBe(400);
  });
});

describe("revoke / refund — slice-3 policy executed, guest protection", () => {
  async function publishedNight(cap = 120) {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const g = await grant(op, { targetAccountId: host.accountId, guestCap: cap, source: "manual", reason: "paid" });
    const { pass } = await g.json();
    const event = await makeEvent("Operator Dinner");
    await (await getDb()).prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`).run(host.accountId, event.id);
    const pub = await publishEvent({ eventId: event.id, accountId: host.accountId });
    expect(pub.ok).toBe(true);
    return { op, host, passId: pass.id as string, eventId: event.id };
  }

  it("refund before publish: full, pass refunded, audit carries policy", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const { pass } = await (await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" })).json();
    const res = await act(op, pass.id, { action: "refund", reason: "changed mind" });
    expect(res.status).toBe(200);
    expect((await res.json()).pass.status).toBe("refunded");
    const rows = await auditRows("pass_refunded");
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBe("changed mind");
    // Refunding twice is a named conflict, not a second money move.
    const again = await act(op, pass.id, { action: "refund", reason: "again" });
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe("PASS_STATE_CONFLICT");
  });

  it("revoke of a published night with guests: guests stay protected, audit says so", async () => {
    const { op, passId, eventId } = await publishedNight();
    process.env.ACCESS_LOCK_MODE = "enforce";
    // A confirmed guest holds a live invitation.
    await (await getDb()).prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, 'Guest One', 2, ?, ?, 'CONFIRMED', 'choose', 'private', 1, ?)`,
    ).run(randomUUID(), eventId, randomUUID(), `OP-${randomUUID().slice(0, 8)}`, new Date().toISOString());
    // Core call: under enforce the ROUTE demands passkey step-up
    // (go-live gate, tested above); the policy execution is core.
    const body = await revokePass({
      operatorAccountId: op.accountId, passId, reason: "chargeback", mode: "revoke",
    });
    expect(body.ok).toBe(true);
    if (!body.ok) throw new Error("revoke refused");
    expect(body.pass.status).toBe("revoked");
    expect(body.policy.guestAccess).toBe("protected");
    // Guest/door verdict stays allowed under enforce (structural).
    const verdict = await evaluateAccess({ action: "guest_or_door", accountId: null, eventId });
    expect(verdict.allowed).toBe(true);
    expect(verdict.reasonCode).toBe("ALLOWED_GUEST_PROTECTION");
    const rows = await auditRows("pass_revoked");
    expect(JSON.parse(rows[0].after_json as string).guestAccess).toBe("protected");
  });

  it("consumed pass cannot be refunded or revoked (spent)", async () => {
    const { op, passId } = await publishedNight();
    await (await getDb()).prepare(`UPDATE event_passes SET status = 'consumed', consumed_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), passId);
    const res = await act(op, passId, { action: "refund", reason: "please" });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("PASS_STATE_CONFLICT");
  });

  it("cancelled, operator verified unsent within 14 days: manual refund, audited", async () => {
    const { op, host, passId, eventId } = await publishedNight();
    await (await getDb()).prepare(`UPDATE events SET cancelled_at = ? WHERE id = ?`).run(new Date().toISOString(), eventId);
    const res = await act(op, passId, { action: "refund", reason: "cancelled, verified unsent within 14 days of paying" });
    expect(res.status).toBe(200);
    const body = await res.json();
    // Unverified facts in code stay operator_decision; the
    // operator's verified reason is the decision, never automatic.
    expect(body.policy.passOutcome).toBe("operator_decision");
    expect(body.pass.status).toBe("refunded");
    expect(body.pass.accountId).toBe(host.accountId);
    const rows = await auditRows("pass_refunded");
    expect(JSON.parse(rows[0].after_json as string).moneyOutcome).toBe("operator_decision");
  });
});

describe("extend / cap-change / move — reason + audit, debt reconciled", () => {
  it("extend pushes expiry forward only, audited before/after", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const { pass } = await (await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" })).json();
    const later = new Date(Date.now() + 400 * 24 * 3600 * 1000).toISOString();
    const res = await act(op, pass.id, { action: "extend", reason: "goodwill", expiresAt: later });
    expect(res.status).toBe(200);
    expect((await res.json()).pass.expiresAt).toBe(later);
    const backwards = await act(op, pass.id, { action: "extend", reason: "shrink", expiresAt: new Date().toISOString() });
    expect(backwards.status).toBe(400);
    const rows = await auditRows("pass_extended");
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0].before_json as string).expiresAt).toBe(pass.expiresAt);
  });

  it("cap raise reconciles overflow debt; cap below billable on a live night is refused", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const { pass } = await (await grant(op, { targetAccountId: host.accountId, guestCap: 2, source: "manual", reason: "paid" })).json();
    const event = await makeEvent("Overflow Dinner");
    const db = await getDb();
    await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`).run(host.accountId, event.id);
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, 'Big Party', 5, ?, ?, 'CONFIRMED', 'choose', 'private', 1, ?)`,
    ).run(randomUUID(), event.id, randomUUID(), `OP-${randomUUID().slice(0, 8)}`, new Date().toISOString());
    // Publish needs cap >= billable; attach directly to model admit-and-reconcile overflow.
    await db.prepare(`UPDATE events SET published_at = ? WHERE id = ?`).run(new Date().toISOString(), event.id);
    await db.prepare(`UPDATE event_passes SET status = 'active', attached_event_id = ?, activated_at = ? WHERE id = ?`)
      .run(event.id, new Date().toISOString(), pass.id);
    expect((await getCapReconcileState(event.id)).overflowSeats).toBe(3);
    const shrink = await act(op, pass.id, { action: "cap", reason: "shrink", guestCap: 3 });
    expect(shrink.status).toBe(409);
    const raise = await act(op, pass.id, { action: "cap", reason: "upgrade paid difference", guestCap: 300 });
    expect(raise.status).toBe(200);
    const state = await getCapReconcileState(event.id);
    expect(state.overflowSeats).toBe(0);
    expect(state.needsReconcile).toBe(false);
    const rows = await auditRows("pass_cap_changed");
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0].after_json as string).overflowSeatsAfter).toBe(0);
  });

  it("move transfers an available pass between accounts; attached pass cannot move", async () => {
    const op = await actor(true);
    const buyer = await actor();
    const owner = await actor();
    await stepUp(op);
    const { pass } = await (await grant(op, { targetAccountId: buyer.accountId, guestCap: 120, source: "manual", reason: "assistant bought it" })).json();
    const res = await act(op, pass.id, { action: "move", reason: "HR owns the event", targetAccountId: owner.accountId });
    expect(res.status).toBe(200);
    expect((await res.json()).pass.accountId).toBe(owner.accountId);
    expect(await auditRows("pass_moved")).toHaveLength(1);
    await (await getDb()).prepare(`UPDATE event_passes SET status = 'active' WHERE id = ?`).run(pass.id);
    const attached = await act(op, pass.id, { action: "move", reason: "again", targetAccountId: buyer.accountId });
    expect(attached.status).toBe(409);
  });

  it("every mutation without a reason is refused (extend/cap/move/revoke)", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    const { pass } = await (await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" })).json();
    for (const body of [
      { action: "revoke" },
      { action: "extend", expiresAt: new Date(Date.now() + 86400000).toISOString() },
      { action: "cap", guestCap: 300 },
      { action: "move", targetAccountId: host.accountId },
    ]) {
      const res = await act(op, pass.id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).code).toBe("REASON_REQUIRED");
    }
  });
});

describe("ledger / audit / search — counts only, no guest data reachable", () => {
  it("ledger filters by source/status and carries no guest fields", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "fiverr", sourceRef: "o1", reason: "paid" });
    await grant(op, { targetAccountId: host.accountId, guestCap: 300, source: "comp", reason: "goodwill" });
    const res = await ledgerRoute(req("GET", "http://localhost/api/operator/ledger?source=fiverr", { cookie: op.cookie }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.passes).toHaveLength(1);
    expect(body.passes[0].source).toBe("fiverr");
    expect(body.passes[0].accountEmail).toBe(host.email);
    const text = JSON.stringify(body).toLowerCase();
    for (const banned of ["guestname", "entry_code", "entrycode", "token", "party_size", "door_pin", "host_secret", "phone"]) {
      expect(text, banned).not.toContain(banned);
    }
    // The ledger view itself is audit-logged (operator view of account data).
    expect((await auditRows("operator_ledger_viewed")).length).toBeGreaterThanOrEqual(1);
  });

  it("audit view lists mutations with actor/reason; search returns counts only", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid in cash" });
    const audit = await (await auditRoute(req("GET", "http://localhost/api/operator/audit", { cookie: op.cookie }))).json();
    const granted = audit.entries.find((e: { action: string }) => e.action === "pass_granted");
    expect(granted.reason).toBe("paid in cash");
    expect(granted.actorKind).toBe("operator");
    const search = await (await searchRoute(req("GET", `http://localhost/api/operator/search?q=${encodeURIComponent(host.email.slice(0, 12))}`, { cookie: op.cookie }))).json();
    expect(search.accounts).toHaveLength(1);
    expect(search.accounts[0].email).toBe(host.email);
    expect(search.accounts[0].passCount).toBe(1);
    expect(JSON.stringify(search).toLowerCase()).not.toContain("guest");
  });

  it("core reads agree with routes (ledger/audit/search/host history)", async () => {
    const op = await actor(true);
    const host = await actor();
    const other = await actor();
    const granted = await grantPass({
      operatorAccountId: op.accountId, targetAccountId: host.accountId,
      guestCap: 120, source: "manual", reason: "paid",
    });
    expect(granted.ok).toBe(true);
    expect(await listOperatorLedger({ status: "available" })).toHaveLength(1);
    expect((await listOperatorAudit(10)).some((e) => e.action === "pass_granted")).toBe(true);
    expect((await searchOperatorAccounts(host.email)).accounts).toHaveLength(1);
    const history = await listHostPassHistory(host.accountId);
    expect(history.passes).toHaveLength(1);
    expect(history.entries.some((e) => e.action === "pass_granted")).toBe(true);
    // Another host's history is empty — own data only.
    expect((await listHostPassHistory(other.accountId)).passes).toHaveLength(0);
    if (granted.ok) {
      expect((await extendPass({ operatorAccountId: op.accountId, passId: granted.pass.id, reason: "operator decision", expiresAt: new Date(Date.now() + 400 * 86400000).toISOString() })).ok).toBe(true);
      expect((await setPassCap({ operatorAccountId: op.accountId, passId: granted.pass.id, reason: "operator decision", guestCap: 300 })).ok).toBe(true);
      expect((await movePass({ operatorAccountId: op.accountId, passId: granted.pass.id, reason: "operator decision", targetAccountId: other.accountId })).ok).toBe(true);
      expect((await revokePass({ operatorAccountId: op.accountId, passId: granted.pass.id, reason: "operator decision", mode: "revoke" })).ok).toBe(true);
    }
  });

  it("host own pass history route: signed-in only, own passes + own audit entries", async () => {
    const op = await actor(true);
    const host = await actor();
    await stepUp(op);
    await grant(op, { targetAccountId: host.accountId, guestCap: 120, source: "manual", reason: "paid" });
    const anon = await hostPassesRoute(req("GET", "http://localhost/api/account/passes"));
    expect(anon.status).toBe(401);
    const res = await hostPassesRoute(req("GET", "http://localhost/api/account/passes", { cookie: host.cookie }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.passes).toHaveLength(1);
    expect(body.entries[0].action).toBe("pass_granted");
    // The operator's identity/reason internals stay operator-side:
    // host sees the action + date, not the operator account id.
    expect(JSON.stringify(body)).not.toContain(op.accountId);
  });
});
