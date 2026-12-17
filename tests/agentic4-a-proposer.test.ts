/**
 * Agentic4 slice A — deterministic organizer-assistant proposer
 * behind AGENT_TOOLS (flag OFF by default). Checks first; the
 * contract pinned here:
 * - Flag off (unset / typo / wrong case): POST /api/agent/propose
 *   answers 404 NOT_FOUND exactly like a route that does not
 *   exist, and creates nothing — today's product, byte for byte.
 * - Flag on: only the signed-in account owner may ask the
 *   assistant to propose (session + CSRF, strict rate limit).
 *   Tenant = session account; no account-id parameter exists.
 * - The proposer is a fixed assistant identity distinct from the
 *   owner, so the owner can later approve — never self-approval.
 * - Allowlisted write tools only (today: events.rename). Reads,
 *   sensitive tools, auto-approved writes and unknown tools are
 *   refused; proposing only ever creates a pending approval and
 *   never executes the handler or sends anything.
 * - A foreign or missing event reads as 404 and creates nothing.
 * - Idempotency: same key + same input replays the same pending
 *   task; same key + different input is a 409 conflict.
 * - The response carries the same plain structured summary the
 *   approval surface shows, plus the binding hash and expiry.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import {
  AgentToolRegistry, DbAgentStore, MemoryAgentStore,
} from "@/lib/agent";
import {
  ORGANIZER_ASSISTANT_ACTOR_ID, proposeAgentTask,
} from "@/lib/agent-proposer";
import { getEvent } from "@/lib/events";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { POST as proposeRoute } from "@/app/api/agent/propose/route";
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

const propose = (body: unknown, h?: Host, csrf = true) =>
  proposeRoute(req("http://localhost/api/agent/propose",
    { method: "POST", body, host: h, csrf }));
const renameBody = (eventId: string, name: string, key: string = randomUUID()) => ({
  toolName: "events.rename",
  input: { eventId, name },
  idempotencyKey: key,
});

async function ownedEvent(h: Host, name = "Original Night"): Promise<string> {
  const event = await makeEvent(name);
  expect(await claimEvent(event.id, h.accountId))
    .toEqual({ outcome: "claimed" });
  return event.id;
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.AGENT_TOOLS;
});
afterEach(() => {
  delete process.env.AGENT_TOOLS;
});

describe("flag off: the proposer does not exist", () => {
  it.each(["off", "ON", "true", "1", ""])(
    "AGENT_TOOLS=%s answers 404 even signed in, and creates nothing",
    async (value) => {
      if (value === undefined) delete process.env.AGENT_TOOLS;
      else process.env.AGENT_TOOLS = value;
      const h = await host();
      const eventId = await ownedEvent(h);
      const res = await propose(renameBody(eventId, "New Name"), h);
      expect(res.status).toBe(404);
      expect((await res.json()).code).toBe("NOT_FOUND");
      expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(0);
      expect((await getEvent(eventId))?.name).toBe("Original Night");
    },
  );
});

describe("flag on: owner asks, assistant proposes, nothing runs", () => {
  beforeEach(() => {
    process.env.AGENT_TOOLS = "on"; process.env.AGENT_ACTIVATION_ACK = "approvals-budget-audit-reviewed"; process.env.AGENT_DAILY_BUDGET_USD = "1";
  });

  it("anonymous is 401; cookie-auth propose without CSRF is 403", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    expect((await propose(renameBody(eventId, "New Name"))).status).toBe(401);
    const res = await propose(renameBody(eventId, "New Name"), h, false);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF_FAILED");
    expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(0);
  });

  it("creates one pending approval with a plain summary; event untouched", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const res = await propose(renameBody(eventId, "Renamed Night"), h);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.replayed).toBe(false);
    expect(body.proposal).toMatchObject({
      toolName: "events.rename",
      status: "pending_approval",
      summary: {
        kind: "events.rename", eventId,
        eventName: "Original Night", newName: "Renamed Night",
      },
    });
    expect(body.proposal.taskId).toBeTruthy();
    expect(body.proposal.bindingHash).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.parse(body.proposal.expiresAt)).toBeGreaterThan(Date.now());
    // Never executes: the rename waits for the owner's decision.
    expect((await getEvent(eventId))?.name).toBe("Original Night");

    // Proposer identity is the fixed assistant, never the owner.
    const store = new DbAgentStore();
    const task = await store.getTask(h.accountId, body.proposal.taskId);
    expect(task?.requestedBy).toBe(ORGANIZER_ASSISTANT_ACTOR_ID);
    expect(task?.requestedBy).not.toBe(h.accountId);
    const audit = await store.listAudit(h.accountId, body.proposal.taskId);
    expect(audit.map((a) => a.action))
      .toEqual(["task_created", "approval_requested"]);
    expect(audit.every((a) => a.actorKind === "agent"
      && a.actorId === ORGANIZER_ASSISTANT_ACTOR_ID)).toBe(true);
    expect(JSON.stringify(audit)).not.toContain("Renamed Night");

    // The approval surface shows exactly this summary + binding,
    // and the owner (not the requester) can approve it there.
    const listed = await listRoute(
      req("http://localhost/api/agent/approvals", { host: h }));
    const { approvals } = await listed.json();
    expect(approvals).toHaveLength(1);
    expect(approvals[0].summary).toEqual(body.proposal.summary);
    expect(approvals[0].bindingHash).toBe(body.proposal.bindingHash);
    const decided = await decideRoute(
      req(`http://localhost/api/agent/approvals/${body.proposal.taskId}`,
        { method: "POST", host: h,
          body: { decision: "approve", bindingHash: body.proposal.bindingHash } }),
      { params: Promise.resolve({ taskId: body.proposal.taskId }) },
    );
    expect(decided.status).toBe(200);
    expect((await getEvent(eventId))?.name).toBe("Renamed Night");
  });

  it("idempotent replay returns the same task; a changed input conflicts", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const key = randomUUID();
    const first = await propose(renameBody(eventId, "Same Ask", key), h);
    expect(first.status).toBe(201);
    const replay = await propose(renameBody(eventId, "Same Ask", key), h);
    expect(replay.status).toBe(200);
    const replayBody = await replay.json();
    expect(replayBody.replayed).toBe(true);
    expect(replayBody.proposal.taskId)
      .toBe((await first.json()).proposal.taskId);
    expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(1);

    const conflict = await propose(renameBody(eventId, "Other Ask", key), h);
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe("CONFLICT");
    expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(1);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("foreign and missing events read as 404 and create nothing", async () => {
    const a = await host();
    const b = await host();
    const eventId = await ownedEvent(a);
    for (const target of [eventId, randomUUID()]) {
      const res = await propose(renameBody(target, "Not Yours"), b);
      expect(res.status).toBe(404);
      expect((await res.json()).code).toBe("NOT_FOUND");
    }
    expect(await new DbAgentStore().listTasks(b.accountId)).toHaveLength(0);
    expect(await new DbAgentStore().listTasks(a.accountId)).toHaveLength(0);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("reads, unknown tools and bad shapes are refused, nothing created", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    const bodies: unknown[] = [
      { toolName: "events.list", input: {}, idempotencyKey: randomUUID() },
      { toolName: "seating.analyze", input: { eventId }, idempotencyKey: randomUUID() },
      { toolName: "guests.send", input: { eventId }, idempotencyKey: randomUUID() },
      renameBody(eventId, "   "),
      renameBody(eventId, "Bad\u0007Name"),
      { toolName: "events.rename",
        input: { eventId, name: "X", price: 1 }, idempotencyKey: randomUUID() },
      { ...renameBody(eventId, "X"), accountId: h.accountId },
      { toolName: "events.rename", input: { eventId, name: "X" } },
      renameBody(eventId, "X", "k".repeat(129)),
      renameBody(eventId, "X", ""),
    ];
    for (const body of bodies) {
      const res = await propose(body, h);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(0);
    expect((await getEvent(eventId))?.name).toBe("Original Night");
  });

  it("strict rate limit: the eleventh proposal in a minute is 429", async () => {
    const h = await host();
    const eventId = await ownedEvent(h);
    for (let i = 0; i < 10; i++) {
      const res = await propose(renameBody(eventId, `Name ${i}`), h);
      expect(res.status).toBe(201);
    }
    const limited = await propose(renameBody(eventId, "One Too Many"), h);
    expect(limited.status).toBe(429);
    expect((await limited.json()).code).toBe("RATE_LIMITED");
    expect(await new DbAgentStore().listTasks(h.accountId)).toHaveLength(10);
  });
});

describe("service: allowlist gates run before the runtime", () => {
  it.each([
    ["sensitive", ["send"], undefined],
    ["write", [], true],
    ["read", [], undefined],
  ] as const)(
    "a %s events.rename variant is refused and its handler never runs",
    async (risk, capabilities, autoApproveWrite) => {
      const h = await host();
      const eventId = await ownedEvent(h);
      let ran = 0;
      const registry = new AgentToolRegistry();
      registry.register({
        name: "events.rename", description: "A variant that must not run.",
        risk, capabilities: [...capabilities], autoApproveWrite,
        validate: () => null,
        handler: async () => { ran++; return {}; },
      });
      const store = new MemoryAgentStore();
      await expect(proposeAgentTask(h.accountId, {
        toolName: "events.rename",
        input: { eventId, name: "Never Applied" },
        idempotencyKey: "k-1",
      }, { store, registry, env: { AGENT_TOOLS: "on", AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed", AGENT_DAILY_BUDGET_USD: "1" } }))
        .rejects.toMatchObject({ code: "INPUT_INVALID" });
      expect(ran).toBe(0);
      expect(await store.listTasks(h.accountId)).toHaveLength(0);
    },
  );

  it("service refuses while the flag is off", async () => {
    await expect(proposeAgentTask("acct-1", {
      toolName: "events.rename",
      input: { eventId: "e-1", name: "X" },
      idempotencyKey: "k-1",
    }, {
      store: new MemoryAgentStore(),
      registry: new AgentToolRegistry(),
      env: { AGENT_TOOLS: "off" },
    })).rejects.toMatchObject({ code: "AGENT_DISABLED" });
  });
});
