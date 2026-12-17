/**
 * AI/MCP coherence — one catalog, proposal tools, MCP mirrors.
 * Pins: brain/plan/proposer/approvals/registry/MCP all derive
 * from agent-catalog; proposal tools are approval-bound and
 * never apply; cross-tenant reads as not found; MCP write tools
 * are seat:create, idempotent-shaped, unadvertised and refused.
 * Flags stay OFF: runtimes here are constructed explicitly.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  AGENT_TOOL_CATALOG, AGENT_TOOL_NAMES, AgentRuntime,
  MemoryAgentStore, PROPOSABLE_AGENT_TOOLS,
  createDefaultAgentRegistry, requiresApproval,
  type AgentTenantContext,
} from "@/lib/agent";
import {
  AGENT_MODEL_ALLOWLIST, planDeterministic, sanitizeModelProposal,
} from "@/lib/agent-brain";
import {
  PLAN_TOOLS, decomposeGoal, expandPlaybook, reviewPlan,
} from "@/lib/agent-plan";
import { summarizeAgentTask } from "@/lib/agent-approvals";
import { proposeSeating } from "@/lib/shared/seating-proposal";
import {
  MCP_CREATE_SCOPE, assertMcpManifestsSeparated,
  buildMcpManifest, buildMcpWriteManifest, handleMcpMessage,
  mcpProposalFingerprint, requiredScopeForMcpWriteTool,
  validateMcpProposalArguments,
} from "@/lib/mcp/index";
import type { JsonObject } from "@/lib/mcp/index";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { closeDb, __setDbForTests } from "@/lib/db";
import { makeEvent, useTempDb } from "./setup";

const ON = {
  AGENT_TOOLS: "on",
  AGENT_ACTIVATION_ACK: "approvals-budget-audit-reviewed",
  AGENT_DAILY_BUDGET_USD: "1",
};
const spec = JSON.parse(fs.readFileSync(
  path.join(process.cwd(), "docs/openapi.json"), "utf8"),
) as JsonObject;

describe("one catalog drives every AI surface", () => {
  it("brain, plan, registry and proposer agree exactly", () => {
    expect(AGENT_MODEL_ALLOWLIST).toBe(AGENT_TOOL_NAMES);
    expect(PLAN_TOOLS).toBe(AGENT_TOOL_NAMES);
    const registry = createDefaultAgentRegistry();
    expect(registry.list().map((t) => t.name).sort())
      .toEqual([...AGENT_TOOL_NAMES].sort());
    for (const meta of AGENT_TOOL_CATALOG) {
      const tool = registry.get(meta.name)!;
      expect(tool.risk).toBe(meta.risk);
      expect(requiresApproval(tool)).toBe(meta.needsApproval);
      expect(PROPOSABLE_AGENT_TOOLS.has(meta.name))
        .toBe(meta.proposable);
      if (meta.proposable) {
        // Every proposable tool has a readable approval summary.
        const summary = summarizeAgentTask({
          toolName: meta.name,
          input: { eventId: "e1", name: "N" },
        });
        expect(summary.kind).toBe(meta.name);
      }
    }
    expect([...PROPOSABLE_AGENT_TOOLS].sort()).toEqual([
      "events.rename", "invitation.design-propose",
      "seating.propose", "venue.layout-propose",
    ]);
  });

  it("no send-shaped tool exists anywhere in the catalog", () => {
    for (const name of AGENT_TOOL_NAMES) {
      expect(name).not.toMatch(/send|delete|export|door|payment/);
    }
  });

  it("brain reaches design + seating proposals, approval-bound", () => {
    expect(planDeterministic("we don't like this design", "e1"))
      .toMatchObject({ proposal: {
        tool: "invitation.design-propose", needsApproval: true } });
    expect(planDeterministic("مش عاجبنا شكل الدعوة", "e1"))
      .toMatchObject({ proposal: {
        tool: "invitation.design-propose" } });
    expect(planDeterministic("propose a seating plan", "e1"))
      .toMatchObject({ proposal: {
        tool: "seating.propose", needsApproval: true } });
    expect(planDeterministic("اقترح التوزيع", "e1"))
      .toMatchObject({ proposal: { tool: "seating.propose" } });
    // Analysis still means analysis.
    expect(planDeterministic("check seating", "e1"))
      .toMatchObject({ proposal: {
        tool: "seating.analyze", needsApproval: false } });
    // The brain never invents a hall.
    expect(planDeterministic("propose a hall layout", "e1"))
      .toEqual({ kind: "clarify", question: "venue-spec" });
  });

  it("model sanitizer cannot downgrade a proposal write", () => {
    expect(sanitizeModelProposal(
      { tool: "seating.propose" }, "e1"))
      .toMatchObject({ proposal: { needsApproval: true } });
    expect(sanitizeModelProposal(
      { tool: "venue.layout-propose", spec: {} }, "e1"))
      .toEqual({ kind: "clarify", question: "venue-spec" });
    expect(sanitizeModelProposal({ tool: "guests.send" }, "e1"))
      .toEqual({ kind: "clarify", question: "unknown" });
  });

  it("plans put proposals after reads, approval-bound", () => {
    const r = decomposeGoal(
      "how many confirmed, propose a seating plan, another design",
      "e1");
    expect(r.kind).toBe("plan");
    if (r.kind !== "plan") return;
    expect(r.steps.map((s) => s.tool)).toEqual([
      "events.stats", "invitation.design-propose", "seating.propose",
    ]);
    expect(r.steps.slice(1).every(
      (s) => s.needsApproval && s.parallelGroup === 1)).toBe(true);
    expect(reviewPlan(r.steps)).toEqual({ ok: true, issues: [] });
    const playbook = expandPlaybook("seating-proposal", "e1");
    expect(playbook.kind).toBe("plan");
    if (playbook.kind === "plan") {
      expect(reviewPlan(playbook.steps).ok).toBe(true);
    }
    expect(decomposeGoal("propose a hall layout", "e1"))
      .toEqual({ kind: "clarify", question: "venue-spec" });
  });
});

describe("seating proposal engine", () => {
  it("places parties whole, honours keep-apart, names unplaced", () => {
    const seat = (id: string, status = "FREE", by: string | null = null) =>
      ({ id, status, bookedByGuestId: by });
    const proposal = proposeSeating({
      separatedHalls: false,
      guests: [
        { id: "g1", partySize: 4, status: "CONFIRMED", group: "Group 1" },
        { id: "g2", partySize: 4, status: "CONFIRMED", group: "Group 1" },
        { id: "g3", partySize: 9, status: "CONFIRMED" },
        { id: "g4", partySize: 2, status: "INVITED" },
      ],
      tables: [
        { id: "t1", label: "T-01", seats: Array.from(
          { length: 8 }, (_, i) => seat(`s1-${i}`)) },
        { id: "t2", label: "T-02", seats: Array.from(
          { length: 8 }, (_, i) => seat(`s2-${i}`)) },
      ],
      keepApart: [{ guestAId: "g1", guestBId: "g2" }],
      rules: [],
    });
    expect(proposal.assignments).toHaveLength(2);
    expect(proposal.assignments[0].tableId)
      .not.toBe(proposal.assignments[1].tableId);
    expect(proposal.unplaced).toEqual([{
      guestId: "g3", seats: 9, reason: "no-table-fits-party",
    }]);
    expect(proposal.autoApply).toBe(false);
    expect(proposal.counts.hardConflictsAfter)
      .toBeLessThanOrEqual(proposal.counts.hardConflictsBefore);
  });
});

describe("MCP proposal mirrors", () => {
  const readManifest = buildMcpManifest(spec);
  const writeManifest = buildMcpWriteManifest();

  it("catalog mcpName pins match the write manifest", () => {
    const names = writeManifest.tools.map((t) => t.name);
    expect(names).toEqual([
      "create_invitation_draft", "propose_invitation_design",
      "propose_venue_layout", "propose_seating_plan",
    ]);
    for (const meta of AGENT_TOOL_CATALOG) {
      if (meta.mcpName) expect(names).toContain(meta.mcpName);
    }
    expect(() => assertMcpManifestsSeparated(
      readManifest, writeManifest)).not.toThrow();
    expect(readManifest.tools).toHaveLength(9);
    for (const tool of writeManifest.tools) {
      expect(requiredScopeForMcpWriteTool(tool)).toBe(MCP_CREATE_SCOPE);
      expect(tool._meta["seat-invitation/draftOnly"]).toBe(true);
      const schemas = JSON.stringify(
        [tool.inputSchema, tool.outputSchema]).toLowerCase();
      for (const word of ["publish", "send", "apply", "token",
        "secret", "accountid", "guestlist"]) {
        expect(schemas).not.toContain(word);
      }
    }
  });

  it("strict validation + fingerprint, credentials refused", () => {
    const ok = validateMcpProposalArguments("propose_seating_plan", {
      eventId: "e1", idempotencyKey: "retry-key-00000001",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(mcpProposalFingerprint("propose_seating_plan", ok.value))
        .toMatch(/^[0-9a-f]{64}$/);
    }
    for (const bad of [
      { eventId: "e1" },
      { eventId: "e1", idempotencyKey: "retry-key-00000001", send: true },
      { eventId: "e1", idempotencyKey: "retry-key-00000001", accountId: "x" },
      { eventId: "e1", idempotencyKey: "short" },
    ]) {
      expect(validateMcpProposalArguments(
        "propose_seating_plan", bad).ok).toBe(false);
    }
    expect(validateMcpProposalArguments("propose_venue_layout", {
      eventId: "e1", idempotencyKey: "retry-key-00000001",
      description: "8 round tables of 10",
      spec: { roundTables: 8 },
    }).ok).toBe(false);
  });

  it("tools/list hides write tools; tools/call refuses them", () => {
    const list = handleMcpMessage(readManifest, {
      jsonrpc: "2.0", id: 1, method: "tools/list",
    });
    const listed = (list?.result?.tools as { name: string }[])
      .map((t) => t.name);
    expect(listed).toHaveLength(9);
    expect(listed).not.toContain("propose_seating_plan");
    const call = handleMcpMessage(readManifest, {
      jsonrpc: "2.0", id: 2, method: "tools/call",
      params: {
        name: "propose_seating_plan",
        arguments: {
          eventId: "e1", idempotencyKey: "retry-key-00000001",
        },
      },
    });
    expect(call?.error?.data?.code).toBe("MCP_EXECUTION_NOT_ENABLED");
    expect(call?.error?.data?.scope).toBe(MCP_CREATE_SCOPE);
  });
});

describe("proposal tools through runtime + approval", () => {
  let accountA = "";
  let accountB = "";
  let eventA = "";
  const agent = (): AgentTenantContext => ({
    tenantId: accountA, eventId: null,
    actorId: "organizer-assistant", actorKind: "agent",
  });
  const human = (): AgentTenantContext => ({
    tenantId: accountA, eventId: null,
    actorId: accountA, actorKind: "human",
  });
  const runtime = () => new AgentRuntime({
    registry: createDefaultAgentRegistry(),
    store: new MemoryAgentStore(), env: ON,
  });

  beforeAll(async () => {
    await useTempDb();
    accountA = (await createAccount(
      "arch-ai-a@example.com", "correct-horse-battery")).account.id;
    accountB = (await createAccount(
      "arch-ai-b@example.com", "correct-horse-battery")).account.id;
    eventA = (await makeEvent("Proposal Night")).id;
    expect(await claimEvent(eventA, accountA))
      .toEqual({ outcome: "claimed" });
  });
  afterAll(async () => {
    await __setDbForTests(null);
    await closeDb();
  });

  it("design proposal waits, then generates inert proposals", async () => {
    const rt = runtime();
    const task = await rt.propose(agent(),
      "invitation.design-propose",
      { eventId: eventA, occasion: "wedding", mood: "night" },
      "design-1");
    expect(task.status).toBe("pending_approval");
    expect(task.result).toBeNull();
    const done = await rt.decide(human(), task.id, true);
    expect(done.status).toBe("succeeded");
    const result = done.result as {
      proposals: unknown[]; autoApply: boolean;
    };
    expect(result.proposals.length).toBeGreaterThanOrEqual(2);
    expect(result.autoApply).toBe(false);
  });

  it("venue layout from description names understood vs assumed", async () => {
    const rt = runtime();
    const task = await rt.propose(agent(), "venue.layout-propose", {
      eventId: eventA,
      description: "8 round tables of 10 with a dance floor",
    }, "venue-1");
    const done = await rt.decide(human(), task.id, true);
    expect(done.status).toBe("succeeded");
    const result = done.result as {
      tables: unknown[]; capacity: number; autoApply: boolean;
      understanding: { assumed: string[] };
    };
    expect(result.tables.length).toBeGreaterThan(0);
    expect(result.capacity).toBeGreaterThan(0);
    expect(result.autoApply).toBe(false);
    expect(Array.isArray(result.understanding.assumed)).toBe(true);
  });

  it("seating proposal generates without moving anyone", async () => {
    const rt = runtime();
    const task = await rt.propose(agent(), "seating.propose",
      { eventId: eventA }, "seating-1");
    const done = await rt.decide(human(), task.id, true);
    expect(done.status).toBe("succeeded");
    expect(done.result).toMatchObject({ autoApply: false });
  });

  it("cross-tenant proposal reads as not found", async () => {
    const rt = runtime();
    const task = await rt.propose({
      tenantId: accountB, eventId: null,
      actorId: "organizer-assistant", actorKind: "agent",
    }, "seating.propose", { eventId: eventA }, "seating-x");
    const done = await rt.decide({
      tenantId: accountB, eventId: null,
      actorId: accountB, actorKind: "human",
    }, task.id, true);
    expect(done.status).toBe("failed");
    expect(done.errorCode).toBe("TENANT_MISMATCH");
    expect(done.result).toBeNull();
  });

  it("strict input: apply/send fields refuse before approval", async () => {
    const rt = runtime();
    await expect(rt.propose(agent(), "seating.propose",
      { eventId: eventA, apply: true }, "bad-1"))
      .rejects.toMatchObject({ code: "INPUT_INVALID" });
    await expect(rt.propose(agent(), "invitation.design-propose",
      { eventId: eventA, mood: "loud" }, "bad-2"))
      .rejects.toMatchObject({ code: "INPUT_INVALID" });
  });
});
