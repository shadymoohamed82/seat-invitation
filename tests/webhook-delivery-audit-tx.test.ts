/**
 * Webhook delivery outcome + audit are one transaction.
 *
 * finishDelivery/refuseDelivery committed first and the audit
 * append ran in a second transaction: an append failure left a
 * delivery succeeded/dead-lettered with no audit row (and the
 * caller saw an error for an outcome that had already landed),
 * so the audit trail silently disagreed with delivery state.
 * Outcome + audit must land together or not at all; the send
 * itself never holds a transaction. Audit failure is injected
 * with a trigger aborting the audit INSERT for one action —
 * the endpoint-mutation precedent.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AutomationEngine, DbAutomationStore, automationIdempotencyKey,
  createAutomationPort, emitDomainEvent, runAutomationWorkerOnce,
  type AutomationActor, type DomainEventInput,
} from "@/lib/automation";
import { createAutomationRule } from "@/lib/automation/automation-service";
import {
  createWebhookEndpoint, executeWebhookDelivery,
  listWebhookDeliveries, pinApprovedWebhookDelivery,
  setWebhookEndpointEnabled, type WebhookFetchRequest,
} from "@/lib/webhooks";
import { closeDb, getDb, rows, __setDbForTests } from "@/lib/db";
import { makeEvent, useTempDb } from "./setup";
import { createAccount } from "@/lib/host-accounts";

const MASTER = "test-master-key-at-least-32-characters-long";
const ENV = { WEBHOOK_MASTER_KEY: MASTER };
const URL_OK = "https://hooks.example.com/seat-events";

const system = (t: string): AutomationActor =>
  ({ tenantId: t, actorId: "domain", actorKind: "system" });
const human = (t: string): AutomationActor =>
  ({ tenantId: t, actorId: t, actorKind: "human" });

let seq = 0;
async function harness(label: string, status = 200) {
  seq += 1;
  const { account } = await createAccount(
    `${label}-${seq}@example.test`, "correct-horse-battery");
  const tenant = account.id;
  const event = await makeEvent();
  await (await getDb()).prepare(
    `UPDATE events SET owner_account_id = ? WHERE id = ?`,
  ).run(tenant, event.id);
  const { endpoint } = await createWebhookEndpoint(
    tenant, URL_OK, { env: ENV });
  await createAutomationRule(tenant, {
    name: "Send to my program", trigger: "guest.rsvp_confirmed",
    actionKind: "webhook_delivery", askFirst: false,
    endpointId: endpoint.id,
  }, { env: ENV });
  const calls: WebhookFetchRequest[] = [];
  const deps = {
    env: ENV,
    resolver: async () => ["93.184.216.34"],
    fetcher: async (req: WebhookFetchRequest) => {
      calls.push(req);
      return { status };
    },
  };
  const input: DomainEventInput = {
    type: "guest.rsvp_confirmed", version: 1, tenantId: tenant,
    occasionId: event.id,
    idempotencyKey: automationIdempotencyKey(
      "guest.rsvp_confirmed", event.id, `g-${seq}`),
    occurredAt: new Date().toISOString(),
    payload: { guestId: `g-${seq}`, confirmedCount: 1 },
  };
  await emitDomainEvent(system(tenant), input);
  await runAutomationWorkerOnce({ tenantId: tenant, webhook: deps });
  const store = new DbAutomationStore();
  const [run] = await store.listRuns(tenant);
  const engine = new AutomationEngine({
    store, port: createAutomationPort(),
  });
  await engine.decideRun(human(tenant), run.id, true, run.bindingHash);
  await pinApprovedWebhookDelivery(tenant, run.id, { env: ENV });
  const execute = () => executeWebhookDelivery(
    {
      tenantId: tenant, occasionId: event.id, runId: run.id,
      idempotencyKey: run.idempotencyKey,
      eventType: "guest.rsvp_confirmed",
    },
    endpoint.id, deps,
  );
  return { tenant, endpointId: endpoint.id, calls, execute };
}

async function failAuditFor(action: string): Promise<() => Promise<void>> {
  const db = await getDb();
  await db.prepare(
    `CREATE TRIGGER wh_test_fail_delivery_audit
     BEFORE INSERT ON webhook_audit_log
     WHEN NEW.action = '${action}'
     BEGIN SELECT RAISE(ABORT, 'injected audit failure'); END`,
  ).run();
  return async () => {
    await (await getDb()).prepare(
      `DROP TRIGGER IF EXISTS wh_test_fail_delivery_audit`).run();
  };
}

async function deliveryAudit(tenant: string) {
  return rows<{ action: string }>(
    await (await getDb()).prepare(
      `SELECT action FROM webhook_audit_log
       WHERE tenant_id = ? AND subject_kind = 'delivery' ORDER BY seq ASC`,
    ).all(tenant),
  );
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("webhook delivery outcome + audit are one transaction", () => {
  it("audit failure rolls the success finish back: not succeeded unaudited", async () => {
    const h = await harness("wh-delivery-tx-success");
    const undo = await failAuditFor("delivery_succeeded");
    try {
      await expect(h.execute()).rejects.toThrow();
    } finally {
      await undo();
    }
    expect(h.calls).toHaveLength(1); // the send itself happened
    const [delivery] = await listWebhookDeliveries(h.tenant);
    // Finish rolled back with the audit: still claimed, reclaimable
    // after its lease — never "succeeded" with no audit row.
    expect(delivery.status).toBe("sending");
    expect(await deliveryAudit(h.tenant)).toEqual([]);
  });

  it("audit failure rolls the refusal back: not dead-lettered unaudited", async () => {
    const h = await harness("wh-delivery-tx-refuse");
    await setWebhookEndpointEnabled(h.tenant, h.endpointId, false, { env: ENV });
    const undo = await failAuditFor("delivery_refused");
    try {
      await expect(h.execute()).rejects.toThrow();
    } finally {
      await undo();
    }
    expect(h.calls).toHaveLength(0);
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery.status).toBe("pending");
    expect(await deliveryAudit(h.tenant)).toEqual([]);
    // With the audit path healthy the refusal lands, audited.
    await expect(h.execute()).rejects.toMatchObject({
      code: "ACTION_PERMANENT",
    });
    const [after] = await listWebhookDeliveries(h.tenant);
    expect(after.status).toBe("dead_letter");
    expect((await deliveryAudit(h.tenant)).map((a) => a.action))
      .toEqual(["delivery_refused"]);
  });

  it("audit failure rolls a retryable failure finish back too", async () => {
    const h = await harness("wh-delivery-tx-failed", 500);
    const undo = await failAuditFor("delivery_failed");
    try {
      await expect(h.execute()).rejects.toThrow();
    } finally {
      await undo();
    }
    const [delivery] = await listWebhookDeliveries(h.tenant);
    expect(delivery.status).toBe("sending");
    expect(await deliveryAudit(h.tenant)).toEqual([]);
  });
});
