/**
 * Market-readiness slice A — platform-admin overview +
 * account-model invariants.
 *
 * Locked semantics: the overview is aggregate-only (no name,
 * email, token or code is selectable — proved by seeding
 * recognisable secrets and asserting none appears in the
 * result), the demo + sample guests never inflate real counts,
 * only the operator session can read it (anonymous and
 * non-operator both refused, view audit-logged), and the
 * account model separation holds in data: user account ≠
 * organizer identity (profile) ≠ occasion identity (per-event
 * override) ≠ ownership (events.owner_account_id) — creating
 * one never fabricates another.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb, nowIso } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import {
  getOperatorOverview, OVERVIEW_DEMO_EVENT_ID,
} from "@/features/access";
import {
  buildAttentionQueue, type OperatorOverview,
} from "@/features/access/operator-overview";
import { GET as overviewRoute, POST as overviewPost } from "@/app/api/operator/overview/route";
import { makeEvent, useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
function req(cookie?: string) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": `198.51.104.${(ip++ % 250) + 1}`,
  };
  if (cookie) headers.Cookie = cookie;
  return new NextRequest("http://localhost/api/operator/overview", { headers });
}
async function actor(operator = false) {
  const email = `secret-${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PASSWORD);
  if (operator) {
    await (await getDb()).prepare(
      `UPDATE host_accounts SET is_operator = 1 WHERE id = ?`).run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test");
  return { id: account.id, email, cookie: `si_session=${token}; si_csrf=${csrfToken}` };
}

beforeEach(async () => { await useTempDb(); });

describe("operator overview (aggregate-only)", () => {
  it("demo id literal matches the host-auth demo id", () => {
    expect(OVERVIEW_DEMO_EVENT_ID).toBe(DEMO_EVENT_ID);
  });

  it("counts accounts/events/guests/passes/storage, demo excluded, no PII", async () => {
    const db = await getDb();
    const op = await actor(true);
    const host = await actor();
    await db.prepare(
      `UPDATE host_accounts SET email_verified = 1 WHERE id = ?`).run(host.id);
    const ev = await makeEvent("Secret Wedding Name");
    await db.prepare(
      `UPDATE events SET owner_account_id = ?, published_at = ?, event_type = 'wedding'
       WHERE id = ?`).run(host.id, nowIso(), ev.id);
    const legacy = await makeEvent("Legacy Night");
    // Demo event + a sample guest must not inflate real counts.
    await db.prepare(
      `INSERT INTO events (id, name, date, venue_id, created_at)
       VALUES (?, 'Demo', '2027-01-01', ?, ?)`)
      .run(DEMO_EVENT_ID, ev.venueId ?? "grand-hall", nowIso());
    const guest = async (eventId: string, name: string, status: string,
      extra = "") => db.prepare(
      `INSERT INTO guests (id, event_id, name, status, token, entry_code,
         phone, created_at ${extra ? ", is_sample, checked_in_at" : ""})
       VALUES (?, ?, ?, ?, ?, ?, '0100-secret', ? ${extra})`)
      .run(randomUUID(), eventId, name, status, `tok-${randomUUID()}`,
        `CODE-${randomUUID()}`, nowIso());
    await guest(ev.id, "Secret Guest One", "CONFIRMED");
    await guest(ev.id, "Secret Guest Two", "INVITED");
    await guest(legacy.id, "Secret Guest Three", "DECLINED");
    await guest(DEMO_EVENT_ID, "Sample Guest", "CONFIRMED",
      ", 1, '2027-01-01T20:00:00.000Z'");
    await db.prepare(
      `INSERT INTO event_passes (id, account_id, attached_event_id, status,
         guest_cap, source, price_minor, currency, granted_at)
       VALUES (?, ?, ?, 'active', 300, 'manual', 9900, 'USD', ?),
              (?, ?, NULL, 'refunded', 120, 'fiverr', 4900, 'USD', ?)`)
      .run(randomUUID(), host.id, ev.id, nowIso(),
        randomUUID(), host.id, nowIso());
    await db.prepare(
      `INSERT INTO hall_photos (hash, data_url, created_at) VALUES ('h1', ?, ?)`)
      .run(`data:image/jpeg;base64,${"A".repeat(1000)}`, nowIso());
    await db.prepare(
      `INSERT INTO ai_requests (id, stage, scope_kind, scope_hash, action,
         model, prompt_version, input_chars, output_chars, sources_count,
         latency_ms, created_at)
       VALUES (?, 'writing', 'account', 'x', 'draft', 'm', 'v1', 10, 20, 0, 5, ?)`)
      .run(randomUUID(), nowIso());
    await db.prepare(
      `INSERT INTO erasure_requests (id, account_id, status, preview_json, requested_at)
       VALUES (?, ?, 'pending', '{}', ?)`).run(randomUUID(), host.id, nowIso());
    await db.prepare(
      `INSERT INTO automation_outbox (id, tenant_id, occasion_id, event_type,
         version, idempotency_key, occurred_at, payload_json, payload_hash,
         status, attempts, next_attempt_at, created_at, updated_at)
       VALUES (?, ?, ?, 'guest.rsvp_confirmed', 1, ?, ?, '{}', 'h',
         'dead_letter', 5, ?, ?, ?)`)
      .run(randomUUID(), host.id, ev.id, randomUUID(), nowIso(), nowIso(), nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO webhook_endpoints (id, tenant_id, url, created_by, created_at, updated_at)
       VALUES (?, ?, 'https://example.com/hook', ?, ?, ?)`)
      .run("endpoint-secret", host.id, host.id, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO webhook_deliveries (id, tenant_id, endpoint_id, run_id,
         occasion_id, event_type, body_hash, status, attempts, created_at, updated_at)
       VALUES (?, ?, 'endpoint-secret', ?, ?, 'guest.rsvp_confirmed', 'h',
         'dead_letter', 5, ?, ?)`)
      .run(randomUUID(), host.id, randomUUID(), ev.id, nowIso(), nowIso());
    await db.prepare(
      `INSERT INTO support_access_grants (id, operator_account_id,
         target_account_id, event_id, reason, granted_at, expires_at)
       VALUES (?, ?, ?, ?, 'secret support reason', ?, ?)`)
      .run(randomUUID(), op.id, host.id, ev.id, nowIso(),
        new Date(Date.now() + 30 * 60 * 1000).toISOString());

    const o = await getOperatorOverview();
    expect(o.accounts).toMatchObject({
      total: 2, emailVerified: 1, operators: 1, withEvents: 1,
      withOrganizerProfile: 0,
    });
    expect(o.events).toMatchObject({
      total: 2, demoPresent: true, owned: 1, unownedLegacy: 1,
      published: 1, drafts: 1, cancelled: 0,
    });
    expect(o.events.byType.wedding).toBe(1);
    expect(o.guests).toMatchObject({
      total: 3, confirmed: 1, invited: 1, declined: 1, checkedIn: 0,
    });
    expect(o.entitlements.passesTotal).toBe(2);
    expect(o.entitlements.passesByStatus).toMatchObject({ active: 1, refunded: 1 });
    // Refunded money is not recorded revenue.
    expect(o.entitlements.recordedRevenueMinorByCurrency).toEqual({ USD: 9900 });
    expect(o.usage.aiRequests30d).toBe(1);
    expect(o.storage.hallPhotos.count).toBe(1);
    expect(o.storage.hallPhotos.bytes).toBeGreaterThan(1000);
    expect(o.storage.totalBytes).toBeGreaterThanOrEqual(o.storage.hallPhotos.bytes);
    expect(o.security.activeSessions).toBe(2);
    expect(o.attention).toEqual({
      erasurePending: 1,
      automationDeadLetters: 1,
      webhookDeadLetters: 1,
      supportGrantsActive: 1,
      activationAwaiting: 0,
      storageOverCap: 0,
      total: 4,
    });

    const json = JSON.stringify(o);
    for (const secret of [
      "Secret Wedding Name", "Secret Guest", "0100-secret",
      host.email, op.email, "tok-", "CODE-", "Sample Guest",
      "endpoint-secret", "secret support reason", "example.com/hook",
    ]) expect(json).not.toContain(secret);
  });

  it("route: anonymous + non-operator refused, operator reads, view audited", async () => {
    expect((await overviewRoute(req())).status).toBe(403);
    const host = await actor();
    expect((await overviewRoute(req(host.cookie))).status).toBe(403);
    const op = await actor(true);
    const res = await overviewRoute(req(op.cookie));
    expect(res.status).toBe(200);
    const body = await res.json() as { overview: { accounts: { total: number } } };
    expect(body.overview.accounts.total).toBe(2);
    const audit = await (await getDb()).prepare(
      `SELECT COUNT(*) AS c FROM access_audit_log
       WHERE action = 'operator_overview_viewed' AND actor_account_id = ?`)
      .get(op.id) as { c: number };
    expect(audit.c).toBe(1);
    expect((await overviewPost()).status).toBe(405);
  });
});

describe("needs-you queue truth (Lane A operating picture)", () => {
  it("awaitingApproval excludes a guest who declined before approval", async () => {
    const db = await getDb();
    const ev = await makeEvent("Approval Night");
    const guest = (status: string, approved: number) => db.prepare(
      `INSERT INTO guests (id, event_id, name, status, token, entry_code,
         approved, created_at) VALUES (?, ?, 'G', ?, ?, ?, ?, ?)`)
      .run(randomUUID(), ev.id, status, `tok-${randomUUID()}`,
        `CODE-${randomUUID()}`, approved, nowIso());
    await guest("INVITED", 0); // genuinely waiting for the host
    await guest("CONFIRMED", 0); // genuinely waiting for the host
    await guest("DECLINED", 0); // declined first — waiting for nobody
    await guest("CONFIRMED", 1);
    const o = await getOperatorOverview();
    expect(o.guests.awaitingApproval).toBe(2);
    expect(o.guests.declined).toBe(1);
  });

  const labels = {
    activation: "Waiting for activation", erasure: "Erasure requests waiting",
    automation: "Automation stopped for good",
    webhooks: "Webhook deliveries stopped for good",
    support: "Support access live now",
    storageOverCap: "Accounts over the photo limit",
    storageWarn: "storage warn", storageCritical: "storage critical",
  };
  const base = (patch: Partial<OperatorOverview["attention"]>,
    alert: OperatorOverview["storage"]["alert"]): OperatorOverview =>
    ({
      attention: {
        erasurePending: 0, automationDeadLetters: 0, webhookDeadLetters: 0,
        supportGrantsActive: 0, activationAwaiting: 0, storageOverCap: 0,
        total: 0, ...patch,
      },
      storage: { totalBytes: 3 * 1024 * 1024, alert },
    }) as OperatorOverview;

  it("storage alert is a needs-you item, never false calm", () => {
    const items = buildAttentionQueue(base({}, "critical"), labels, true);
    expect(items).toEqual([expect.objectContaining({
      key: "storageAlert", label: "storage critical", detail: "3.0 MB",
    })]);
    expect(buildAttentionQueue(base({}, "ok"), labels, true)).toEqual([]);
  });

  it("payments awaiting verification first, each item one next action", () => {
    const items = buildAttentionQueue(base({
      activationAwaiting: 2, erasurePending: 1, supportGrantsActive: 1,
      automationDeadLetters: 1,
    }, "ok"), labels, true);
    expect(items.map((i) => i.key)).toEqual(
      ["activation", "erasure", "automation", "support"]);
    expect(items[0]).toMatchObject({ count: 2, href: "#operator-activation" });
    expect(items[1].href).toBe("#operator-erasure");
    expect(items[3].href).toBe("#operator-support");
    // No action surface exists for dead letters — no fake link.
    expect(items[2].href).toBeUndefined();
  });

  it("activation count stays visible with no dead link when funnel is off", () => {
    const items = buildAttentionQueue(
      base({ activationAwaiting: 1 }, "ok"), labels, false);
    expect(items[0]).toMatchObject({ key: "activation", count: 1 });
    expect(items[0].href).toBeUndefined();
  });
});

describe("account model separation (data invariants)", () => {
  it("account, organizer profile, occasion override, ownership are distinct", async () => {
    const db = await getDb();
    const host = await actor();
    const ev = await makeEvent("Occasion Night");
    // A bare account fabricates no organizer identity and owns nothing.
    let o = await getOperatorOverview();
    expect(o.accounts.withOrganizerProfile).toBe(0);
    expect(o.events.owned).toBe(0);
    // Organizer identity is its own row keyed by account…
    await db.prepare(
      `INSERT INTO organizer_profiles (account_id, display_name, created_at, updated_at)
       VALUES (?, 'The Organizer', ?, ?)`).run(host.id, nowIso(), nowIso());
    // …occasion identity is its own row keyed by event…
    await db.prepare(
      `INSERT INTO event_identity_overrides (event_id, display_name, created_at, updated_at)
       VALUES (?, 'The Couple', ?, ?)`).run(ev.id, nowIso(), nowIso());
    o = await getOperatorOverview();
    expect(o.accounts.withOrganizerProfile).toBe(1);
    // …and neither identity grants ownership: still unowned
    // until owner_account_id is set by the claim/creation path.
    expect(o.events.owned).toBe(0);
    expect(o.events.unownedLegacy).toBe(1);
    await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(host.id, ev.id);
    o = await getOperatorOverview();
    expect(o.events.owned).toBe(1);
    expect(o.accounts.withEvents).toBe(1);
  });
});
