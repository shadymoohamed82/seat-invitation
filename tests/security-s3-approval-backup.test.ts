/**
 * Security lane S3 — teddy approval replay + backup restore guard.
 * Fail-first defects pinned here:
 * - Two concurrent decide() calls on one pending approval must not
 *   both execute: approval is single-use even under double-tap /
 *   two tabs, not only sequentially.
 * - A decision already recorded on the approval (rejected, e.g. a
 *   crash after the approval write but before the task write) must
 *   never be re-decided into an execution.
 * - Restore without force must refuse a target holding ANY data
 *   (accounts/sessions/venues…), not only events: the restore
 *   deletes every backed-up table, so an account-only production
 *   database was silently wiped by an unforced restore.
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  AgentRuntime, AgentToolRegistry, MemoryAgentStore,
  type AgentTenantContext,
} from "@/lib/agent";
import { dumpDatabase, restoreDatabase } from "@/lib/backup";
import { createAccount } from "@/lib/host-accounts";
import { useTempDb } from "./setup";

const ENV = { AGENT_TOOLS: "on" };
const agentCtx: AgentTenantContext = {
  tenantId: "acct-1", eventId: null,
  actorId: "organizer-assistant", actorKind: "agent",
};
const humanCtx: AgentTenantContext = {
  tenantId: "acct-1", eventId: null,
  actorId: "acct-1", actorKind: "human",
};

function harness() {
  let runs = 0;
  const registry = new AgentToolRegistry();
  registry.register({
    name: "events.rename",
    description: "counting write tool for approval replay tests",
    risk: "write",
    capabilities: [],
    validate: () => null,
    handler: async () => {
      runs++;
      await new Promise((r) => setTimeout(r, 10));
      return { ok: true };
    },
  });
  const store = new MemoryAgentStore();
  const runtime = new AgentRuntime({ registry, store, env: ENV });
  return { runtime, store, runs: () => runs };
}

describe("S3 approval single-use under replay", () => {
  it("concurrent double-approve executes the handler exactly once", async () => {
    const h = harness();
    const task = await h.runtime.propose(
      agentCtx, "events.rename", { eventId: "e1", name: "N" }, randomUUID());
    const results = await Promise.allSettled([
      h.runtime.decide(humanCtx, task.id, true),
      h.runtime.decide(humanCtx, task.id, true),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(h.runs()).toBe(1);
  });

  it("concurrent approve + reject: at most one decision lands", async () => {
    const h = harness();
    const task = await h.runtime.propose(
      agentCtx, "events.rename", { eventId: "e1", name: "N" }, randomUUID());
    const results = await Promise.allSettled([
      h.runtime.decide(humanCtx, task.id, false),
      h.runtime.decide(humanCtx, task.id, true),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(h.runs()).toBeLessThanOrEqual(1);
    const stored = await h.store.getTask("acct-1", task.id);
    // The recorded decision and the task state must agree.
    const approval = await h.store.getApproval("acct-1", task.approvalId!);
    if (approval?.decision === "rejected") {
      expect(stored?.status).toBe("rejected");
      expect(h.runs()).toBe(0);
    }
  });

  it("a recorded rejection can never be re-decided into execution", async () => {
    const h = harness();
    const task = await h.runtime.propose(
      agentCtx, "events.rename", { eventId: "e1", name: "N" }, randomUUID());
    // Crash window: approval write landed, task write did not.
    const approval = await h.store.getApproval("acct-1", task.approvalId!);
    await h.store.putApproval({
      ...approval!, decision: "rejected",
      decidedBy: "acct-1", decidedAt: new Date().toISOString(),
    });
    await expect(h.runtime.decide(humanCtx, task.id, true))
      .rejects.toThrow();
    expect(h.runs()).toBe(0);
  });
});

describe("S3 restore guard covers non-event data", () => {
  it("refuses unforced restore into an account-only database", async () => {
    await useTempDb();
    const { account } = await createAccount(
      `${randomUUID()}@example.com`, "correct-horse-battery");
    const file = await dumpDatabase();
    expect(file.counts.events).toBe(0);
    expect(file.counts.host_accounts).toBeGreaterThanOrEqual(1);
    await expect(restoreDatabase(file)).rejects.toThrow(/Refusing to restore/);
    // The account survived the refused restore.
    const after = await dumpDatabase();
    expect(
      (after.tables.host_accounts ?? []).some((r) => r.id === account.id),
    ).toBe(true);
  });
});
