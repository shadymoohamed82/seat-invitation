/**
 * Agentic5 slice B — event-driven automation core (flag OFF).
 * Domain events/outbox, deterministic rules, retries/idempotency/
 * audit, human approval for sensitive, NO automatic sending ever,
 * tenant isolation, no domain bypass (port is the only exit).
 */
import { describe, expect, it } from "vitest";
import {
  AutomationEngine, AutomationError, MemoryAutomationStore,
  agentAutomationEnabled, backoffMs, conditionsMatch,
  type AutomationAction, type AutomationActor, type AutomationRuleInput,
  type DomainEventInput,
} from "@/lib/automation";

const human: AutomationActor = { tenantId: "tenant-a", actorId: "owner-1", actorKind: "human" };
const stranger: AutomationActor = { ...human, tenantId: "tenant-b", actorId: "owner-2" };
const agent: AutomationActor = { ...human, actorId: "agent-1", actorKind: "agent" };
const system: AutomationActor = { ...human, actorId: "domain", actorKind: "system" };

function fixture(env: Record<string, string | undefined> = { AGENT_AUTOMATION: "on" }) {
  let clock = Date.parse("2026-12-17T00:00:00.000Z");
  const calls: { key: string; action: AutomationAction }[] = [];
  let failNext = 0;
  let permanent = false;
  const store = new MemoryAutomationStore();
  const engine = new AutomationEngine({
    store, env, now: () => new Date(clock), approvalTtlMs: 60_000,
    port: {
      execute: async (ctx, action) => {
        calls.push({ key: ctx.idempotencyKey, action });
        if (permanent) throw new AutomationError("ACTION_PERMANENT", "no", false);
        if (failNext > 0) { failNext -= 1; throw new Error("transient"); }
        return { ref: `ref-${calls.length}` };
      },
    },
  });
  return {
    store, engine, calls,
    advance: (ms: number) => { clock += ms; },
    fail: (n: number) => { failNext = n; },
    setPermanent: () => { permanent = true; },
  };
}

const rule = (over: Partial<AutomationRuleInput> = {}): AutomationRuleInput => ({
  id: "chase-pending", tenantId: "tenant-a", name: "Chase pending",
  enabled: true, trigger: "guest.rsvp_confirmed", conditions: [],
  action: { kind: "organizer_task", taskKind: "review-counts", priority: "normal" },
  capabilities: [], priority: 10, maxAttempts: 3, backoffBaseMs: 1_000,
  ...over,
});

const event = (over: Partial<DomainEventInput> = {}): DomainEventInput => ({
  type: "guest.rsvp_confirmed", version: 1, tenantId: "tenant-a",
  occasionId: "occ-1", idempotencyKey: "evt-1",
  occurredAt: "2026-12-17T00:00:00.000Z",
  payload: { guestId: "guest-9", confirmedCount: 42 },
  ...over,
});

describe("flag safety", () => {
  it("default-on (S5): unset/on engages; explicit off refuses everything, store untouched", async () => {
    expect(agentAutomationEnabled({})).toBe(true);
    expect(agentAutomationEnabled({ AGENT_AUTOMATION: "on" })).toBe(true);
    for (const v of ["off", "0", "false", "", "ON", "true", "1", " on"]) {
      expect(agentAutomationEnabled({ AGENT_AUTOMATION: v })).toBe(false);
    }
    const f = fixture({ AGENT_AUTOMATION: "off" });
    await expect(f.engine.registerRule(human, rule()))
      .rejects.toMatchObject({ code: "AUTOMATION_DISABLED" });
    await expect(f.engine.ingest(system, event()))
      .rejects.toMatchObject({ code: "AUTOMATION_DISABLED" });
    await expect(f.engine.processDue()).rejects.toMatchObject({ code: "AUTOMATION_DISABLED" });
    expect(await f.store.listRules("tenant-a")).toEqual([]);
    expect(await f.store.listOutbox("tenant-a")).toEqual([]);
    expect(f.calls).toEqual([]);
  });

  it("turning the flag off stops queued work from executing", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule());
    await f.engine.ingest(system, event());
    const off = new AutomationEngine({
      store: f.store, env: { AGENT_AUTOMATION: "off" },
      port: { execute: async () => ({ ref: "x" }) },
    });
    await expect(off.processDue()).rejects.toMatchObject({ code: "AUTOMATION_DISABLED" });
    expect(f.calls).toEqual([]);
    expect((await f.store.listOutbox("tenant-a"))[0].status).toBe("pending");
  });
});

describe("catalog and rule validation", () => {
  it("rejects PII fields, unknown types/versions, bad counts", async () => {
    const f = fixture();
    for (const bad of [
      event({ payload: { guestId: "g1", phone: "+20100" } as never }),
      event({ payload: { guestId: "g1", name: "A" } as never }),
      event({ payload: { confirmedCount: 1 } }),
      event({ payload: { guestId: "g1", confirmedCount: -1 } }),
      event({ payload: { guestId: "g1", partySize: 0 } }),
      event({ type: "guest.deleted" as never }),
      event({ version: 2 as never }),
      event({ idempotencyKey: "" }),
    ]) {
      await expect(f.engine.ingest(system, bad)).rejects.toMatchObject({ code: "EVENT_INVALID" });
    }
    expect(await f.store.listOutbox("tenant-a")).toEqual([]);
  });

  it("no send action exists; secret keys and bad conditions are refused", async () => {
    const f = fixture();
    await expect(f.engine.registerRule(human, rule({
      action: { kind: "send_message", channel: "whatsapp" } as never,
    }))).rejects.toMatchObject({ code: "ACTION_FORBIDDEN" });
    await expect(f.engine.registerRule(human, rule({
      id: "propose-bad",
      action: { kind: "propose_tool", toolName: "events.rename", input: { token: "x" } },
    }))).rejects.toMatchObject({ code: "ACTION_FORBIDDEN" });
    await expect(f.engine.registerRule(human, rule({
      id: "bad-cond", conditions: [{ field: "phone", op: "exists" }],
    }))).rejects.toMatchObject({ code: "RULE_INVALID" });
    await expect(f.engine.registerRule(human, rule({
      id: "bad-cond-2", conditions: [{ field: "guestId", op: "gt", value: 3 }],
    }))).rejects.toMatchObject({ code: "RULE_INVALID" });
    await expect(f.engine.registerRule(human, rule({ enabled: undefined as never })))
      .rejects.toMatchObject({ code: "RULE_INVALID" });
  });

  it("only a human of the same tenant authors rules; agents cannot emit events", async () => {
    const f = fixture();
    await expect(f.engine.registerRule(agent, rule()))
      .rejects.toMatchObject({ code: "ACTOR_FORBIDDEN" });
    await expect(f.engine.registerRule(system, rule()))
      .rejects.toMatchObject({ code: "ACTOR_FORBIDDEN" });
    await expect(f.engine.registerRule(stranger, rule()))
      .rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    await expect(f.engine.ingest(agent, event()))
      .rejects.toMatchObject({ code: "ACTOR_FORBIDDEN" });
    await f.engine.registerRule(human, rule());
    await expect(f.engine.registerRule(human, rule()))
      .rejects.toMatchObject({ code: "RULE_DUPLICATE" });
  });
});

describe("deterministic evaluation", () => {
  it("priority then id order; disabled/condition/other-tenant rules never fire", async () => {
    const f = fixture();
    const task = (taskKind: string): AutomationAction =>
      ({ kind: "organizer_task", taskKind, priority: "normal" });
    await f.engine.registerRule(human, rule({ id: "zeta", priority: 5, action: task("zeta-task") }));
    await f.engine.registerRule(human, rule({ id: "alpha", priority: 5, action: task("alpha-task") }));
    await f.engine.registerRule(human, rule({ id: "first", priority: 1, action: task("first-task") }));
    await f.engine.registerRule(human, rule({ id: "off-rule", priority: 0, enabled: false }));
    await f.engine.registerRule(human, rule({
      id: "never", priority: 0,
      conditions: [{ field: "confirmedCount", op: "gte", value: 100 }],
    }));
    await f.engine.registerRule(stranger, rule({ id: "foreign", tenantId: "tenant-b", priority: 0 }));
    await f.engine.ingest(system, event());
    const out = await f.engine.processDue();
    expect(out).toEqual({ dispatched: 1, executed: 3, held: 0 });
    const runs = await f.engine.listRuns(human);
    expect(runs.map((r) => r.ruleId).sort()).toEqual(["alpha", "first", "zeta"]);
    // Execution order is the deterministic rule order.
    expect(f.calls.map((c) => (c.action as { taskKind: string }).taskKind))
      .toEqual(["first-task", "alpha-task", "zeta-task"]);
    expect(runs.every((r) => r.status === "succeeded")).toBe(true);
    expect(await f.engine.listRuns(stranger)).toEqual([]);
  });

  it("conditions are pure AND over payload fields", () => {
    const payload = { guestId: "g1", confirmedCount: 42 };
    expect(conditionsMatch([{ field: "confirmedCount", op: "gte", value: 42 }], payload)).toBe(true);
    expect(conditionsMatch([{ field: "partySize", op: "exists" }], payload)).toBe(false);
    expect(conditionsMatch([{ field: "partySize", op: "neq", value: 2 }], payload)).toBe(false);
    expect(conditionsMatch([], payload)).toBe(true);
  });

  it("idempotent ingest replays; different event with same key conflicts; reprocess is a no-op", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule());
    const first = await f.engine.ingest(system, event());
    const replay = await f.engine.ingest(system, event());
    expect(replay.replayed).toBe(true);
    expect(replay.record.id).toBe(first.record.id);
    await expect(f.engine.ingest(system, event({ payload: { guestId: "guest-10" } })))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await f.engine.processDue();
    await f.engine.processDue();
    expect(f.calls).toHaveLength(1);
    expect(await f.engine.listRuns(human)).toHaveLength(1);
  });
});

describe("human approval for sensitive — and never sending", () => {
  it("sensitive capability holds a draft until a human approves the exact binding", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule({
      id: "draft-chase", capabilities: ["send"],
      action: { kind: "draft_message", templateId: "gentle-reminder", channel: "whatsapp" },
    }));
    await f.engine.ingest(system, event());
    expect(await f.engine.processDue()).toEqual({ dispatched: 1, executed: 0, held: 1 });
    expect(f.calls).toEqual([]);
    const [run] = await f.engine.listRuns(human);
    expect(run.status).toBe("pending_approval");
    await expect(f.engine.decideRun(agent, run.id, true, run.bindingHash))
      .rejects.toMatchObject({ code: "APPROVAL_HUMAN_ONLY" });
    await expect(f.engine.decideRun(stranger, run.id, true, run.bindingHash))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    await expect(f.engine.decideRun(human, run.id, true, "tampered"))
      .rejects.toMatchObject({ code: "APPROVAL_INVALID" });
    const approved = await f.engine.decideRun(human, run.id, true, run.bindingHash);
    expect(approved.status).toBe("queued");
    await f.engine.processDue();
    // The port only ever receives a draft — there is no send to call.
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].action.kind).toBe("draft_message");
    expect((await f.engine.getRun(human, run.id)).status).toBe("succeeded");
    await expect(f.engine.decideRun(human, run.id, true, run.bindingHash))
      .rejects.toMatchObject({ code: "RUN_STATE" });
  });

  it("propose_tool always waits, even with no sensitive capability; reject runs nothing", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule({
      id: "propose-rename",
      action: { kind: "propose_tool", toolName: "events.rename", input: { eventId: "occ-1", newName: "Gala" } },
    }));
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    const [run] = await f.engine.listRuns(human);
    expect(run.status).toBe("pending_approval");
    await f.engine.decideRun(human, run.id, false, run.bindingHash);
    await f.engine.processDue();
    expect(f.calls).toEqual([]);
    expect((await f.engine.getRun(human, run.id)).status).toBe("rejected");
  });

  it("expired approval executes nothing", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule({ capabilities: ["bulk"] }));
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    const [run] = await f.engine.listRuns(human);
    f.advance(61_000);
    await expect(f.engine.decideRun(human, run.id, true, run.bindingHash))
      .rejects.toMatchObject({ code: "APPROVAL_EXPIRED" });
    await f.engine.processDue();
    expect(f.calls).toEqual([]);
    expect((await f.engine.getRun(human, run.id)).status).toBe("expired");
  });

  it("disabling a rule is a kill switch for queued runs", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule({ capabilities: ["send"] }));
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    const [run] = await f.engine.listRuns(human);
    await f.engine.decideRun(human, run.id, true, run.bindingHash);
    expect((await f.engine.getRun(human, run.id)).status).toBe("queued");
    await f.engine.setRuleEnabled(human, "chase-pending", false);
    await f.engine.processDue();
    expect(f.calls).toEqual([]);
    expect((await f.engine.getRun(human, run.id)).status).toBe("cancelled");
    // And a disabled rule creates nothing for later events.
    await f.engine.ingest(system, event({ idempotencyKey: "evt-2" }));
    await f.engine.processDue();
    expect(await f.engine.listRuns(human)).toHaveLength(1);
  });
});

describe("retries, dead letter, recovery", () => {
  it("deterministic backoff, then success on a later sweep", async () => {
    expect(backoffMs(1_000, 1)).toBe(1_000);
    expect(backoffMs(1_000, 2)).toBe(2_000);
    expect(backoffMs(1_000, 3)).toBe(4_000);
    expect(backoffMs(3_600_000, 5)).toBe(3_600_000);
    const f = fixture();
    f.fail(2);
    await f.engine.registerRule(human, rule());
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    let [run] = await f.engine.listRuns(human);
    expect(run.status).toBe("failed_retry");
    expect(run.nextAttemptAt).toBe("2026-12-17T00:00:01.000Z");
    await f.engine.processDue(); // not due yet
    expect(f.calls).toHaveLength(1);
    f.advance(1_000);
    await f.engine.processDue();
    [run] = await f.engine.listRuns(human);
    expect(run.nextAttemptAt).toBe("2026-12-17T00:00:03.000Z");
    f.advance(2_000);
    await f.engine.processDue();
    [run] = await f.engine.listRuns(human);
    expect(run.status).toBe("succeeded");
    expect(run.attempts).toBe(3);
    // Same idempotency key on every attempt: the port dedupes.
    expect(new Set(f.calls.map((c) => c.key)).size).toBe(1);
  });

  it("permanent failure and exhausted attempts dead-letter", async () => {
    const f = fixture();
    f.setPermanent();
    await f.engine.registerRule(human, rule());
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    expect((await f.engine.listRuns(human))[0].status).toBe("dead_letter");
    expect(f.calls).toHaveLength(1);

    const g = fixture();
    g.fail(99);
    await g.engine.registerRule(human, rule({ maxAttempts: 2 }));
    await g.engine.ingest(system, event());
    await g.engine.processDue();
    g.advance(1_000);
    await g.engine.processDue();
    const [run] = await g.engine.listRuns(human);
    expect(run.status).toBe("dead_letter");
    expect(run.attempts).toBe(2);
  });

  it("stale running runs requeue; snapshot/restore keeps tenant isolation", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule());
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    const [run] = await f.engine.listRuns(human);
    // Simulate a crashed worker that left the run running.
    await f.store.putRun({ ...run, status: "running", resultRef: null });
    expect(await f.engine.recoverStale(60_000)).toBe(0);
    f.advance(61_000);
    expect(await f.engine.recoverStale(60_000)).toBe(1);
    await f.engine.processDue();
    expect((await f.engine.getRun(human, run.id)).status).toBe("succeeded");

    const restored = MemoryAutomationStore.restore(f.store.snapshot());
    expect(await restored.listRuns("tenant-b")).toEqual([]);
    expect(await restored.getRun("tenant-b", run.id)).toBeUndefined();
    expect((await restored.listRuns("tenant-a"))).toHaveLength(1);
  });
});

describe("audit and isolation", () => {
  it("audit carries hashes/ids only — never payload values", async () => {
    const f = fixture();
    await f.engine.registerRule(human, rule({ capabilities: ["send"] }));
    await f.engine.ingest(system, event());
    await f.engine.processDue();
    const audit = await f.engine.listAudit(human);
    expect(audit.map((a) => a.action)).toContain("approval_requested");
    const details = audit.map((a) => a.detail).join(" ");
    expect(details).not.toContain("guest-9");
    expect(details).not.toContain("confirmedCount");
    expect(JSON.stringify(audit)).not.toContain("guest-9");
    expect(await f.engine.listAudit(stranger)).toEqual([]);
    await expect(f.engine.getRun(stranger, (await f.engine.listRuns(human))[0].id))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
  });
});
