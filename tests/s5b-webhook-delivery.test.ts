/**
 * S5b webhook delivery — approved-body-only sending (package).
 *
 * The law under test: nothing leaves without a human approval
 * bound to the exact body, fresh within 24h. No standing
 * auto-fire subscription exists; a delivery is an automation run
 * whose body hash was pinned at approval time and is rebuilt
 * deterministically (ids/counts only, no body column, no secret
 * column) and re-validated at attempt time. Sender tests inject
 * resolver + fetcher — no real network anywhere in this file.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AutomationEngine, DbAutomationStore, automationIdempotencyKey,
  createAutomationPort, emitDomainEvent, runAutomationWorkerOnce,
  type AutomationActor, type DomainEventInput,
} from "@/lib/automation";
import { createAutomationRule } from "@/lib/automation/automation-service";
import {
  createWebhookEndpoint, deriveWebhookSecret, executeWebhookDelivery,
  isPublicIpAddress, listWebhookDeliveries, listWebhookEndpoints,
  pinApprovedWebhookDelivery, rotateWebhookEndpoint, sendWebhookOnce,
  setWebhookEndpointEnabled, webhookMasterKey, webhookOverview,
  webhookSecretCandidates, type WebhookFetchRequest,
} from "@/lib/webhooks";
import { signWebhook, verifyWebhook } from "@/lib/ops-webhooks";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { makeEvent, useTempDb } from "./setup";
import { createAccount } from "@/lib/host-accounts";

const MASTER = "test-master-key-at-least-32-characters-long";
const ENV = { WEBHOOK_MASTER_KEY: MASTER };
const URL_OK = "https://hooks.example.com/seat-events";

const system = (t: string): AutomationActor =>
  ({ tenantId: t, actorId: "domain", actorKind: "system" });
const human = (t: string): AutomationActor =>
  ({ tenantId: t, actorId: t, actorKind: "human" });

const accounts = new Map<string, string>();
async function tenantId(label: string): Promise<string> {
  const hit = accounts.get(label);
  if (hit) return hit;
  const { account } = await createAccount(
    `${label}@example.test`, "correct-horse-battery");
  accounts.set(label, account.id);
  return account.id;
}
async function ownEvent(accountId: string): Promise<string> {
  const event = await makeEvent();
  await (await getDb()).prepare(
    `UPDATE events SET owner_account_id = ? WHERE id = ?`,
  ).run(accountId, event.id);
  return event.id;
}

interface Harness {
  tenant: string; eventId: string; endpointId: string; secret: string;
  calls: WebhookFetchRequest[];
  sweep: (now?: Date) => ReturnType<typeof runAutomationWorkerOnce>;
  approve: (now?: Date) => Promise<string>;
}
let seq = 0;
async function harness(
  label: string,
  respond: (call: number) => number = () => 200,
  addresses: string[] = ["93.184.216.34"],
): Promise<Harness> {
  seq += 1;
  const tenant = await tenantId(`${label}-${seq}`);
  const eventId = await ownEvent(tenant);
  const { endpoint, secret } = await createWebhookEndpoint(
    tenant, URL_OK, { env: ENV });
  await createAutomationRule(tenant, {
    name: "Send to my program", trigger: "guest.rsvp_confirmed",
    actionKind: "webhook_delivery", askFirst: false,
    endpointId: endpoint.id,
  }, { env: ENV });
  const calls: WebhookFetchRequest[] = [];
  const deps = {
    env: ENV,
    resolver: async () => addresses,
    fetcher: async (req: WebhookFetchRequest) => {
      calls.push(req);
      return { status: respond(calls.length) };
    },
  };
  const sweep = (now?: Date) => runAutomationWorkerOnce({
    tenantId: tenant, webhook: deps, now: now ? () => now : undefined,
  });
  const input: DomainEventInput = {
    type: "guest.rsvp_confirmed", version: 1, tenantId: tenant,
    occasionId: eventId,
    idempotencyKey: automationIdempotencyKey(
      "guest.rsvp_confirmed", eventId, `g-${seq}`),
    occurredAt: new Date().toISOString(),
    payload: { guestId: `g-${seq}`, confirmedCount: 1 },
  };
  await emitDomainEvent(system(tenant), input);
  await sweep(); // dispatch -> run waits for approval, nothing sent
  const approve = async (now?: Date) => {
    const store = new DbAutomationStore();
    const [run] = await store.listRuns(tenant);
    const engine = new AutomationEngine({
      store, port: createAutomationPort(),
      now: now ? () => now : undefined,
    });
    await engine.decideRun(human(tenant), run.id, true, run.bindingHash);
    await pinApprovedWebhookDelivery(tenant, run.id, { env: ENV });
    return run.id;
  };
  return { tenant, eventId, endpointId: endpoint.id, secret, calls, sweep, approve };
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("endpoint creation + secret derivation", () => {
  it("refuses unsafe endpoints and absent/short master key (fail closed)", async () => {
    const tenant = await tenantId("s5b-create-refusals");
    for (const url of [
      "http://hooks.example.com/x", "https://user:pw@hooks.example.com/x",
      "https://hooks.example.com/x#frag", "https://127.0.0.1/x",
      "https://localhost/x", "https://10.0.0.5/x", "not a url",
    ]) {
      await expect(createWebhookEndpoint(tenant, url, { env: ENV }))
        .rejects.toMatchObject({ code: "RULE_INVALID" });
    }
    await expect(createWebhookEndpoint(tenant, URL_OK, { env: {} }))
      .rejects.toMatchObject({ code: "ACTION_FORBIDDEN" });
    await expect(createWebhookEndpoint(
      tenant, URL_OK, { env: { WEBHOOK_MASTER_KEY: "short" } }))
      .rejects.toMatchObject({ code: "ACTION_FORBIDDEN" });
    expect(webhookMasterKey({})).toBeNull();
    expect(webhookMasterKey(ENV)).toBe(MASTER);
    expect(await listWebhookEndpoints(tenant)).toEqual([]);
  });

  it("secret is derived, shown once, never persisted or listed", async () => {
    const tenant = await tenantId("s5b-secret");
    const { endpoint, secret } = await createWebhookEndpoint(
      tenant, URL_OK, { env: ENV });
    expect(secret).toBe(deriveWebhookSecret(MASTER, endpoint.id, 1));
    expect(secret.length).toBeGreaterThanOrEqual(32);
    const db = await getDb();
    for (const table of ["webhook_endpoints", "webhook_audit_log"]) {
      const rows = await db.prepare(
        `SELECT * FROM ${table} WHERE tenant_id = ?`).all(tenant);
      expect(JSON.stringify(rows)).not.toContain(secret);
      expect(JSON.stringify(rows)).not.toContain(MASTER);
    }
    const overview = await webhookOverview(tenant, { env: ENV });
    expect(JSON.stringify(overview)).not.toContain(secret);
    expect(overview.configured).toBe(true);
    expect((await webhookOverview(tenant, { env: {} })).configured).toBe(false);
  });

  it("rotation bumps version; verify accepts current+previous only", async () => {
    const tenant = await tenantId("s5b-rotate");
    const { endpoint, secret: v1 } = await createWebhookEndpoint(
      tenant, URL_OK, { env: ENV });
    const { secret: v2 } = await rotateWebhookEndpoint(
      tenant, endpoint.id, { env: ENV });
    expect(v2).not.toBe(v1);
    const body = "{\"id\":\"x\"}";
    const nowSeconds = Math.floor(Date.now() / 1000);
    const header = signWebhook({ secret: v1, timestampSeconds: nowSeconds, body });
    expect(verifyWebhook({
      secret: webhookSecretCandidates(MASTER, endpoint.id, 2),
      header, body, nowSeconds,
    })).toEqual({ ok: true });
    const { secret: v3 } = await rotateWebhookEndpoint(
      tenant, endpoint.id, { env: ENV });
    expect(webhookSecretCandidates(MASTER, endpoint.id, 3)).toEqual([v3, v2]);
    expect(verifyWebhook({
      secret: webhookSecretCandidates(MASTER, endpoint.id, 3),
      header, body, nowSeconds,
    }).ok).toBe(false);
  });

  it("migration 050 has no body column and no secret column", async () => {
    const db = await getDb();
    for (const table of ["webhook_endpoints", "webhook_deliveries"]) {
      const cols = (await db.prepare(
        `PRAGMA table_info(${table})`).all()) as { name: string }[];
      const names = cols.map((c) => c.name);
      expect(names).not.toContain("body");
      expect(names).not.toContain("secret");
      expect(names).not.toContain("secret_hash");
      expect(names).not.toContain("secret_encrypted");
    }
  });
});

describe("sender SSRF + classification (injected, no network)", () => {
  const base = {
    url: URL_OK, body: "{\"id\":\"whd_1\"}",
    secret: deriveWebhookSecret(MASTER, "ep-1", 1),
    deliveryId: "whd_1", nowMs: Date.now(),
  };
  it("any private answer in the DNS set refuses before fetching", async () => {
    for (const addresses of [
      ["10.0.0.1"], ["93.184.216.34", "192.168.1.1"], ["::1"],
      ["fe80::1"], ["100.64.0.1"], ["169.254.1.1"], ["0.0.0.0"],
      ["224.0.0.1"], ["fd00::1"], [],
    ]) {
      let fetched = 0;
      const out = await sendWebhookOnce({
        ...base, resolver: async () => addresses,
        fetcher: async () => { fetched += 1; return { status: 200 }; },
      });
      expect(out.outcome).toBe("permanent");
      expect(fetched).toBe(0);
    }
  });

  it("public answer pins IP, keeps hostname for SNI/Host, signs body", async () => {
    const seen: WebhookFetchRequest[] = [];
    const out = await sendWebhookOnce({
      ...base, resolver: async () => ["93.184.216.34"],
      fetcher: async (req) => { seen.push(req); return { status: 204 }; },
    });
    expect(out).toMatchObject({ status: 204, outcome: "succeeded" });
    expect(seen[0]).toMatchObject({
      pinnedIp: "93.184.216.34", hostname: "hooks.example.com",
      port: 443, path: "/seat-events", timeoutMs: 5000,
    });
    expect(seen[0].headers["x-seat-delivery-id"]).toBe("whd_1");
    expect(verifyWebhook({
      secret: base.secret, header: seen[0].headers["x-seat-signature"],
      body: base.body, nowSeconds: Math.floor(base.nowMs / 1000),
    })).toEqual({ ok: true });
  });

  it("redirect is permanent, 5xx/429/network retryable", async () => {
    const attempt = (status: number | null) => sendWebhookOnce({
      ...base, resolver: async () => ["93.184.216.34"],
      fetcher: async () => {
        if (status === null) throw new Error("boom");
        return { status };
      },
    });
    expect((await attempt(302)).outcome).toBe("permanent");
    expect((await attempt(400)).outcome).toBe("permanent");
    expect((await attempt(500)).outcome).toBe("retryable");
    expect((await attempt(429)).outcome).toBe("retryable");
    expect((await attempt(null)).outcome).toBe("retryable");
  });

  it("isPublicIpAddress covers v4 and v6 reserved space", () => {
    for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) {
      expect(isPublicIpAddress(ip)).toBe(true);
    }
    for (const ip of [
      "127.0.0.1", "172.16.0.1", "172.31.255.255", "192.0.2.1",
      "198.51.100.1", "203.0.113.1", "255.255.255.255", "::",
      "::ffff:127.0.0.1", "2001:db8::1", "not-an-ip",
    ]) {
      expect(isPublicIpAddress(ip)).toBe(false);
    }
  });
});

describe("approved delivery end-to-end", () => {
  it("waits for approval, then sends exactly the pinned ids/counts body once", async () => {
    const h = await harness("s5b-happy");
    expect(h.calls).toHaveLength(0); // held: no auto-fire
    const [held] = await new DbAutomationStore().listRuns(h.tenant);
    expect(held.status).toBe("pending_approval");
    expect(held.requiresApproval).toBe(true);
    const runId = await h.approve();
    await h.sweep();
    expect(h.calls).toHaveLength(1);
    const body = JSON.parse(h.calls[0].body) as Record<string, unknown>;
    expect(body.type).toBe("guest.rsvp_confirmed");
    expect(body.occasionId).toBe(h.eventId);
    expect(body.data).toMatchObject({ confirmedCount: 1 });
    expect(JSON.stringify(body)).not.toMatch(/phone|email|name/i);
    expect(h.calls[0].headers["x-seat-delivery-id"]).toBe(body.id);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({
      runId, endpointId: h.endpointId, status: "succeeded",
      attempts: 1, lastStatus: 200,
    });
    // Replay: another sweep + direct port replay send nothing more.
    await h.sweep();
    const again = await executeWebhookDelivery(
      {
        tenantId: h.tenant, occasionId: h.eventId, runId,
        idempotencyKey: held.idempotencyKey,
        eventType: "guest.rsvp_confirmed",
      },
      h.endpointId,
      {
        env: ENV, resolver: async () => ["93.184.216.34"],
        fetcher: async (req) => { h.calls.push(req); return { status: 200 }; },
      },
    );
    expect(again.ref).toBe(`webhook:${delivery.id}`);
    expect(h.calls).toHaveLength(1);
    expect(await listWebhookDeliveries(h.tenant)).toHaveLength(1);
  });

  it("retryable failure retries same delivery id and body, then succeeds", async () => {
    const h = await harness("s5b-retry", (call) => (call === 1 ? 500 : 200));
    await h.approve();
    await h.sweep();
    expect(h.calls).toHaveLength(1);
    let [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({ status: "failed_retry", attempts: 1 });
    await h.sweep(new Date(Date.now() + 61_000));
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1].body).toBe(h.calls[0].body);
    expect(h.calls[1].headers["x-seat-delivery-id"])
      .toBe(h.calls[0].headers["x-seat-delivery-id"]);
    [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({ status: "succeeded", attempts: 2 });
  });

  it("permanent failure and redirect dead-letter visibly", async () => {
    for (const status of [400, 302]) {
      const h = await harness(`s5b-dead-${status}`, () => status);
      await h.approve();
      await h.sweep();
      const [delivery] = await listWebhookDeliveries(h.tenant);
      expect(delivery).toMatchObject({
        status: "dead_letter", lastStatus: status,
      });
      const overview = await webhookOverview(h.tenant, { env: ENV });
      expect(overview.deadLetters).toBe(1);
    }
  });
});

describe("gate refusals at attempt time (fetcher never called)", () => {
  it("disabled endpoint (kill switch) refuses", async () => {
    const h = await harness("s5b-disabled");
    await h.approve();
    await setWebhookEndpointEnabled(h.tenant, h.endpointId, false, { env: ENV });
    await h.sweep();
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery.status).toBe("dead_letter");
    expect(delivery.lastErrorCode).toBe("disabled");
  });

  it("approval older than 24h at attempt time refuses", async () => {
    const h = await harness("s5b-expired");
    await h.approve();
    await h.sweep(new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({
      status: "dead_letter", lastErrorCode: "approval_expired",
    });
  });

  it("body changed after pinning refuses as approval mismatch", async () => {
    const h = await harness("s5b-mismatch");
    await h.approve();
    await (await getDb()).prepare(
      `UPDATE automation_outbox SET payload_json = ?
       WHERE tenant_id = ?`,
    ).run(JSON.stringify({ guestId: "g-x", confirmedCount: 99 }), h.tenant);
    await h.sweep();
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({
      status: "dead_letter", lastErrorCode: "approval_mismatch",
    });
  });

  it("PII-shaped payload tamper refuses end-to-end", async () => {
    const h = await harness("s5b-pii");
    const store = new DbAutomationStore();
    const [run] = await store.listRuns(h.tenant);
    await (await getDb()).prepare(
      `UPDATE automation_outbox SET payload_json = ? WHERE tenant_id = ?`,
    ).run(JSON.stringify({ guestId: "g-x", phone: "+201000000000" }), h.tenant);
    const engine = new AutomationEngine({ store, port: createAutomationPort() });
    await engine.decideRun(human(h.tenant), run.id, true, run.bindingHash);
    await h.sweep(); // no pin: sender must still refuse the body itself
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery.status).toBe("dead_letter");
  });

  it("master key gone at attempt time fails closed", async () => {
    const h = await harness("s5b-nomaster");
    await h.approve();
    await runAutomationWorkerOnce({
      tenantId: h.tenant,
      webhook: {
        env: {}, resolver: async () => ["93.184.216.34"],
        fetcher: async (req) => { h.calls.push(req); return { status: 200 }; },
      },
    });
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({
      status: "dead_letter", lastErrorCode: "master_key_missing",
    });
  });

  it("private DNS at attempt time refuses (rebinding)", async () => {
    const h = await harness("s5b-rebind", () => 200, ["127.0.0.1"]);
    await h.approve();
    await h.sweep();
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery).toMatchObject({
      status: "dead_letter", lastErrorCode: "dns_private",
    });
  });
});

describe("tenant isolation", () => {
  it("foreign endpoint/deliveries invisible and refused", async () => {
    const h = await harness("s5b-iso-owner");
    await h.approve();
    await h.sweep();
    const other = await tenantId("s5b-iso-other");
    expect(await listWebhookEndpoints(other)).toEqual([]);
    expect(await listWebhookDeliveries(other)).toEqual([]);
    await expect(setWebhookEndpointEnabled(other, h.endpointId, false, { env: ENV }))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    await expect(rotateWebhookEndpoint(other, h.endpointId, { env: ENV }))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    await expect(createAutomationRule(other, {
      name: "Steal", trigger: "guest.rsvp_confirmed",
      actionKind: "webhook_delivery", askFirst: false,
      endpointId: h.endpointId,
    }, { env: ENV })).rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
  });
});
