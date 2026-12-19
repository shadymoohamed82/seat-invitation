/**
 * Agentic3 slice A — agent approval API/UI behind AGENT_TOOLS
 * (flag OFF by default). Checks first; the contract pinned here:
 * - Flag off (unset / typo / wrong case): both routes answer 404
 *   NOT_FOUND exactly like a route that does not exist, and the
 *   organizer page 404s — today's product, byte for byte.
 * - Flag on: only the signed-in account owner of the tenant may
 *   list/decide (tenant = account id; no account-id parameter to
 *   tamper with). Cross-tenant task ids read as not found.
 * - The requester can never approve their own task; approvals are
 *   bound to tenant + tool + exact input (the UI sends back the
 *   binding hash it displayed), expire, and are single-use.
 * - Approve executes through the existing handler (events.rename
 *   via updateEventSettings — business rules stay final); reject
 *   executes nothing. Audit carries hashes/status only.
 * - No blind approval: a tool with no human summary cannot be
 *   approved from this surface (rejecting it stays possible).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import {
  AgentRuntime, AgentToolRegistry, DbAgentStore, MemoryAgentStore,
  createDefaultAgentRegistry, type AgentTenantContext,
} from "@/lib/agent";
import {
  decideAgentApproval, listPendingAgentApprovals,
  __resetAgentRecoveryForTests,
} from "@/lib/agent-approvals";
import { getDb } from "@/lib/db";
import { getEvent } from "@/lib/events";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { GET as listRoute } from "@/app/api/agent/approvals/route";
import { POST as decideRoute } from "@/app/api/agent/approvals/[taskId]/route";
import { makeEvent, useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

interface Host { accountId: string; cookie: string; csrf: string }
async function host(): Promise<Host> {
  const { account } = await createAccount(
    `${randomUUID()}@example.com`, PASSWORD);
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
    csrf: csrfToken,
  };
}

function req(
  url: string,
  opts: { method?: string; body?: unknown; host?: Host; csrf?: boolean } = {},
) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.host) headers.Cookie = opts.host.cookie;
  if (opts.host && opts.csrf !== false) headers["x-csrf-token"] = opts.host.csrf;
  return new NextRequest(url, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

const list = (h?: Host) =>
  listRoute(req("http://localhost/api/agent/approvals", { host: h }));
const decide = (h: Host, taskId: string, body: unknown, csrf = true) =>
  decideRoute(
    req(`http://localhost/api/agent/approvals/${taskId}`,
      { method: "POST", body, host: h, csrf }),
    { params: Promise.resolve({ taskId }) },
  );

/** Propose an events.rename as the agent identity for this tenant. */
async function proposeRename(
  h: Host, eventId: string, name: string,
  opts: { requestedBy?: string; now?: () => Date; key?: string } = {},
) {
  const runtime = new AgentRuntime({
    registry: createDefaultAgentRegistry(),
    store: new DbAgentStore(),
    env: { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" },
    now: opts.now,
  });
  const ctx: AgentTenantContext = {
    tenantId: h.accountId, eventId: null,
    actorId: opts.requestedBy ?? "agent-1", actorKind: "agent",
  };
  return runtime.propose(
    ctx, "events.rename", { eventId, name }, opts.key ?? randomUUID());
}

async function ownedEvent(h: Host, name = "Original Night"): Promise<string> {
  const event = await makeEvent(name);
  expect(await claimEvent(event.id, h.accountId))
    .toEqual({ outcome: "claimed" });
  return event.id;
}

beforeEach(async () => {
  await useTempDb();
  __resetAgentRecoveryForTests();
  delete process.env.AGENT_TOOLS;
});
afterEach(() => {
  delete process.env.AGENT_TOOLS;
});

describe("flag off: the surface does not exist", () => {
  it.each(["off", "ON", "true", "1", ""])(
    "AGENT_TOOLS=%s answers 404 on list and decide, even signed in",
    async (value) => {
      if (value === undefined) delete process.env.AGENT_TOOLS;
      else process.env.AGENT_TOOLS = value;
      const h = await host();
      const listed = await list(h);
      expect(listed.status).toBe(404);
      expect((await listed.json()).code).toBe("NOT_FOUND");
      const decided = await decide(h, randomUUID(),
        { decision: "approve", bindingHash: "0".repeat(64) });
      expect(decided.status).toBe(404);
      expect((await decided.json()).code).toBe("NOT_FOUND");
    },
  );

  it("the organizer page 404s while off and never names a price/lock", () => {
    const page = fs.readFileSync(path.join(
      process.cwd(), "src/app/prepared/page.tsx"), "utf8"); // S6 room
    expect(page).toContain("agentToolsEnabled");
    expect(page).toContain("notFound()");
    expect(page).not.toMatch(/price|pass|lock|pay/i);
  });
});

describe("flag on: owner-only list and decide", () => {
  beforeEach(() => {
    process.env.AGENT_TOOLS = "on"; process.env.AGENT_ACTIVATION_ACK = "approvals-budget-audit-reviewed"; process.env.AGENT_DAILY_BUDGET_USD = "1";
  });

  it("anonymous is 401; cookie-auth decide without CSRF is 403", async () => {
    expect((await list()).status).toBe(401);
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "New Name");
    const res = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash }, false);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF_FAILED");
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("approve executes the rename through the handler; single-use", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Renamed Night");
    expect(task.status).toBe("pending_approval");
    expect((await getEvent(eventId))?.name).toBe("Original Night");

    const listed = await list(h);
    expect(listed.status).toBe(200);
    const { approvals } = await listed.json();
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({
      taskId: task.id, toolName: "events.rename",
      bindingHash: task.inputHash, expired: false,
      summary: {
        kind: "events.rename",
        eventName: "Original Night", newName: "Renamed Night",
      },
    });

    const res = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(res.status).toBe(200);
    expect((await res.json()).task).toMatchObject({
      id: task.id, status: "succeeded",
    });
    expect((await getEvent(eventId))?.name).toBe("Renamed Night");

    // Single-use: the same approval can never run twice.
    const again = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(again.status).toBe(409);
    expect((await list(h)).status).toBe(200);
    expect((await (await list(h)).json()).approvals).toHaveLength(0);

    // Audit: hashes/status only, never the approved values.
    const audit = await new DbAgentStore().listAudit(h.accountId, task.id);
    expect(audit.map((a) => a.action)).toContain("approval_approved");
    expect(audit.map((a) => a.action)).toContain("execution_succeeded");
    expect(JSON.stringify(audit)).not.toContain("Renamed Night");
  });

  it("reject executes nothing and is final", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Never Applied");
    const res = await decide(h, task.id,
      { decision: "reject", bindingHash: task.inputHash });
    expect(res.status).toBe(200);
    expect((await res.json()).task.status).toBe("rejected");
    expect((await getEvent(eventId))?.name).toBe("Original Night");
    const again = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(again.status).toBe(409);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("cross-tenant: list is empty and decide reads as not found", async () => {
    const a = await host();
    const b = await host();
    const eventId = await ownedEvent(a);
    const task = await proposeRename(a, eventId, "A Only");
    expect((await (await list(b)).json()).approvals).toHaveLength(0);
    const res = await decide(b, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("NOT_FOUND");
    expect((await getEvent(eventId))?.name).toBe("Original Night");
    // Still pending for the real owner.
    expect((await (await list(a)).json()).approvals).toHaveLength(1);
  });

  it("the requester cannot approve their own task", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Self Approved",
      { requestedBy: h.accountId });
    const res = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(res.status).toBe(403);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
    expect((await (await list(h)).json()).approvals).toHaveLength(1);
  });

  it("expired approval refuses and lands as expired", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const past = () => new Date(Date.now() - 16 * 60 * 1000);
    const task = await proposeRename(h, eventId, "Too Late", { now: past });
    const listed = await (await list(h)).json();
    expect(listed.approvals[0].expired).toBe(true);
    const res = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(res.status).toBe(409);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
    const stored = await new DbAgentStore().getTask(h.accountId, task.id);
    expect(stored?.status).toBe("expired");
  });

  it("tampered binding hash refuses, consumes nothing, then approves", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Exact Input Only");
    const bad = await decide(h, task.id,
      { decision: "approve", bindingHash: "f".repeat(64) });
    expect(bad.status).toBe(409);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
    expect((await (await list(h)).json()).approvals).toHaveLength(1);
    const good = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(good.status).toBe(200);
    expect((await getEvent(eventId))?.name).toBe("Exact Input Only");
  });

  it("tampered stored approval binding refuses execution", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Binding Matters");
    const db = await getDb();
    await db.prepare(
      `UPDATE agent_approvals SET binding_hash = ? WHERE task_id = ?`,
    ).run("e".repeat(64), task.id);
    const res = await decide(h, task.id,
      { decision: "approve", bindingHash: task.inputHash });
    expect(res.status).toBe(409);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("bad bodies are refused before any decision", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Shape Matters");
    for (const body of [
      { decision: "maybe", bindingHash: task.inputHash },
      { decision: "approve" },
      { decision: "approve", bindingHash: "not-a-hash" },
      { decision: "approve", bindingHash: task.inputHash, extra: 1 },
    ]) {
      expect((await decide(h, task.id, body)).status).toBe(400);
    }
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("a task left running is interrupted on first list, never re-run", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const task = await proposeRename(h, eventId, "Crash Midway");
    const db = await getDb();
    await db.prepare(
      `UPDATE agent_tasks SET status = 'running' WHERE id = ?`,
    ).run(task.id);
    expect((await list(h)).status).toBe(200);
    const stored = await new DbAgentStore().getTask(h.accountId, task.id);
    expect(stored?.status).toBe("interrupted");
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });
});

describe("service: no blind approval", () => {
  it("a tool without a human summary cannot be approved, can be rejected", async () => {
    const store = new MemoryAgentStore();
    const registry = new AgentToolRegistry();
    let ran = 0;
    registry.register({
      name: "things.explode", description: "A future sensitive tool.",
      risk: "sensitive", capabilities: ["delete"],
      validate: () => null,
      handler: async () => { ran++; return {}; },
    });
    const deps = { store, registry, env: { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" } };
    const runtime = new AgentRuntime(deps);
    const task = await runtime.propose(
      { tenantId: "acct-1", eventId: null, actorId: "agent-1", actorKind: "agent" },
      "things.explode", { target: "everything" }, "k-1");
    const pending = await listPendingAgentApprovals("acct-1", deps);
    expect(pending[0].summary).toEqual(
      { kind: "unknown", toolName: "things.explode" });
    await expect(decideAgentApproval(
      "acct-1", task.id, true, task.inputHash, deps),
    ).rejects.toMatchObject({ code: "APPROVAL_INVALID" });
    expect(ran).toBe(0);
    const rejected = await decideAgentApproval(
      "acct-1", task.id, false, task.inputHash, deps);
    expect(rejected.status).toBe("rejected");
    expect(ran).toBe(0);
  });

  it("service refuses while the flag is off", async () => {
    const deps = {
      store: new MemoryAgentStore(),
      registry: createDefaultAgentRegistry(),
      env: { AGENT_TOOLS: "off" },
    };
    await expect(listPendingAgentApprovals("acct-1", deps))
      .rejects.toMatchObject({ code: "AGENT_DISABLED" });
    await expect(decideAgentApproval(
      "acct-1", "t-1", true, "0".repeat(64), deps),
    ).rejects.toMatchObject({ code: "AGENT_DISABLED" });
  });
});
