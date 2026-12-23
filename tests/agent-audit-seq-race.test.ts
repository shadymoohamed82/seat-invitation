/**
 * Lane B — agent audit seq race. appendAudit assigned the GLOBAL
 * seq as MAX(seq)+1 inside one INSERT..SELECT with no unique
 * index (migration 044: idx_agent_audit_tenant_task is non-unique
 * and seq has no UNIQUE). On Postgres two concurrent appends —
 * routinely for DIFFERENT tasks/tenants, so a parent-task row
 * lock alone cannot serialise them — read the same MAX under
 * READ COMMITTED and land duplicate seq, blurring trail order.
 *
 * Fix shape (house precedents): one transaction, parent task row
 * locked FOR UPDATE with the tenant predicate (link-resends /
 * print-version), plus the constant-key advisory xact lock
 * (lockOperationId) serialising the global allocator itself;
 * SQLite serialises via BEGIN IMMEDIATE. No UNIQUE(seq)
 * migration: it would fail to build over any duplicate seq the
 * race already wrote, and renumbering an audit trail rewrites
 * the proof it exists to keep.
 *
 * SQLite/pg-mem cannot reproduce the Postgres statement race
 * (single synchronous statement / no real concurrency), so the
 * RED here is structural — the lock machinery must exist in the
 * append path — plus the behavioural proof that parallel
 * appends across tasks and tenants land distinct, contiguous,
 * monotonic seq with no lost rows, and that appends still join
 * a caller's ambient transaction instead of nesting one.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb } from "./setup";
import { getDb, rows, withTransaction } from "@/lib/db";
import { DbAgentStore } from "@/lib/agent-store-db";
import type { AgentAuditEntry, AgentTask } from "@/lib/agent-types";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;
const now = () => new Date().toISOString();

function task(id: string, tenantId: string): AgentTask {
  return {
    id,
    tenantId,
    eventId: null,
    toolName: "events.list",
    risk: "read",
    status: "succeeded",
    input: {},
    inputHash: "a".repeat(64),
    idempotencyKey: `key-${id}`,
    requestedBy: "agent-1",
    approvalId: null,
    result: null,
    errorCode: null,
    createdAt: now(),
    updatedAt: now(),
  };
}

function entry(
  id: string,
  tenantId: string,
  taskId: string,
): AgentAuditEntry {
  return {
    id,
    tenantId,
    taskId,
    toolName: "events.list",
    action: "task_created",
    actorId: "agent-1",
    actorKind: "agent",
    detail: "hash=abc",
    createdAt: now(),
  };
}

async function storedSeqs(ids: string[]): Promise<number[]> {
  const db = await getDb();
  const found = rows<{ id: string; seq: number }>(
    await db
      .prepare(
        `SELECT id, seq FROM agent_audit_log
         WHERE id IN (${ids.map(() => "?").join(", ")}) ORDER BY seq ASC`,
      )
      .all(...ids),
  );
  return found.map((r) => Number(r.seq));
}

describe("agent audit seq allocation", () => {
  it("parallel appends across tasks and tenants get distinct contiguous seq, none lost", async () => {
    const store = new DbAgentStore();
    const suffix = uniq();
    const tasks = [
      task(`seq-t1-${suffix}`, "tenant-a"),
      task(`seq-t2-${suffix}`, "tenant-a"),
      task(`seq-t3-${suffix}`, "tenant-b"),
      task(`seq-t4-${suffix}`, "tenant-b"),
    ];
    for (const t of tasks) await store.putTask(t);

    const ids = Array.from({ length: 16 }, (_, i) => `seq-e${i}-${suffix}`);
    await Promise.all(
      ids.map((id, i) => {
        const t = tasks[i % tasks.length];
        return store.appendAudit(entry(id, t.tenantId, t.id));
      }),
    );

    const seqs = await storedSeqs(ids);
    expect(seqs).toHaveLength(16);
    expect(new Set(seqs).size).toBe(16);
    // Contiguous above whatever the trail already held: no gaps
    // burned by rolled-back or duplicated allocation.
    expect(seqs).toEqual(
      Array.from({ length: 16 }, (_, i) => seqs[0] + i),
    );
    // Tenant reads stay isolated and seq-ordered.
    const auditA = await store.listAudit("tenant-a");
    expect(auditA.every((e) => e.tenantId === "tenant-a")).toBe(true);
    expect(auditA.map((e) => e.id)).not.toContain(ids[2]);
  });

  it("cross-tenant append is still refused and writes nothing", async () => {
    const store = new DbAgentStore();
    const suffix = uniq();
    const mine = task(`seq-x1-${suffix}`, "tenant-a");
    await store.putTask(mine);
    const badId = `seq-bad-${suffix}`;
    await expect(
      store.appendAudit(entry(badId, "tenant-b", mine.id)),
    ).rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
    expect(await storedSeqs([badId])).toEqual([]);
    await expect(
      store.appendAudit(entry(`seq-ghost-${suffix}`, "tenant-a", "no-task")),
    ).rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
  });

  it("append joins a caller's ambient transaction and rolls back with it", async () => {
    const store = new DbAgentStore();
    const suffix = uniq();
    const t = task(`seq-amb-${suffix}`, "tenant-a");
    await store.putTask(t);
    const rolledId = `seq-rolled-${suffix}`;
    await expect(
      withTransaction(async () => {
        await store.appendAudit(entry(rolledId, "tenant-a", t.id));
        throw new Error("caller aborts");
      }),
    ).rejects.toThrow("caller aborts");
    expect(await storedSeqs([rolledId])).toEqual([]);

    const keptId = `seq-kept-${suffix}`;
    await withTransaction(async () => {
      await store.appendAudit(entry(keptId, "tenant-a", t.id));
    });
    expect(await storedSeqs([keptId])).toHaveLength(1);
  });

  it("the append path serialises allocation (tx + parent lock + allocator lock)", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/lib/agent-store-db.ts"),
      "utf8",
    );
    const append = src.slice(src.indexOf("async appendAudit"));
    expect(append).toContain("withTransaction");
    expect(append).toContain("FOR UPDATE");
    expect(append).toContain("lockOperationId");
    // The old unserialised one-statement MAX(seq)+1 must be gone
    // from the append path (allocation reads MAX under the locks).
    expect(append).not.toContain(
      "COALESCE((SELECT MAX(seq) FROM agent_audit_log), 0) + 1",
    );
  });
});
