/**
 * Webhook create-cap + mutation/audit transaction residuals.
 *
 * (1) The max-5 endpoint cap was list-then-insert with no lock:
 * concurrent creates all read "4 endpoints" (or 0) before any
 * insert lands and every one of them inserts, so an account ends
 * past the cap. The count, the insert and the audit append must
 * be one transaction serialised per tenant.
 *
 * (2) Rotate/enable (and create) committed the row write first
 * and appended the audit entry in a second transaction. If the
 * append failed, the caller got an error while the mutation had
 * already landed: a rotation burned a version whose secret was
 * never handed back, a disable landed unaudited. Concurrent
 * rotations could also append out of version order (audit seq
 * saying version=3 before version=2). Mutation + audit must be
 * one transaction, so they land together, in order, or not at
 * all.
 *
 * Audit failure is injected at the exact seam with a temporary
 * trigger aborting the audit INSERT for one action — the same
 * failure shape as a dead connection between the two writes.
 * SQLite serialises writers (BEGIN IMMEDIATE), so the Postgres
 * tenant advisory lock cannot be exercised behaviourally here;
 * one structural check pins that the create path takes it (the
 * audit-seq-race precedent).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createWebhookEndpoint, deriveWebhookSecret, listWebhookEndpoints,
  rotateWebhookEndpoint, setWebhookEndpointEnabled,
} from "@/lib/webhooks";
import { closeDb, getDb, rows, __setDbForTests } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { useTempDb } from "./setup";

const MASTER = "test-master-key-at-least-32-characters-long";
const ENV = { WEBHOOK_MASTER_KEY: MASTER };
const URL_OK = "https://hooks.example.com/seat-events";

let seq = 0;
async function freshTenant(): Promise<string> {
  seq += 1;
  const { account } = await createAccount(
    `wh-cap-tx-${seq}@example.test`, "correct-horse-battery");
  return account.id;
}

async function auditTrail(tenant: string, endpointId: string) {
  const db = await getDb();
  return rows<{ action: string; detail: string; seq: number }>(
    await db.prepare(
      `SELECT action, detail, seq FROM webhook_audit_log
       WHERE tenant_id = ? AND subject_id = ? ORDER BY seq ASC`,
    ).all(tenant, endpointId),
  );
}

/** Abort every audit INSERT for `action` until the returned undo runs. */
async function failAuditFor(action: string): Promise<() => Promise<void>> {
  const db = await getDb();
  await db.prepare(
    `CREATE TRIGGER wh_test_fail_audit
     BEFORE INSERT ON webhook_audit_log
     WHEN NEW.action = '${action}'
     BEGIN SELECT RAISE(ABORT, 'injected audit failure'); END`,
  ).run();
  return async () => {
    await (await getDb()).prepare(
      `DROP TRIGGER IF EXISTS wh_test_fail_audit`).run();
  };
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("webhook endpoint create cap", () => {
  it("concurrent creates never exceed 5 per account", async () => {
    const tenant = await freshTenant();
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        createWebhookEndpoint(tenant, URL_OK, { env: ENV })),
    );
    const created = results.filter((r) => r.status === "fulfilled");
    const refused = results.filter((r) => r.status === "rejected");
    expect(created).toHaveLength(5);
    expect(refused).toHaveLength(3);
    for (const r of refused) {
      expect((r as PromiseRejectedResult).reason)
        .toMatchObject({ code: "RULE_INVALID" });
    }
    expect(await listWebhookEndpoints(tenant)).toHaveLength(5);
    // The cap is per account: another tenant still creates.
    const other = await freshTenant();
    await createWebhookEndpoint(other, URL_OK, { env: ENV });
    expect(await listWebhookEndpoints(other)).toHaveLength(1);
  });

  it("create takes the tenant-scoped advisory lock inside its transaction", () => {
    // Structural: SQLite's BEGIN IMMEDIATE masks the missing lock,
    // Postgres READ COMMITTED does not — count-then-insert there
    // is only atomic under a per-tenant lock taken before counting.
    const src = fs.readFileSync(path.join(
      process.cwd(), "src/lib/webhooks/webhook-service.ts"), "utf8");
    const create = src.slice(
      src.indexOf("export async function createWebhookEndpoint"),
      src.indexOf("export async function setWebhookEndpointEnabled"));
    expect(create).toContain("lockOperationId");
    expect(create).toContain("webhook-endpoint-create:");
    // Create, enable/disable and rotate all route mutation+audit
    // through the one transaction helper (3 calls; the generic
    // definition itself is `withEndpointMutation<T>(`).
    expect(src).toContain("async function withEndpointMutation");
    expect(src.split("withEndpointMutation(").length - 1)
      .toBeGreaterThanOrEqual(3);
  });
});

describe("webhook mutation + audit are one transaction", () => {
  it("audit failure rolls the create back: no endpoint, no cap slot burned", async () => {
    const tenant = await freshTenant();
    const undo = await failAuditFor("endpoint_created");
    try {
      await expect(createWebhookEndpoint(tenant, URL_OK, { env: ENV }))
        .rejects.toThrow();
    } finally {
      await undo();
    }
    expect(await listWebhookEndpoints(tenant)).toEqual([]);
    const { endpoint } = await createWebhookEndpoint(
      tenant, URL_OK, { env: ENV });
    expect(await listWebhookEndpoints(tenant)).toHaveLength(1);
    expect((await auditTrail(tenant, endpoint.id)).map((a) => a.action))
      .toEqual(["endpoint_created"]);
  });

  it("audit failure rolls rotation back: version not burned, secret not lost", async () => {
    const tenant = await freshTenant();
    const { endpoint } = await createWebhookEndpoint(
      tenant, URL_OK, { env: ENV });
    const undo = await failAuditFor("endpoint_rotated");
    try {
      await expect(rotateWebhookEndpoint(tenant, endpoint.id, { env: ENV }))
        .rejects.toThrow();
    } finally {
      await undo();
    }
    const [stored] = await listWebhookEndpoints(tenant);
    expect(stored.secretVersion).toBe(1);
    expect((await auditTrail(tenant, endpoint.id)).map((a) => a.action))
      .toEqual(["endpoint_created"]);
    // The next rotation lands version 2 — the failed one burned
    // nothing, and its secret is the one handed back.
    const rotated = await rotateWebhookEndpoint(
      tenant, endpoint.id, { env: ENV });
    expect(rotated.endpoint.secretVersion).toBe(2);
    expect(rotated.secret)
      .toBe(deriveWebhookSecret(MASTER, endpoint.id, 2));
  });

  it("audit failure rolls disable back: kill switch never lands unaudited", async () => {
    const tenant = await freshTenant();
    const { endpoint } = await createWebhookEndpoint(
      tenant, URL_OK, { env: ENV });
    const undo = await failAuditFor("endpoint_disabled");
    try {
      await expect(setWebhookEndpointEnabled(
        tenant, endpoint.id, false, { env: ENV })).rejects.toThrow();
    } finally {
      await undo();
    }
    const [stored] = await listWebhookEndpoints(tenant);
    expect(stored.enabled).toBe(true);
    expect(stored.disabledAt).toBeNull();
    const disabled = await setWebhookEndpointEnabled(
      tenant, endpoint.id, false, { env: ENV });
    expect(disabled.enabled).toBe(false);
    expect((await auditTrail(tenant, endpoint.id)).map((a) => a.action))
      .toEqual(["endpoint_created", "endpoint_disabled"]);
  });

  it("concurrent rotations audit in version order by seq", async () => {
    const tenant = await freshTenant();
    const { endpoint } = await createWebhookEndpoint(
      tenant, URL_OK, { env: ENV });
    await Promise.all([
      rotateWebhookEndpoint(tenant, endpoint.id, { env: ENV }),
      rotateWebhookEndpoint(tenant, endpoint.id, { env: ENV }),
      rotateWebhookEndpoint(tenant, endpoint.id, { env: ENV }),
    ]);
    const rotations = (await auditTrail(tenant, endpoint.id))
      .filter((a) => a.action === "endpoint_rotated");
    expect(rotations.map((a) => a.detail))
      .toEqual(["version=2", "version=3", "version=4"]);
  });
});
