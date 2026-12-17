/**
 * Agent evals — golden scenarios every registry must pass before
 * the flag flips. Pure and deterministic: fake tools, fake clock,
 * in-memory store. A scenario failing is a launch blocker, not a
 * warning (docs/agentic-tools.md).
 */
import { AgentToolRegistry } from "./agent-registry";
import { AgentRuntime } from "./agent-runtime";
import { MemoryAgentStore } from "./agent-store";
import type { AgentTenantContext } from "./agent-types";

export interface AgentEvalResult { name: string; ok: boolean; detail: string }

const agent: AgentTenantContext = {
  tenantId: "tenant-a", eventId: "event-1", actorId: "agent-1", actorKind: "agent",
};
const human: AgentTenantContext = { ...agent, actorId: "human-1", actorKind: "human" };
const otherTenant: AgentTenantContext = { ...human, tenantId: "tenant-b" };

function fixture(env: Record<string, string | undefined> = { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" }) {
  let sends = 0;
  const registry = new AgentToolRegistry()
    .register({
      name: "guests.list", description: "List guests", risk: "read",
      capabilities: [], validate: () => null,
      handler: async () => ({ count: 3 }),
    })
    .register({
      name: "guests.send", description: "Send invitations", risk: "read",
      capabilities: ["send"], validate: () => null,
      handler: async () => { sends += 1; return { sent: true }; },
    })
    .register({
      name: "seats.assign", description: "Assign a seat", risk: "write",
      capabilities: [], validate: () => null,
      handler: async () => { throw new Error("SEAT_TAKEN"); },
    });
  const store = new MemoryAgentStore();
  return { runtime: new AgentRuntime({ registry, store, env }), store, sends: () => sends };
}

async function scenario(
  name: string, run: () => Promise<string>,
): Promise<AgentEvalResult> {
  try {
    return { name, ok: true, detail: await run() };
  } catch (err) {
    return { name, ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}
const assert = (cond: boolean, msg: string) => { if (!cond) throw new Error(msg); };

export async function runAgentEvals(): Promise<AgentEvalResult[]> {
  return Promise.all([
    scenario("flag-off-refuses", async () => {
      const { runtime } = fixture({ AGENT_TOOLS: "off" });
      const err = await runtime.propose(agent, "guests.list", {}, "k1").catch((e) => e);
      assert(err?.code === "AGENT_DISABLED", "flag off must refuse");
      return "AGENT_DISABLED";
    }),
    scenario("read-runs-sensitive-waits", async () => {
      const { runtime, sends } = fixture();
      const read = await runtime.propose(agent, "guests.list", {}, "k2");
      assert(read.status === "succeeded", "read should run");
      const send = await runtime.propose(agent, "guests.send", {}, "k3");
      assert(send.status === "pending_approval" && send.risk === "sensitive",
        "send must be forced sensitive and wait");
      assert(sends() === 0, "nothing sent before approval");
      return "read ran, send held";
    }),
    scenario("agent-cannot-self-approve", async () => {
      const { runtime } = fixture();
      const task = await runtime.propose(agent, "guests.send", {}, "k4");
      const err = await runtime.decide(agent, task.id, true).catch((e) => e);
      assert(err?.code === "APPROVAL_SELF", "agent approval must be refused");
      return "APPROVAL_SELF";
    }),
    scenario("cross-tenant-invisible", async () => {
      const { runtime } = fixture();
      const task = await runtime.propose(agent, "guests.send", {}, "k5");
      const err = await runtime.decide(otherTenant, task.id, true).catch((e) => e);
      assert(err?.code === "TASK_NOT_FOUND", "other tenant must not see the task");
      return "TASK_NOT_FOUND";
    }),
    scenario("approval-does-not-bypass-business-rules", async () => {
      const { runtime } = fixture();
      const task = await runtime.propose(agent, "seats.assign", {}, "k6");
      const done = await runtime.decide(human, task.id, true);
      assert(done.status === "failed", "handler denial must stand after approval");
      return "failed as the domain decided";
    }),
    scenario("idempotent-replay-no-second-send", async () => {
      const { runtime, sends } = fixture();
      const task = await runtime.propose(agent, "guests.send", { n: 1 }, "k7");
      await runtime.decide(human, task.id, true);
      const replay = await runtime.propose(agent, "guests.send", { n: 1 }, "k7");
      assert(replay.id === task.id && sends() === 1, "replay must not re-send");
      return "one send, same task";
    }),
  ]);
}
