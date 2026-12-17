/**
 * Agentic slice B continuation — durable store (migration 044),
 * crash recovery, and the first real tools. Flag stays OFF in
 * product; every runtime here is constructed explicitly with
 * AGENT_TOOLS=on in its env, exactly as a future route must.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  AgentRuntime, AgentToolRegistry, DbAgentStore,
  createDefaultAgentRegistry, requiresApproval,
  type AgentTenantContext,
} from "@/lib/agent";
import { closeDb, getDb, __setDbForTests } from "@/lib/db";
import { listMigrationFiles, migrateDatabase, MIGRATIONS_DIR } from "@/lib/migrations";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { getEvent } from "@/lib/events";
import { makeEvent, useTempDb } from "./setup";
import { createPgMemAdapter } from "./pgmem";

const ON = { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" };
let accountA = "";
let accountB = "";
let eventA = "";
let eventB = "";

const agentA = (): AgentTenantContext => ({
  tenantId: accountA, eventId: null, actorId: "agent-1", actorKind: "agent",
});
const humanA = (): AgentTenantContext => ({
  tenantId: accountA, eventId: null, actorId: "human-1", actorKind: "human",
});
const strangerB = (): AgentTenantContext => ({
  tenantId: accountB, eventId: null, actorId: "human-2", actorKind: "human",
});

function runtime(store = new DbAgentStore(), now?: () => Date) {
  return new AgentRuntime({
    registry: createDefaultAgentRegistry(), store, env: ON, now,
  });
}

beforeAll(async () => {
  await useTempDb();
  accountA = (await createAccount("agent-a@example.com", "correct-horse-battery")).account.id;
  accountB = (await createAccount("agent-b@example.com", "correct-horse-battery")).account.id;
  eventA = (await makeEvent("Agent A Night")).id;
  eventB = (await makeEvent("Agent B Night")).id;
  expect(await claimEvent(eventA, accountA)).toEqual({ outcome: "claimed" });
  expect(await claimEvent(eventB, accountB)).toEqual({ outcome: "claimed" });
});

afterAll(async () => {
  await __setDbForTests(null);
  await closeDb();
});

describe("migration 044", () => {
  it("is recorded with the file checksum; re-running is a no-op", async () => {
    const db = await getDb();
    const file = listMigrationFiles(MIGRATIONS_DIR)
      .find((f) => f.version === "044")!;
    expect(file.name).toBe("044-agent-tasks.sql");
    const recorded = await db.prepare(
      `SELECT checksum FROM schema_migrations WHERE version = '044'`,
    ).get() as { checksum: string };
    expect(recorded.checksum).toBe(file.checksum);
    const again = await migrateDatabase();
    expect(again.applied).not.toContain("044");
    expect(again.alreadyApplied).toContain("044");
  });

  it("upgrade: a 043-shaped database gains the tables, data intact", async () => {
    const db = await getDb();
    // Rewind to the 043 shape: no agent tables, no 044 record.
    await db.exec(`DROP TABLE agent_audit_log`);
    await db.exec(`DROP TABLE agent_approvals`);
    await db.exec(`DROP TABLE agent_tasks`);
    await db.prepare(
      `DELETE FROM schema_migrations WHERE version = '044'`).run();
    const report = await migrateDatabase();
    expect(report.applied).toEqual(["044"]);
    const tables = (await db.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name LIKE 'agent_%' ORDER BY name`).all() as { name: string }[])
      .map((r) => r.name);
    expect(tables).toEqual(["agent_approvals", "agent_audit_log", "agent_tasks"]);
    // Pre-existing product data survived the upgrade.
    expect((await getEvent(eventA))?.name).toBe("Agent A Night");
  });
});

describe("first real tools", () => {
  it("registers exactly the ten catalog tools with honest risks", () => {
    const registry = createDefaultAgentRegistry();
    expect(registry.list()).toEqual([
      expect.objectContaining({ name: "events.analyze", risk: "read" }),
      expect.objectContaining({ name: "events.list", risk: "read" }),
      expect.objectContaining({ name: "events.rename", risk: "write" }),
      expect.objectContaining({ name: "events.stats", risk: "read" }),
      expect.objectContaining({ name: "guests.quality", risk: "read" }),
      expect.objectContaining({ name: "invitation.design-propose", risk: "write" }),
      expect.objectContaining({ name: "ops.readiness", risk: "read" }),
      expect.objectContaining({ name: "seating.analyze", risk: "read" }),
      expect.objectContaining({ name: "seating.propose", risk: "write" }),
      expect.objectContaining({ name: "venue.layout-propose", risk: "write" }),
    ]);
    expect(requiresApproval(registry.get("events.rename")!)).toBe(true);
    expect(requiresApproval(registry.get("events.list")!)).toBe(false);
  });

  it("events.list returns only the tenant's own events", async () => {
    const task = await runtime().propose(agentA(), "events.list", {}, "list-1");
    expect(task.status).toBe("succeeded");
    const result = task.result as { events: { id: string }[] };
    expect(result.events.map((e) => e.id)).toEqual([eventA]);
  });

  it("events.stats returns counts, never guest names", async () => {
    const task = await runtime().propose(
      agentA(), "events.stats", { eventId: eventA }, "stats-1");
    expect(task.status).toBe("succeeded");
    expect(task.result).toMatchObject({
      eventId: eventA, invited: 0, confirmed: 0, shortfallGuests: 0,
    });
    expect(JSON.stringify(task.result)).not.toContain("guestName");
  });

  it("cross-tenant event reads as not found and changes nothing", async () => {
    const stats = await runtime().propose(
      agentA(), "events.stats", { eventId: eventB }, "stats-x");
    expect(stats.status).toBe("failed");
    expect(stats.errorCode).toBe("TENANT_MISMATCH");
    expect(stats.result).toBeNull();

    const rename = await runtime().propose(
      agentA(), "events.rename",
      { eventId: eventB, name: "Hijacked" }, "rename-x");
    const decided = await runtime().decide(humanA(), rename.id, true);
    expect(decided.status).toBe("failed");
    expect(decided.errorCode).toBe("TENANT_MISMATCH");
    expect((await getEvent(eventB))?.name).toBe("Agent B Night");
  });

  it("strict validation: extra fields and control characters refused", async () => {
    await expect(runtime().propose(
      agentA(), "events.stats", { eventId: eventA, phone: "x" }, "bad-1",
    )).rejects.toMatchObject({ code: "INPUT_INVALID" });
    await expect(runtime().propose(
      agentA(), "events.rename",
      { eventId: eventA, name: "Bad\u0007Name" }, "bad-2",
    )).rejects.toMatchObject({ code: "INPUT_INVALID" });
    await expect(runtime().propose(
      agentA(), "events.list", { tenantId: accountB }, "bad-3",
    )).rejects.toMatchObject({ code: "INPUT_INVALID" });
  });
});

describe("durable store", () => {
  it("round-trips task, approval and audit across store instances", async () => {
    const held = await runtime().propose(
      agentA(), "events.rename",
      { eventId: eventA, name: "Renamed Night" }, "rename-1");
    expect(held.status).toBe("pending_approval");
    // Nothing changed before the human decision.
    expect((await getEvent(eventA))?.name).toBe("Agent A Night");

    // A fresh store instance (a restarted process) sees it all.
    const store2 = new DbAgentStore();
    const seen = await store2.getTask(accountA, held.id);
    expect(seen?.status).toBe("pending_approval");
    expect(seen?.input).toEqual({ eventId: eventA, name: "Renamed Night" });
    const approval = await store2.getApproval(accountA, held.approvalId!);
    expect(approval?.decision).toBe("pending");
    expect(approval?.bindingHash).toBe(held.inputHash);

    const done = await runtime(store2).decide(humanA(), held.id, true);
    expect(done.status).toBe("succeeded");
    expect(done.result).toEqual({ eventId: eventA, name: "Renamed Night" });
    expect((await getEvent(eventA))?.name).toBe("Renamed Night");

    const audit = await store2.listAudit(accountA, held.id);
    expect(audit.map((e) => e.action)).toEqual([
      "task_created", "approval_requested", "approval_approved",
      "execution_started", "execution_succeeded",
    ]);
    expect(JSON.stringify(audit)).not.toContain("Renamed Night");
  });

  it("idempotent replay returns the same task; conflict refused", async () => {
    const replay = await runtime().propose(
      agentA(), "events.rename",
      { eventId: eventA, name: "Renamed Night" }, "rename-1");
    expect(replay.status).toBe("succeeded");
    const audit = await new DbAgentStore().listAudit(accountA, replay.id);
    expect(audit.filter((e) => e.action === "execution_started"))
      .toHaveLength(1);
    expect(audit.at(-1)?.action).toBe("idempotent_replay");

    await expect(runtime().propose(
      agentA(), "events.rename",
      { eventId: eventA, name: "Other Name" }, "rename-1",
    )).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

    // The durable UNIQUE anchor itself: a second insert with the
    // same key under a new id is the typed conflict, not a raw
    // database error and never a second task.
    const store = new DbAgentStore();
    await expect(store.putTask({ ...replay, id: "another-id" }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });

  it("cross-tenant rows are invisible and cannot be overwritten", async () => {
    const store = new DbAgentStore();
    const [mine] = await store.listTasks(accountA);
    expect(mine).toBeDefined();
    expect(await store.getTask(accountB, mine!.id)).toBeUndefined();
    expect(await store.listAudit(accountB, mine!.id)).toEqual([]);
    await expect(runtime().getTask(strangerB(), mine!.id))
      .rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
    // Same id, other tenant: the upsert guard refuses the overwrite.
    await expect(store.putTask({ ...mine!, tenantId: accountB }))
      .rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    expect((await store.getTask(accountA, mine!.id))?.tenantId)
      .toBe(accountA);
    // Audit cannot be injected into another tenant's task.
    await expect(store.appendAudit({
      id: "injected", tenantId: accountB, taskId: mine!.id,
      toolName: mine!.toolName, action: "task_created",
      actorId: "human-2", actorKind: "human", detail: "x",
      createdAt: new Date().toISOString(),
    })).rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
  });

  it("tampered approval binding and expired approval execute nothing", async () => {
    const store = new DbAgentStore();
    const held = await runtime(store).propose(
      agentA(), "events.rename",
      { eventId: eventA, name: "Tampered" }, "rename-tamper");
    const approval = await store.getApproval(accountA, held.approvalId!);
    // The store itself refuses to rewrite a binding...
    await expect(store.putApproval(
      { ...approval!, bindingHash: "0".repeat(64) },
    )).rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    // ...and a row tampered behind the store's back (raw SQL)
    // is still caught by the runtime binding check.
    await (await getDb()).prepare(
      `UPDATE agent_approvals SET binding_hash = ? WHERE id = ?`,
    ).run("0".repeat(64), held.approvalId);
    await expect(runtime(store).decide(humanA(), held.id, true))
      .rejects.toMatchObject({ code: "APPROVAL_INVALID" });
    expect((await getEvent(eventA))?.name).toBe("Renamed Night");

    let clock = new Date("2026-12-17T00:00:00Z");
    const held2 = await runtime(store, () => clock).propose(
      agentA(), "events.rename",
      { eventId: eventA, name: "Too Late" }, "rename-late");
    clock = new Date(clock.getTime() + 16 * 60 * 1000);
    await expect(runtime(store, () => clock).decide(humanA(), held2.id, true))
      .rejects.toMatchObject({ code: "APPROVAL_EXPIRED" });
    expect((await store.getTask(accountA, held2.id))?.status).toBe("expired");
    expect((await getEvent(eventA))?.name).toBe("Renamed Night");
  });

  it("running tasks recover as interrupted, once, with audit", async () => {
    const store = new DbAgentStore();
    const task = await runtime(store).propose(
      agentA(), "events.list", {}, "crash-1");
    // Simulate a process that died mid-execution.
    await store.putTask({ ...task, status: "running" });

    const off = new AgentRuntime({
      registry: createDefaultAgentRegistry(), store, env: { AGENT_TOOLS: "off" },
    });
    await expect(off.recoverInterrupted())
      .rejects.toMatchObject({ code: "AGENT_DISABLED" });

    expect(await runtime(store).recoverInterrupted()).toBe(1);
    const recovered = await store.getTask(accountA, task.id);
    expect(recovered?.status).toBe("interrupted");
    expect(recovered?.errorCode).toBe("INTERRUPTED");
    const audit = await store.listAudit(accountA, task.id);
    expect(audit.at(-1)).toMatchObject({
      action: "task_interrupted", actorKind: "system",
    });
    // Second recovery is a no-op: nothing left running.
    expect(await runtime(store).recoverInterrupted()).toBe(0);
  });
});

describe("durable store on Postgres dialect (pg-mem)", () => {
  beforeAll(async () => {
    await closeDb();
    await __setDbForTests(await createPgMemAdapter());
  });

  it("migration 044 + propose/decide/replay/recover all hold", async () => {
    const calls: string[] = [];
    const registry = new AgentToolRegistry().register({
      name: "guests.send", description: "Send", risk: "read",
      capabilities: ["send"], validate: () => null,
      handler: async () => { calls.push("send"); return { sent: true }; },
    });
    const store = new DbAgentStore();
    const rt = new AgentRuntime({ registry, store, env: ON });
    const agent: AgentTenantContext = {
      tenantId: "tenant-pg", eventId: null,
      actorId: "agent-1", actorKind: "agent",
    };
    const human: AgentTenantContext = {
      ...agent, actorId: "human-1", actorKind: "human",
    };

    const held = await rt.propose(agent, "guests.send", { phone: "x" }, "pg-1");
    expect(held.status).toBe("pending_approval");
    expect(calls).toEqual([]);
    expect(await store.getTask("other-tenant", held.id)).toBeUndefined();

    const done = await rt.decide(human, held.id, true);
    expect(done.status).toBe("succeeded");
    const replay = await rt.propose(agent, "guests.send", { phone: "x" }, "pg-1");
    expect(replay.id).toBe(held.id);
    expect(calls).toEqual(["send"]);

    await store.putTask({ ...done, status: "running" });
    expect(await rt.recoverInterrupted()).toBe(1);
    expect((await store.getTask("tenant-pg", held.id))?.status)
      .toBe("interrupted");
    const audit = await store.listAudit("tenant-pg", held.id);
    expect(audit.map((e) => e.action)).toEqual([
      "task_created", "approval_requested", "approval_approved",
      "execution_started", "execution_succeeded", "idempotent_replay",
      "task_interrupted",
    ]);
    expect(fs.existsSync("migrations/044-agent-tasks.sql")).toBe(true);
  });
});
