/**
 * Recovery5 Lane A — proven-defect probes for agent tools/approvals.
 * (1) Concurrent propose with one idempotency key + same input must
 *     replay the winner, not conflict (route contract: same key +
 *     same input replays; different input conflicts).
 * (2) Crash-stuck durable states must terminalize on recovery:
 *     approved-but-never-ran, pending whose approval was already
 *     decided/expired, and pending with no approval row (crash
 *     mid-propose) otherwise sit forever — undecidable, listed as
 *     pending, and idempotent replay returns the dead task.
 *     A genuinely waiting pending approval must survive recovery.
 * Nothing here enables model execution or MCP; deterministic only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AgentRuntime, AgentToolRegistry, DbAgentStore, hashBinding,
  type AgentApproval, type AgentTask, type AgentTenantContext,
} from "@/lib/agent";
import { closeDb, __setDbForTests } from "@/lib/db";
import { useTempDb } from "./setup";

const ON = { AGENT_TOOLS: "on" };
const NOW = new Date("2026-12-28T12:00:00.000Z");
const agent: AgentTenantContext = {
  tenantId: "tenant-a", eventId: null,
  actorId: "agent-1", actorKind: "agent",
};

function registry(calls: string[]) {
  return new AgentToolRegistry().register({
    name: "events.rename", description: "Rename", risk: "write",
    capabilities: [], validate: () => null,
    handler: async () => { calls.push("rename"); return { ok: true }; },
  });
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("concurrent idempotent propose", () => {
  it("same key + same input: both callers get the one task", async () => {
    const calls: string[] = [];
    const store = new DbAgentStore();
    const rt = new AgentRuntime({
      registry: registry(calls), store, env: ON, now: () => NOW,
    });
    const input = { eventId: "event-1", name: "New Name" };
    const settled = await Promise.allSettled([
      rt.propose(agent, "events.rename", input, "race-1"),
      rt.propose(agent, "events.rename", input, "race-1"),
    ]);
    const values = settled.map((s) => {
      if (s.status === "rejected") throw s.reason;
      return s.value;
    });
    expect(values[0]!.id).toBe(values[1]!.id);
    expect(values[0]!.status).toBe("pending_approval");
    expect(await store.listTasks("tenant-a")).toHaveLength(1);
    expect(calls).toEqual([]);
  });

  it("same key + different input still conflicts", async () => {
    const store = new DbAgentStore();
    const rt = new AgentRuntime({
      registry: registry([]), store, env: ON, now: () => NOW,
    });
    await expect(rt.propose(
      agent, "events.rename",
      { eventId: "event-1", name: "Other" }, "race-1",
    )).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
});

function seedTask(
  store: DbAgentStore, id: string,
  status: AgentTask["status"], approvalId: string | null,
): Promise<void> {
  const input = { eventId: "event-1", name: `Name ${id}` };
  return store.putTask({
    id, tenantId: "tenant-a", eventId: "event-1",
    toolName: "events.rename", risk: "write", status, input,
    inputHash: hashBinding({
      tenantId: "tenant-a", toolName: "events.rename", input,
    }),
    idempotencyKey: `seed-${id}`, requestedBy: "agent-1",
    approvalId, result: null, errorCode: null,
    createdAt: "2026-12-28T11:00:00.000Z",
    updatedAt: "2026-12-28T11:00:00.000Z",
  });
}

function seedApproval(
  store: DbAgentStore, taskId: string,
  decision: AgentApproval["decision"], expiresAt: string,
  consumedAt: string | null = null,
): Promise<void> {
  const input = { eventId: "event-1", name: `Name ${taskId}` };
  return store.putApproval({
    id: `appr-${taskId}`, taskId, tenantId: "tenant-a",
    bindingHash: hashBinding({
      tenantId: "tenant-a", toolName: "events.rename", input,
    }),
    requestedAt: "2026-12-28T11:00:00.000Z", expiresAt,
    decidedBy: decision === "pending" ? null : "human-1",
    decision,
    decidedAt: decision === "pending"
      ? null : "2026-12-28T11:05:00.000Z",
    consumedAt,
  });
}

describe("durable recovery of crash-stuck states", () => {
  it("terminalizes stuck tasks, keeps a live pending approval", async () => {
    const store = new DbAgentStore();
    const future = "2026-12-28T13:00:00.000Z";
    const past = "2026-12-28T11:15:00.000Z";
    // Crash after approval claimed + task approved, before running.
    await seedTask(store, "t-approved", "approved", "appr-t-approved");
    await seedApproval(store, "t-approved", "approved", future);
    // Crash after rejection claimed, before task row caught up.
    await seedTask(store, "t-rejected", "pending_approval", "appr-t-rejected");
    await seedApproval(store, "t-rejected", "rejected", future);
    // Crash after expiry claimed, before task row caught up.
    await seedTask(store, "t-expired", "pending_approval", "appr-t-expired");
    await seedApproval(store, "t-expired", "expired", past);
    // Window passed, nobody decided: stays listed as expired
    // until the owner decides — recovery must not hide it.
    await seedTask(store, "t-stale", "pending_approval", "appr-t-stale");
    await seedApproval(store, "t-stale", "pending", past);
    // Crash mid-propose: task row exists, approval never landed.
    await seedTask(store, "t-orphan", "pending_approval", null);
    // Genuinely waiting: must survive recovery untouched.
    await seedTask(store, "t-waiting", "pending_approval", "appr-t-waiting");
    await seedApproval(store, "t-waiting", "pending", future);
    // Existing behaviour: running -> interrupted.
    await seedTask(store, "t-running", "running", "appr-t-running");
    await seedApproval(
      store, "t-running", "approved", future, "2026-12-28T11:06:00.000Z");

    const rt = new AgentRuntime({
      registry: registry([]), store, env: ON, now: () => NOW,
    });
    expect(await rt.recoverInterrupted()).toBe(5);

    const status = async (id: string) =>
      (await store.getTask("tenant-a", id))?.status;
    expect(await status("t-approved")).toBe("interrupted");
    expect(await status("t-rejected")).toBe("rejected");
    expect(await status("t-expired")).toBe("expired");
    expect(await status("t-orphan")).toBe("interrupted");
    expect(await status("t-running")).toBe("interrupted");
    expect(await status("t-waiting")).toBe("pending_approval");
    expect(await status("t-stale")).toBe("pending_approval");
    expect((await store.getApproval("tenant-a", "appr-t-stale"))
      ?.decision).toBe("pending");
    expect((await store.getApproval("tenant-a", "appr-t-waiting"))
      ?.decision).toBe("pending");

    // Audit: hash-only system rows, no input values anywhere.
    for (const id of ["t-approved", "t-rejected", "t-expired",
      "t-orphan", "t-running"]) {
      const audit = await store.listAudit("tenant-a", id);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorKind: "system" });
      expect(JSON.stringify(audit)).not.toContain(`Name ${id}`);
    }
    expect(await store.listAudit("tenant-a", "t-waiting")).toEqual([]);
    expect(await store.listAudit("tenant-a", "t-stale")).toEqual([]);

    // Recovery is idempotent: a second pass changes nothing.
    expect(await rt.recoverInterrupted()).toBe(0);
    expect(await status("t-waiting")).toBe("pending_approval");
  });
});
