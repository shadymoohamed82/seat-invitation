/**
 * Agentic slice A — registry, approvals, audit, idempotency,
 * task persistence, evals. Tenant isolation, human approval for
 * sensitive tools, no business-rule bypass, flag safe, no deps.
 */
import { describe, expect, it } from "vitest";
import {
  AgentRuntime, AgentToolRegistry, MemoryAgentStore, agentToolsEnabled,
  effectiveRisk, hashBinding, requiresApproval, runAgentEvals,
  stableStringify, type AgentTenantContext,
} from "@/lib/agent";

const agent: AgentTenantContext = {
  tenantId: "tenant-a", eventId: "event-1", actorId: "agent-1", actorKind: "agent",
};
const human: AgentTenantContext = { ...agent, actorId: "human-1", actorKind: "human" };
const stranger: AgentTenantContext = { ...human, tenantId: "tenant-b" };

function fixture(env: Record<string, string | undefined> = { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" }, now?: () => Date) {
  const calls: string[] = [];
  const registry = new AgentToolRegistry()
    .register({
      name: "guests.list", description: "List", risk: "read", capabilities: [],
      validate: () => null, handler: async () => { calls.push("list"); return { n: 2 }; },
    })
    .register({
      name: "guests.send", description: "Send", risk: "read", capabilities: ["send"],
      validate: (i: { phone?: string }) => (i.phone ? null : "phone required"),
      handler: async () => { calls.push("send"); return { sent: true }; },
    })
    .register({
      name: "notes.append", description: "Note", risk: "write", capabilities: [],
      autoApproveWrite: true, validate: () => null,
      handler: async () => { calls.push("note"); return { ok: true }; },
    })
    .register({
      name: "seats.assign", description: "Assign", risk: "write", capabilities: [],
      validate: () => null,
      handler: async () => { calls.push("assign"); throw new Error("SEAT_TAKEN"); },
    });
  const store = new MemoryAgentStore();
  return { registry, store, calls, runtime: new AgentRuntime({ registry, store, env, now }) };
}

describe("flag safety", () => {
  it("unset/on engage the deterministic core; off/typo refuse", () => {
    expect(agentToolsEnabled({ AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" })).toBe(true);
    expect(agentToolsEnabled({})).toBe(true);
    for (const v of ["off", "", "ON", "true", "1", " on"]) {
      expect(agentToolsEnabled({ AGENT_TOOLS: v })).toBe(false);
    }
  });
  it("flag off refuses before touching the store", async () => {
    const { runtime, store } = fixture({ AGENT_TOOLS: "off" });
    await expect(runtime.propose(agent, "guests.list", {}, "k"))
      .rejects.toMatchObject({ code: "AGENT_DISABLED" });
    expect(await store.listTasks("tenant-a")).toEqual([]);
  });
});

describe("registry", () => {
  it("sensitive capabilities cannot be classified down", () => {
    const { registry } = fixture();
    expect(registry.get("guests.send")?.risk).toBe("sensitive");
    expect(effectiveRisk(registry.get("guests.send")!)).toBe("sensitive");
    expect(requiresApproval(registry.get("guests.send")!)).toBe(true);
    expect(requiresApproval(registry.get("notes.append")!)).toBe(false);
    expect(requiresApproval(registry.get("seats.assign")!)).toBe(true);
  });
  it("rejects duplicates and malformed names; list is safe metadata", () => {
    const { registry } = fixture();
    expect(() => registry.register({
      name: "guests.list", description: "x", risk: "read", capabilities: [],
      validate: () => null, handler: async () => null,
    })).toThrowError(expect.objectContaining({ code: "TOOL_DUPLICATE" }));
    expect(() => new AgentToolRegistry().register({
      name: "SendEverything", description: "x", risk: "read", capabilities: [],
      validate: () => null, handler: async () => null,
    })).toThrowError(expect.objectContaining({ code: "TOOL_INVALID" }));
    expect(registry.list().map((t) => t.name)).toContain("guests.send");
    expect(JSON.stringify(registry.list())).not.toContain("handler");
  });
});

describe("propose / approve / execute", () => {
  it("read and auto-approved write run; sensitive waits, sends nothing", async () => {
    const { runtime, calls } = fixture();
    expect((await runtime.propose(agent, "guests.list", {}, "a")).status).toBe("succeeded");
    expect((await runtime.propose(agent, "notes.append", {}, "b")).status).toBe("succeeded");
    const held = await runtime.propose(agent, "guests.send", { phone: "+20100" }, "c");
    expect(held.status).toBe("pending_approval");
    expect(calls).toEqual(["list", "note"]);
    const done = await runtime.decide(human, held.id, true);
    expect(done.status).toBe("succeeded");
    expect(calls).toEqual(["list", "note", "send"]);
  });
  it("rejection never executes; decided task cannot be re-decided", async () => {
    const { runtime, calls } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "r");
    expect((await runtime.decide(human, held.id, false)).status).toBe("rejected");
    expect(calls).toEqual([]);
    await expect(runtime.decide(human, held.id, true))
      .rejects.toMatchObject({ code: "TASK_STATE" });
  });
  it("agent and requester cannot approve; unknown tool/input refused", async () => {
    const { runtime } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "s");
    await expect(runtime.decide(agent, held.id, true))
      .rejects.toMatchObject({ code: "APPROVAL_SELF" });
    await expect(runtime.decide({ ...human, actorId: "agent-1" }, held.id, true))
      .rejects.toMatchObject({ code: "APPROVAL_SELF" });
    await expect(runtime.propose(agent, "nope.nope", {}, "t"))
      .rejects.toMatchObject({ code: "TOOL_NOT_FOUND" });
    await expect(runtime.propose(agent, "guests.send", {}, "u"))
      .rejects.toMatchObject({ code: "INPUT_INVALID" });
    await expect(runtime.propose({ ...agent, tenantId: " " }, "guests.list", {}, "v"))
      .rejects.toMatchObject({ code: "TENANT_REQUIRED" });
  });
  it("approval does not bypass business rules", async () => {
    const { runtime } = fixture();
    const held = await runtime.propose(agent, "seats.assign", {}, "w");
    const done = await runtime.decide(human, held.id, true);
    expect(done.status).toBe("failed");
    expect(done.errorCode).toBe("HANDLER_FAILED");
  });
  it("expired approval executes nothing and marks the task expired", async () => {
    let clock = new Date("2026-12-17T00:00:00Z");
    const { runtime, calls } = fixture({ AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" }, () => clock);
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "x");
    clock = new Date(clock.getTime() + 16 * 60 * 1000);
    await expect(runtime.decide(human, held.id, true))
      .rejects.toMatchObject({ code: "APPROVAL_EXPIRED" });
    expect((await runtime.getTask(human, held.id)).status).toBe("expired");
    expect(calls).toEqual([]);
  });
  it("tampered binding is refused", async () => {
    const { runtime, store } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "y");
    const approval = await store.getApproval("tenant-a", held.approvalId!);
    await store.putApproval({ ...approval!, bindingHash: "0".repeat(64) });
    await expect(runtime.decide(human, held.id, true))
      .rejects.toMatchObject({ code: "APPROVAL_INVALID" });
  });
});

describe("tenant isolation", () => {
  it("cross-tenant task/approval/audit are invisible", async () => {
    const { runtime, store } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "secret-phone" }, "z");
    await expect(runtime.getTask(stranger, held.id))
      .rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
    await expect(runtime.decide(stranger, held.id, true))
      .rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
    expect(await store.listTasks("tenant-b")).toEqual([]);
    expect(await store.listAudit("tenant-b")).toEqual([]);
    expect(await store.getApproval("tenant-b", held.approvalId!)).toBeUndefined();
  });
  it("same idempotency key in another tenant is a different task", async () => {
    const { runtime } = fixture();
    const a = await runtime.propose(agent, "guests.list", {}, "same");
    const b = await runtime.propose({ ...agent, tenantId: "tenant-b" }, "guests.list", {}, "same");
    expect(b.id).not.toBe(a.id);
  });
});

describe("idempotency + audit + persistence", () => {
  it("replay returns same task, handler runs once; conflict refused", async () => {
    const { runtime, calls } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "idem");
    await runtime.decide(human, held.id, true);
    const replay = await runtime.propose(agent, "guests.send", { phone: "x" }, "idem");
    expect(replay.id).toBe(held.id);
    expect(calls).toEqual(["send"]);
    await expect(runtime.propose(agent, "guests.send", { phone: "other" }, "idem"))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
  it("audit records transitions with hashes only, never values", async () => {
    const { runtime, store } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "secret-phone" }, "aud");
    await runtime.decide(human, held.id, true);
    const audit = await store.listAudit("tenant-a", held.id);
    expect(audit.map((e) => e.action)).toEqual([
      "task_created", "approval_requested", "approval_approved",
      "execution_started", "execution_succeeded",
    ]);
    expect(JSON.stringify(audit)).not.toContain("secret-phone");
  });
  it("snapshot/restore resumes pending approval; running becomes interrupted", async () => {
    const { runtime, store, registry } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "snap");
    const running = { ...(await runtime.propose(agent, "guests.list", {}, "run")), status: "running" as const };
    await store.putTask(running);
    const restored = MemoryAgentStore.restore(store.snapshot());
    const runtime2 = new AgentRuntime({ registry, store: restored, env: { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" } });
    expect((await runtime2.decide(human, held.id, true)).status).toBe("succeeded");
    expect((await restored.getTask("tenant-a", running.id))?.status).toBe("interrupted");
  });
  it("cancel only from pending/approved", async () => {
    const { runtime } = fixture();
    const held = await runtime.propose(agent, "guests.send", { phone: "x" }, "can");
    expect((await runtime.cancel(human, held.id)).status).toBe("cancelled");
    await expect(runtime.cancel(human, held.id))
      .rejects.toMatchObject({ code: "TASK_STATE" });
  });
  it("hashing is key-order stable", () => {
    expect(stableStringify({ b: 1, a: [2, { d: 4, c: 3 }] }))
      .toBe(stableStringify({ a: [2, { c: 3, d: 4 }], b: 1 }));
    expect(hashBinding({ a: 1 })).toHaveLength(64);
  });
});

describe("golden evals", () => {
  it("all scenarios pass", async () => {
    const results = await runAgentEvals();
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(results).toHaveLength(6);
  });
});
