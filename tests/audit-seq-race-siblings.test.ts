/**
 * Seq-race siblings of tests/agent-audit-seq-race.test.ts.
 *
 * automation_audit_log (migration 045) and webhook_audit_log
 * (migration 050) assigned the GLOBAL seq as MAX(seq)+1 inside
 * one INSERT..SELECT, with only non-unique (tenant, subject, seq)
 * indexes. On Postgres two concurrent appends — routinely for
 * different subjects and tenants, so a subject row lock alone
 * cannot serialise them — read the same MAX under READ COMMITTED
 * and land duplicate seq, blurring trail order. Same class as
 * agent_audit_log, same fix: one transaction, subject row locked
 * FOR UPDATE under the tenant predicate, then the constant-key
 * advisory xact lock (lockOperationId) serialising the global
 * allocator itself; SQLite serialises via BEGIN IMMEDIATE. No
 * UNIQUE(seq) migration: it would fail to build over any
 * duplicate seq the race already wrote, and renumbering an audit
 * trail rewrites the proof it exists to keep.
 *
 * The webhook append additionally had NO subject check at all:
 * any tenant could write an audit row naming another tenant's
 * endpoint/delivery (or a ghost). Every in-tree caller appends
 * only after the subject row exists under its own tenant
 * (insertEndpoint / mustEndpoint+update / ensureDelivery), so
 * the automation precedent — refuse with TENANT_MISMATCH — is
 * safe there.
 *
 * SQLite/pg-mem cannot reproduce the Postgres statement race, so
 * the RED is structural (lock machinery must exist in both
 * append paths, old one-statement allocation gone) plus, for
 * webhooks, behavioural (cross-tenant/ghost append must refuse).
 * Behavioural proof: parallel appends across subjects and
 * tenants land distinct, contiguous seq with no lost rows, and
 * appends join a caller's ambient transaction.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb, rows, withTransaction } from "@/lib/db";
import { DbAutomationStore } from "@/lib/automation/agent-events-store-db";
import type {
  AutomationAuditEntry, AutomationRule,
} from "@/lib/automation/agent-events-types";
import {
  appendWebhookAudit, insertEndpoint, type WebhookEndpoint,
} from "@/lib/webhooks/webhook-store";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;
const now = () => new Date().toISOString();

function rule(id: string, tenantId: string): AutomationRule {
  return {
    id, tenantId, name: "Chase pending", enabled: true,
    trigger: "guest.rsvp_confirmed", conditions: [],
    action: {
      kind: "organizer_task", taskKind: "review-counts",
      priority: "normal",
    },
    capabilities: [], priority: 10, maxAttempts: 3,
    backoffBaseMs: 1_000, createdBy: "owner-1",
    createdAt: now(), updatedAt: now(),
  };
}

function automationEntry(
  id: string, tenantId: string, subjectId: string,
): AutomationAuditEntry {
  return {
    id, tenantId, subjectKind: "rule", subjectId,
    action: "rule_registered", actorId: "owner-1",
    actorKind: "human", detail: "x", createdAt: now(),
  };
}

function endpoint(id: string, tenantId: string): WebhookEndpoint {
  return {
    id, tenantId, url: "https://hooks.example.com/seat-events",
    enabled: true, secretVersion: 1, createdBy: tenantId,
    createdAt: now(), updatedAt: now(), disabledAt: null,
  };
}

async function storedSeqs(
  table: "automation_audit_log" | "webhook_audit_log",
  column: "id" | "subject_id",
  values: string[],
): Promise<number[]> {
  const db = await getDb();
  const found = rows<{ seq: number }>(
    await db.prepare(
      `SELECT seq FROM ${table}
       WHERE ${column} IN (${values.map(() => "?").join(", ")})
       ORDER BY seq ASC`,
    ).all(...values),
  );
  return found.map((r) => Number(r.seq));
}

function expectContiguous(seqs: number[], count: number) {
  expect(seqs).toHaveLength(count);
  expect(new Set(seqs).size).toBe(count);
  expect(seqs).toEqual(
    Array.from({ length: count }, (_, i) => seqs[0] + i),
  );
}

describe("automation audit seq allocation", () => {
  it("parallel appends across subjects and tenants get distinct contiguous seq, none lost", async () => {
    const store = new DbAutomationStore();
    const suffix = uniq();
    const rules = [
      rule(`seq-r1-${suffix}`, "tenant-a"),
      rule(`seq-r2-${suffix}`, "tenant-a"),
      rule(`seq-r3-${suffix}`, "tenant-b"),
      rule(`seq-r4-${suffix}`, "tenant-b"),
    ];
    for (const r of rules) await store.putRule(r);

    const ids = Array.from({ length: 16 }, (_, i) => `seq-ae${i}-${suffix}`);
    await Promise.all(ids.map((id, i) => {
      const r = rules[i % rules.length];
      return store.appendAudit(automationEntry(id, r.tenantId, r.id));
    }));

    expectContiguous(
      await storedSeqs("automation_audit_log", "id", ids), 16);
    const auditA = await store.listAudit("tenant-a");
    expect(auditA.every((e) => e.tenantId === "tenant-a")).toBe(true);
    expect(auditA.map((e) => e.id)).not.toContain(ids[2]);
  });

  it("cross-tenant and ghost appends are refused and write nothing", async () => {
    const store = new DbAutomationStore();
    const suffix = uniq();
    const mine = rule(`seq-x1-${suffix}`, "tenant-a");
    await store.putRule(mine);
    const badId = `seq-abad-${suffix}`;
    await expect(store.appendAudit(
      automationEntry(badId, "tenant-b", mine.id),
    )).rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    expect(await storedSeqs("automation_audit_log", "id", [badId]))
      .toEqual([]);
    await expect(store.appendAudit(
      automationEntry(`seq-aghost-${suffix}`, "tenant-a", "no-rule"),
    )).rejects.toMatchObject({ code: "TENANT_MISMATCH" });
  });

  it("append joins a caller's ambient transaction and rolls back with it", async () => {
    const store = new DbAutomationStore();
    const suffix = uniq();
    const r = rule(`seq-amb-${suffix}`, "tenant-a");
    await store.putRule(r);
    const rolledId = `seq-arolled-${suffix}`;
    await expect(withTransaction(async () => {
      await store.appendAudit(
        automationEntry(rolledId, "tenant-a", r.id));
      throw new Error("caller aborts");
    })).rejects.toThrow("caller aborts");
    expect(await storedSeqs("automation_audit_log", "id", [rolledId]))
      .toEqual([]);
    const keptId = `seq-akept-${suffix}`;
    await withTransaction(async () => {
      await store.appendAudit(automationEntry(keptId, "tenant-a", r.id));
    });
    expect(await storedSeqs("automation_audit_log", "id", [keptId]))
      .toHaveLength(1);
  });

  it("the append path serialises allocation (tx + subject lock + allocator lock)", () => {
    const src = fs.readFileSync(path.join(
      process.cwd(), "src/lib/automation/agent-events-store-db.ts",
    ), "utf8");
    const append = src.slice(src.indexOf("async appendAudit"));
    expect(append).toContain("withTransaction");
    expect(append).toContain("FOR UPDATE");
    expect(append).toContain("lockOperationId");
    expect(append).not.toContain(
      "COALESCE((SELECT MAX(seq) FROM automation_audit_log), 0) + 1",
    );
  });
});

describe("webhook audit seq allocation", () => {
  it("parallel appends across endpoints and tenants get distinct contiguous seq, none lost", async () => {
    const suffix = uniq();
    const endpoints = [
      endpoint(`seq-w1-${suffix}`, "tenant-a"),
      endpoint(`seq-w2-${suffix}`, "tenant-a"),
      endpoint(`seq-w3-${suffix}`, "tenant-b"),
      endpoint(`seq-w4-${suffix}`, "tenant-b"),
    ];
    for (const e of endpoints) await insertEndpoint(e);

    await Promise.all(Array.from({ length: 16 }, (_, i) => {
      const e = endpoints[i % endpoints.length];
      return appendWebhookAudit({
        tenantId: e.tenantId, subjectKind: "endpoint",
        subjectId: e.id, action: "endpoint_created",
        actorId: e.tenantId, detail: "version=1", at: now(),
      });
    }));

    expectContiguous(await storedSeqs(
      "webhook_audit_log", "subject_id", endpoints.map((e) => e.id),
    ), 16);
  });

  it("cross-tenant and ghost appends are refused and write nothing", async () => {
    const suffix = uniq();
    const mine = endpoint(`seq-wx1-${suffix}`, "tenant-a");
    await insertEndpoint(mine);
    await expect(appendWebhookAudit({
      tenantId: "tenant-b", subjectKind: "endpoint",
      subjectId: mine.id, action: "endpoint_disabled",
      actorId: "tenant-b", detail: "enabled=false", at: now(),
    })).rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    await expect(appendWebhookAudit({
      tenantId: "tenant-a", subjectKind: "delivery",
      subjectId: `seq-wghost-${suffix}`, action: "delivery_failed",
      actorId: "automation-engine", detail: "attempt=1", at: now(),
    })).rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    const db = await getDb();
    const found = rows<{ n: number }>(await db.prepare(
      `SELECT COUNT(*) AS n FROM webhook_audit_log
       WHERE subject_id IN (?, ?)`,
    ).all(mine.id, `seq-wghost-${suffix}`));
    expect(Number(found[0].n)).toBe(0);
  });

  it("append joins a caller's ambient transaction and rolls back with it", async () => {
    const suffix = uniq();
    const e = endpoint(`seq-wamb-${suffix}`, "tenant-a");
    await insertEndpoint(e);
    await expect(withTransaction(async () => {
      await appendWebhookAudit({
        tenantId: "tenant-a", subjectKind: "endpoint",
        subjectId: e.id, action: "endpoint_created",
        actorId: "tenant-a", detail: "version=1", at: now(),
      });
      throw new Error("caller aborts");
    })).rejects.toThrow("caller aborts");
    expect(await storedSeqs("webhook_audit_log", "subject_id", [e.id]))
      .toEqual([]);
    await withTransaction(async () => {
      await appendWebhookAudit({
        tenantId: "tenant-a", subjectKind: "endpoint",
        subjectId: e.id, action: "endpoint_created",
        actorId: "tenant-a", detail: "version=1", at: now(),
      });
    });
    expect(await storedSeqs("webhook_audit_log", "subject_id", [e.id]))
      .toHaveLength(1);
  });

  it("the append path serialises allocation (tx + subject lock + allocator lock)", () => {
    const src = fs.readFileSync(path.join(
      process.cwd(), "src/lib/webhooks/webhook-store.ts",
    ), "utf8");
    const append = src.slice(
      src.indexOf("export async function appendWebhookAudit"));
    expect(append).toContain("withTransaction");
    expect(append).toContain("FOR UPDATE");
    expect(append).toContain("lockOperationId");
    expect(append).not.toContain(
      "COALESCE((SELECT MAX(seq) FROM webhook_audit_log), 0) + 1",
    );
  });
});
