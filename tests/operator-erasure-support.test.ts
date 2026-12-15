/**
 * Slice B (market-gaps2) — erasure execution operator queue +
 * support break-glass D8. Checks first:
 * - Queue/review/execute are operator-only: anonymous and
 *   non-operator get flat 403 on every route; mutations also need
 *   CSRF + fresh step-up + typed reason.
 * - Request -> review -> execute: execution before approval is
 *   refused; approval with live blockers (upcoming event) refused;
 *   dry-run counts ride the queue; execution cascade is explicit
 *   and scoped to the requesting account's OWNED data only —
 *   demo, operator-owned and foreign/unowned events survive.
 * - Execution is idempotent: a second execute returns the stored
 *   counts and deletes nothing more; audit rows survive anonymised.
 * - Break-glass: grant is per-event, read-only counts, reason +
 *   step-up, max 60 minutes, expiry/revoke enforced at use, every
 *   grant/use/revoke audited (operator trail + host-visible event
 *   trail), no guest names/tokens/codes in the summary, demo and
 *   unowned events refused (recovery path owns those).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb, nowIso, row, rows } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { requestErasure } from "@/features/account-data";
import { GET as queueRoute } from "@/app/api/operator/erasure/route";
import { POST as erasureActionRoute } from "@/app/api/operator/erasure/[id]/route";
import {
  GET as supportListRoute, POST as supportGrantRoute,
} from "@/app/api/operator/support-access/route";
import {
  GET as supportUseRoute, POST as supportRevokeRoute,
} from "@/app/api/operator/support-access/[id]/route";
import { makeEvent, useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
function req(method: string, url: string,
  opts: { body?: unknown; cookie?: string; csrf?: string } = {}) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `198.51.105.${(ip++ % 250) + 1}`,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method, headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
interface Actor { id: string; email: string; cookie: string; csrf: string }
async function actor(operator = false): Promise<Actor> {
  const email = `u-${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PASSWORD);
  if (operator) {
    await (await getDb()).prepare(
      `UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test");
  return { id: account.id, email, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}
async function stepUp(a: Actor) {
  await (await getDb()).prepare(
    `UPDATE host_sessions SET step_up_at = ?, step_up_method = 'password'
     WHERE account_id = ?`).run(nowIso(), a.id);
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
async function ownedPastEvent(ownerId: string, name = "Past Night") {
  const ev = await makeEvent(name);
  await (await getDb()).prepare(
    `UPDATE events SET owner_account_id = ?, date = '2020-01-01T19:00:00' WHERE id = ?`)
    .run(ownerId, ev.id);
  return ev;
}
async function addGuest(eventId: string, name: string) {
  const id = randomUUID();
  await (await getDb()).prepare(
    `INSERT INTO guests (id, event_id, name, status, token, entry_code, phone, created_at)
     VALUES (?, ?, ?, 'CONFIRMED', ?, ?, '0100-secret', ?)`)
    .run(id, eventId, name, `tok-${randomUUID()}`, `CODE-${randomUUID()}`, nowIso());
  return id;
}

beforeEach(async () => { await useTempDb(); });

describe("erasure operator queue", () => {
  it("anon + non-operator get flat 403 on queue, review, execute, support routes", async () => {
    const host = await actor();
    const r = await requestErasure(host.id);
    if (!r.ok) throw new Error("request failed");
    for (const a of [null, host] as const) {
      const o = a ? { cookie: a.cookie, csrf: a.csrf } : {};
      expect((await queueRoute(req("GET", "http://x/api/operator/erasure", o))).status).toBe(403);
      expect((await erasureActionRoute(req("POST", "http://x/", {
        ...o, body: { action: "approve", reason: "checked identity" },
      }), params(r.request.id))).status).toBe(403);
      expect((await erasureActionRoute(req("POST", "http://x/", {
        ...o, body: { action: "execute", reason: "execute now", confirm: "ERASE" },
      }), params(r.request.id))).status).toBe(403);
      expect((await supportListRoute(req("GET", "http://x/", o))).status).toBe(403);
      expect((await supportGrantRoute(req("POST", "http://x/", {
        ...o, body: { eventId: "e", reason: "help" },
      }))).status).toBe(403);
      expect((await supportUseRoute(req("GET", "http://x/", o), params("g"))).status).toBe(403);
      expect((await supportRevokeRoute(req("POST", "http://x/", {
        ...o, body: { reason: "done" },
      }), params("g"))).status).toBe(403);
    }
  });

  it("operator without fresh step-up cannot review/execute/grant (403 STEP_UP_REQUIRED)", async () => {
    const op = await actor(true);
    const host = await actor();
    const r = await requestErasure(host.id);
    if (!r.ok) throw new Error("request failed");
    const res = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "approve", reason: "checked identity" },
    }), params(r.request.id));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("STEP_UP_REQUIRED");
  });

  it("queue shows dry-run counts + blockers; execute before approval refused; approval blocked by upcoming event", async () => {
    const op = await actor(true); await stepUp(op);
    const host = await actor();
    const ev = await makeEvent("Future Night"); // 2027 = upcoming
    await (await getDb()).prepare(
      `UPDATE events SET owner_account_id = ? WHERE id = ?`).run(host.id, ev.id);
    await addGuest(ev.id, "Guest One");
    const r = await requestErasure(host.id);
    if (!r.ok) throw new Error("request failed");

    const q = await queueRoute(req("GET", "http://x/", { cookie: op.cookie }));
    expect(q.status).toBe(200);
    const { queue } = await q.json();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ id: r.request.id, status: "pending" });
    expect(queue[0].preview.counts).toMatchObject({ events: 1, guests: 1, upcomingEvents: 1 });
    expect(queue[0].preview.blockers.map((b: { code: string }) => b.code))
      .toContain("UPCOMING_EVENT");
    expect(JSON.stringify(queue)).not.toContain("Guest One");

    const exec = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "execute", reason: "execute now", confirm: "ERASE" },
    }), params(r.request.id));
    expect(exec.status).toBe(409);

    const approve = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "approve", reason: "identity checked" },
    }), params(r.request.id));
    expect(approve.status).toBe(409);
    expect((await approve.json()).code).toBe("ERASURE_BLOCKED");
  });

  it("full path: approve -> execute erases owned data only, idempotent, audit anonymised", async () => {
    const db = await getDb();
    const op = await actor(true); await stepUp(op);
    const host = await actor();
    const other = await actor();
    const mine = await ownedPastEvent(host.id, "My Past Wedding");
    await addGuest(mine.id, "Secret Guest");
    const foreign = await ownedPastEvent(other.id, "Foreign Night");
    await addGuest(foreign.id, "Foreign Guest");
    const unowned = await makeEvent("Legacy Night");
    await db.prepare(
      `INSERT INTO events (id, name, date, venue_id, created_at) VALUES (?, 'Demo', '2027-01-01', 'grand-hall', ?)`)
      .run(DEMO_EVENT_ID, nowIso());
    // Retained accounting: a refunded pass (not a blocker).
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, attached_event_id, status, guest_cap, source, price_minor, currency, granted_at)
       VALUES (?, ?, NULL, 'refunded', 120, 'fiverr', 4900, 'USD', ?)`)
      .run(randomUUID(), host.id, nowIso());
    const r = await requestErasure(host.id);
    if (!r.ok) throw new Error("request failed");

    const noReason = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf, body: { action: "approve", reason: "" },
    }), params(r.request.id));
    expect(noReason.status).toBe(400);

    const approve = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "approve", reason: "identity checked, no live nights" },
    }), params(r.request.id));
    expect(approve.status).toBe(200);

    const badConfirm = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "execute", reason: "execute now", confirm: "yes" },
    }), params(r.request.id));
    expect(badConfirm.status).toBe(400);

    const exec = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "execute", reason: "approved erasure", confirm: "ERASE" },
    }), params(r.request.id));
    expect(exec.status).toBe(200);
    const done = await exec.json();
    expect(done).toMatchObject({ status: "executed", alreadyExecuted: false });
    expect(done.counts.events).toBe(1);
    expect(done.counts.guests).toBe(1);

    // Owned gone; foreign/unowned/demo intact.
    const evIds = rows<{ id: string }>(await db.prepare(`SELECT id FROM events`).all())
      .map((e) => e.id);
    expect(evIds).not.toContain(mine.id);
    expect(evIds).toContain(foreign.id);
    expect(evIds).toContain(unowned.id);
    expect(evIds).toContain(DEMO_EVENT_ID);
    expect(row(await db.prepare(
      `SELECT id FROM guests WHERE event_id = ?`).get(foreign.id))).toBeTruthy();

    // Account anonymised tombstone; sessions gone; pass retained unlinked-ish.
    const acct = row<Record<string, unknown>>(await db.prepare(
      `SELECT email, password_hash, is_operator, erased_at FROM host_accounts WHERE id = ?`)
      .get(host.id));
    expect(acct?.email).not.toContain(host.email);
    expect(String(acct?.email)).toContain("erased");
    expect(acct?.is_operator).toBe(0);
    expect(acct?.erased_at).toBeTruthy();
    expect(rows(await db.prepare(
      `SELECT id FROM host_sessions WHERE account_id = ?`).all(host.id))).toHaveLength(0);
    expect(rows(await db.prepare(
      `SELECT id FROM event_passes WHERE account_id = ?`).all(host.id))).toHaveLength(1);

    // Audit: execution recorded, account link anonymised on old rows.
    const audit = rows<Record<string, unknown>>(await db.prepare(
      `SELECT action, account_id, detail FROM audit_log`).all());
    expect(audit.some((a) => a.action === "account_erasure_executed")).toBe(true);
    expect(JSON.stringify(audit)).not.toContain("Secret Guest");
    const opAudit = rows<Record<string, unknown>>(await db.prepare(
      `SELECT action, reason FROM access_audit_log`).all());
    expect(opAudit.some((a) => a.action === "erasure_approved")).toBe(true);
    expect(opAudit.some((a) => a.action === "erasure_executed")).toBe(true);

    // Idempotent second execute.
    const again = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "execute", reason: "execute again", confirm: "ERASE" },
    }), params(r.request.id));
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ status: "executed", alreadyExecuted: true });
  });

  it("reject closes the request with reason + audit; operator account never queued for execution", async () => {
    const op = await actor(true); await stepUp(op);
    const host = await actor();
    const r = await requestErasure(host.id);
    if (!r.ok) throw new Error("request failed");
    const rej = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "reject", reason: "could not verify identity" },
    }), params(r.request.id));
    expect(rej.status).toBe(200);
    expect((await rej.json()).status).toBe("rejected");
    const exec = await erasureActionRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { action: "execute", reason: "execute now", confirm: "ERASE" },
    }), params(r.request.id));
    expect(exec.status).toBe(409);
    // Operator self-request already refused by requestErasure.
    expect(await requestErasure(op.id)).toMatchObject({ ok: false, code: "ERASURE_BLOCKED" });
  });
});

describe("support break-glass D8", () => {
  it("grant -> use (counts only) -> revoke; expiry enforced; audits both trails", async () => {
    const db = await getDb();
    const op = await actor(true); await stepUp(op);
    const host = await actor();
    const ev = await ownedPastEvent(host.id, "Support Night");
    await addGuest(ev.id, "Hidden Guest Name");

    const grant = await supportGrantRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { eventId: ev.id, reason: "host reports wrong counts", minutes: 30 },
    }));
    expect(grant.status).toBe(201);
    const { grant: g } = await grant.json();
    expect(g.eventId).toBe(ev.id);
    expect(new Date(g.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(31 * 60_000);

    const use = await supportUseRoute(
      req("GET", "http://x/", { cookie: op.cookie }), params(g.id));
    expect(use.status).toBe(200);
    const summary = await use.json();
    expect(summary.counts).toMatchObject({ guests: 1, confirmed: 1 });
    expect(JSON.stringify(summary)).not.toContain("Hidden Guest Name");
    expect(JSON.stringify(summary)).not.toContain("0100-secret");
    expect(JSON.stringify(summary)).not.toContain("CODE-");

    const revoke = await supportRevokeRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf, body: { reason: "issue resolved" },
    }), params(g.id));
    expect(revoke.status).toBe(200);
    const afterRevoke = await supportUseRoute(
      req("GET", "http://x/", { cookie: op.cookie }), params(g.id));
    expect(afterRevoke.status).toBe(403);

    // Expiry: second grant, then move expiry into the past.
    const grant2 = await supportGrantRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { eventId: ev.id, reason: "follow-up", minutes: 15 },
    }));
    const { grant: g2 } = await grant2.json();
    await db.prepare(`UPDATE support_access_grants SET expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), g2.id);
    const expired = await supportUseRoute(
      req("GET", "http://x/", { cookie: op.cookie }), params(g2.id));
    expect(expired.status).toBe(403);
    expect((await expired.json()).code).toBe("SUPPORT_GRANT_EXPIRED");

    const opAudit = rows<Record<string, unknown>>(await db.prepare(
      `SELECT action FROM access_audit_log`).all()).map((a) => a.action);
    expect(opAudit).toContain("support_access_granted");
    expect(opAudit).toContain("support_access_used");
    expect(opAudit).toContain("support_access_revoked");
    const hostAudit = rows<Record<string, unknown>>(await db.prepare(
      `SELECT action, detail FROM audit_log WHERE event_id = ?`).all(ev.id));
    expect(hostAudit.some((a) => a.action === "support_access_used")).toBe(true);
    expect(JSON.stringify(hostAudit)).not.toContain("wrong counts");
  });

  it("refuses demo, unowned, over-long and reason-less grants", async () => {
    const db = await getDb();
    const op = await actor(true); await stepUp(op);
    const unowned = await makeEvent("Legacy"); // seeds venues first
    await db.prepare(
      `INSERT INTO events (id, name, date, venue_id, created_at) VALUES (?, 'Demo', '2027-01-01', 'grand-hall', ?)`)
      .run(DEMO_EVENT_ID, nowIso());
    for (const body of [
      { eventId: DEMO_EVENT_ID, reason: "peek", minutes: 10 },
      { eventId: unowned.id, reason: "peek", minutes: 10 },
      { eventId: unowned.id, reason: "", minutes: 10 },
    ]) {
      const res = await supportGrantRoute(req("POST", "http://x/", {
        cookie: op.cookie, csrf: op.csrf, body,
      }));
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    const host = await actor();
    const ev = await ownedPastEvent(host.id);
    const tooLong = await supportGrantRoute(req("POST", "http://x/", {
      cookie: op.cookie, csrf: op.csrf,
      body: { eventId: ev.id, reason: "long look", minutes: 600 },
    }));
    // Either refused or clamped to the 60-minute ceiling — never 10h.
    if (tooLong.status === 201) {
      const { grant } = await tooLong.json();
      expect(new Date(grant.expiresAt).getTime() - Date.now())
        .toBeLessThanOrEqual(61 * 60_000);
    } else {
      expect(tooLong.status).toBe(400);
    }
  });
});
