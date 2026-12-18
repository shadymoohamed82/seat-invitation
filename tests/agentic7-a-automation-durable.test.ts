/**
 * Agentic7 slice A — durable automation outbox (migration 045).
 * S5 activated the flag (default on, rule-gated emit); explicit
 * off is the rollback and emit/worker are no-ops while off.
 * Engines here are constructed explicitly, as call sites must.
 * No automatic sending anywhere: the port only ever sees
 * organizer tasks / drafts / proposals.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  AutomationEngine, DbAutomationStore, MemoryAutomationStore,
  OUTBOX_MAX_ATTEMPTS, automationIdempotencyKey, emitDomainEvent,
  runAutomationWorkerOnce,
  type AutomationAction, type AutomationActor, type AutomationRuleInput,
  type DomainEventInput,
} from "@/lib/automation";
import { closeDb, getDb, withTransaction, __setDbForTests } from "@/lib/db";
import { listMigrationFiles, migrateDatabase, MIGRATIONS_DIR } from "@/lib/migrations";
import { getEvent } from "@/lib/events";
import { makeEvent, useTempDb } from "./setup";
import { createPgMemAdapter } from "./pgmem";

const ON = { AGENT_AUTOMATION: "on" };
const human: AutomationActor =
  { tenantId: "tenant-a", actorId: "owner-1", actorKind: "human" };
const stranger: AutomationActor =
  { tenantId: "tenant-b", actorId: "owner-2", actorKind: "human" };
const system: AutomationActor =
  { tenantId: "tenant-a", actorId: "domain", actorKind: "system" };

let clock = Date.parse("2026-12-17T00:00:00.000Z");
const now = () => new Date(clock);
const advance = (ms: number) => { clock += ms; };

const rule = (over: Partial<AutomationRuleInput> = {}): AutomationRuleInput => ({
  id: "chase-pending", tenantId: "tenant-a", name: "Chase pending",
  enabled: true, trigger: "guest.rsvp_confirmed", conditions: [],
  action: { kind: "organizer_task", taskKind: "review-counts", priority: "normal" },
  capabilities: [], priority: 10, maxAttempts: 3, backoffBaseMs: 1_000,
  ...over,
});
const event = (over: Partial<DomainEventInput> = {}): DomainEventInput => ({
  type: "guest.rsvp_confirmed", version: 1, tenantId: "tenant-a",
  occasionId: "occ-1",
  idempotencyKey: automationIdempotencyKey("guest.rsvp_confirmed", "occ-1", "guest-9"),
  occurredAt: "2026-12-17T00:00:00.000Z",
  payload: { guestId: "guest-9", confirmedCount: 42 },
  ...over,
});

function countingPort(delayMs = 0) {
  const calls: { key: string; action: AutomationAction }[] = [];
  return {
    calls,
    port: {
      execute: async (ctx: { idempotencyKey: string }, action: AutomationAction) => {
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        calls.push({ key: ctx.idempotencyKey, action });
        return { ref: `ref-${calls.length}` };
      },
    },
  };
}
const engine = (store = new DbAutomationStore(), port = countingPort().port) =>
  new AutomationEngine({ store, port, env: ON, now });

let productEventId = "";
beforeAll(async () => {
  await useTempDb();
  productEventId = (await makeEvent("Durable Night")).id;
});
afterAll(async () => {
  await __setDbForTests(null);
  await closeDb();
});

describe("migration 045", () => {
  it("is recorded with the file checksum; re-running is a no-op", async () => {
    const db = await getDb();
    const file = listMigrationFiles(MIGRATIONS_DIR)
      .find((f) => f.version === "045")!;
    expect(file.name).toBe("045-automation-outbox.sql");
    expect(fs.existsSync("migrations/045-automation-outbox.sql")).toBe(true);
    const recorded = await db.prepare(
      `SELECT checksum FROM schema_migrations WHERE version = '045'`,
    ).get() as { checksum: string };
    expect(recorded.checksum).toBe(file.checksum);
    const again = await migrateDatabase();
    expect(again.applied).not.toContain("045");
    expect(again.alreadyApplied).toContain("045");
  });

  it("upgrade: a pre-automation database gains the tables, data intact", async () => {
    const db = await getDb();
    await db.exec(`DROP TABLE automation_inbox`);
    await db.exec(`DROP TABLE automation_audit_log`);
    await db.exec(`DROP TABLE automation_runs`);
    await db.exec(`DROP TABLE automation_outbox`);
    await db.exec(`DROP TABLE automation_rules`);
    await db.prepare(
      `DELETE FROM schema_migrations WHERE version IN ('045', '049')`).run();
    const report = await migrateDatabase();
    expect(report.applied).toEqual(["045", "049"]);
    const tables = (await db.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name LIKE 'automation_%' ORDER BY name`).all() as { name: string }[])
      .map((r) => r.name);
    expect(tables).toEqual([
      "automation_audit_log", "automation_inbox", "automation_outbox",
      "automation_rules", "automation_runs",
    ]);
    expect((await getEvent(productEventId))?.name).toBe("Durable Night");
  });
});

describe("flag OFF: emit and worker are no-ops", () => {
  it("emit returns disabled before validation or any DB write", async () => {
    const store = new DbAutomationStore();
    // Even a malformed event from an agent cannot break a flow
    // automation is not running for.
    const bad = event({ payload: { phone: "+20100" } as never });
    await expect(emitDomainEvent(
      { ...system, actorKind: "agent" }, bad,
      { env: { AGENT_AUTOMATION: "off" } },
    )).resolves.toEqual({ emitted: false, reason: "disabled" });
    await expect(emitDomainEvent(system, event(), { env: { AGENT_AUTOMATION: "ON" } }))
      .resolves.toEqual({ emitted: false, reason: "disabled" });
    expect(await store.listOutbox("tenant-a")).toEqual([]);
    expect(await store.listAudit("tenant-a")).toEqual([]);
  });

  it("worker returns disabled without touching store or port", async () => {
    const store = new MemoryAutomationStore();
    const summary = await runAutomationWorkerOnce({
      env: { AGENT_AUTOMATION: "off" }, store,
      port: { execute: async () => { throw new Error("must not run"); } },
    });
    expect(summary).toEqual({
      status: "disabled", recovered: 0, dispatched: 0, executed: 0,
      held: 0, deadLetters: 0,
    });
    expect(await store.listOutbox("tenant-a")).toEqual([]);
  });

  it("idempotency keys are deterministic and refuse empty parts", () => {
    expect(automationIdempotencyKey("guest.checked_in", "occ-1", 7))
      .toBe("guest.checked_in:occ-1:7");
    expect(() => automationIdempotencyKey("x", " ")).toThrow();
  });
});

describe("durable emit -> worker, transactional outbox", () => {
  it("emit rolls back with the business transaction, commits with it", async () => {
    const store = new DbAutomationStore();
    // Rule-gated emit (S5): the watching rule exists first.
    await engine(store).registerRule(human, rule());
    await expect(withTransaction(async () => {
      const out = await emitDomainEvent(system, event(), { env: ON, now });
      expect(out.emitted).toBe(true);
      throw new Error("business change failed");
    })).rejects.toThrow("business change failed");
    expect(await store.listOutbox("tenant-a")).toEqual([]);

    const committed = await withTransaction(() =>
      emitDomainEvent(system, event(), { env: ON, now }));
    expect(committed).toMatchObject({ emitted: true, replayed: false });
    expect(await store.listOutbox("tenant-a")).toHaveLength(1);

    // Replay: same key + same event; conflict: same key, new event.
    const replay = await emitDomainEvent(system, event(), { env: ON, now });
    expect(replay).toMatchObject({ emitted: true, replayed: true });
    await expect(emitDomainEvent(system,
      event({ payload: { guestId: "guest-10" } }), { env: ON, now }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(await store.listOutbox("tenant-a")).toHaveLength(1);
  });

  it("worker dispatches and executes once; audit is ordered, hashes only", async () => {
    const store = new DbAutomationStore();
    const { calls, port } = countingPort();
    const summary = await runAutomationWorkerOnce(
      { env: ON, store, port, now });
    expect(summary).toEqual({
      status: "ran", recovered: 0, dispatched: 1, executed: 1,
      held: 0, deadLetters: 0,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].action.kind).toBe("organizer_task");
    const [run] = await store.listRuns("tenant-a");
    expect(run.status).toBe("succeeded");
    expect((await store.listOutbox("tenant-a"))[0].status).toBe("dispatched");
    const audit = await store.listAudit("tenant-a");
    expect(audit.map((a) => a.action)).toEqual([
      "rule_registered", "event_ingested", "event_replayed",
      "run_created", "event_dispatched", "execution_started",
      "execution_succeeded",
    ]);
    expect(JSON.stringify(audit)).not.toContain("guest-9");
    // A second sweep is a no-op.
    expect(await runAutomationWorkerOnce({ env: ON, store, port, now }))
      .toMatchObject({ dispatched: 0, executed: 0 });
    expect(calls).toHaveLength(1);
  });

  it("sensitive draft waits for durable human approval, never sends", async () => {
    const store = new DbAutomationStore();
    const { calls, port } = countingPort();
    const eng = engine(store, port);
    await eng.registerRule(human, rule({
      id: "draft-chase", capabilities: ["send"],
      action: { kind: "draft_message", templateId: "gentle-reminder", channel: "whatsapp" },
    }));
    await emitDomainEvent(system, event({
      idempotencyKey: "evt-draft-1", payload: { guestId: "guest-11" },
    }), { env: ON, store, now });
    // The plain task rule executes; the sensitive draft is held.
    expect(await runAutomationWorkerOnce({ env: ON, store, port, now }))
      .toMatchObject({ dispatched: 1, executed: 1, held: 1 });
    expect(calls.map((c) => c.action.kind)).toEqual(["organizer_task"]);
    const held = (await store.listRuns("tenant-a"))
      .find((r) => r.ruleId === "draft-chase")!;
    expect(held.status).toBe("pending_approval");
    await eng.decideRun(human, held.id, true, held.bindingHash);
    await runAutomationWorkerOnce({ env: ON, store, port, now });
    expect(calls.map((c) => c.action.kind))
      .toEqual(["organizer_task", "draft_message"]);
    expect((await store.getRun("tenant-a", held.id))?.status).toBe("succeeded");
  });
});

describe("tenant isolation and identity guards (DB store)", () => {
  it("cross-tenant reads are not-found; rewrites and audit injection refused", async () => {
    const store = new DbAutomationStore();
    const [record] = await store.listOutbox("tenant-a");
    const [run] = await store.listRuns("tenant-a");
    expect(await store.getOutbox("tenant-b", record.id)).toBeUndefined();
    expect(await store.getRun("tenant-b", run.id)).toBeUndefined();
    expect(await store.listRules("tenant-b")).toEqual([]);
    expect(await store.listAudit("tenant-b")).toEqual([]);
    expect(await engine(store).listDeadLetters(stranger))
      .toEqual({ outbox: [], runs: [] });
    await expect(store.putOutbox({ ...record, tenantId: "tenant-b" }))
      .rejects.toMatchObject({ code: "EVENT_INVALID" });
    await expect(store.putRun({ ...run, bindingHash: "tampered" }))
      .rejects.toMatchObject({ code: "RUN_STATE" });
    await expect(store.appendAudit({
      id: "audit-inject-1", tenantId: "tenant-b", subjectKind: "outbox",
      subjectId: record.id, action: "event_dispatched",
      actorId: "owner-2", actorKind: "human", detail: "x",
      createdAt: now().toISOString(),
    })).rejects.toMatchObject({ code: "TENANT_MISMATCH" });
    // CAS with the wrong expected status changes nothing.
    expect(await store.transitionOutbox(
      { ...record, status: "pending" }, ["pending"])).toBe(false);
    expect((await store.getOutbox("tenant-a", record.id))?.status)
      .toBe("dispatched");
  });
});

describe("concurrent workers, poison records, recovery, batch bound", () => {
  it("two overlapping sweeps claim once: one dispatch, one execution", async () => {
    const store = new DbAutomationStore();
    const { calls, port } = countingPort(25);
    await emitDomainEvent(system, event({
      idempotencyKey: "evt-race-1", payload: { guestId: "guest-12" },
    }), { env: ON, store, now });
    const [a, b] = await Promise.all([
      runAutomationWorkerOnce({ env: ON, store, port, now }),
      runAutomationWorkerOnce({ env: ON, store, port, now }),
    ]);
    expect(a.dispatched + b.dispatched).toBe(1);
    // Two enabled rules match (task + draft); the draft is held,
    // the task executes exactly once across both workers.
    expect(calls).toHaveLength(1);
    const runs = await store.listRuns("tenant-a");
    // Three prior successes + this race task; draft held.
    expect(runs.filter((r) => r.status === "succeeded")).toHaveLength(4);
    expect(new Set(runs.map((r) => r.idempotencyKey)).size).toBe(runs.length);
  });

  it("a poison record backs off and dead-letters; the queue keeps moving", async () => {
    class PoisonStore extends DbAutomationStore {
      override async listRules(tenantId: string) {
        if (tenantId === "tenant-poison") throw new Error("boom");
        return super.listRules(tenantId);
      }
    }
    const store = new PoisonStore();
    const { port } = countingPort();
    const eng = engine(store, port);
    await eng.ingest(
      { tenantId: "tenant-poison", actorId: "domain", actorKind: "system" },
      event({ tenantId: "tenant-poison", idempotencyKey: "evt-poison-1" }));
    await eng.ingest(system, event({
      idempotencyKey: "evt-good-1", payload: { guestId: "guest-13" },
    }));
    const first = await eng.processDue();
    expect(first.dispatched).toBe(1); // the good record, same sweep
    let [poison] = await store.listOutbox("tenant-poison");
    expect(poison).toMatchObject({ status: "pending", attempts: 1 });
    expect(Date.parse(poison.nextAttemptAt) - clock).toBe(30_000);
    for (let i = 1; i < OUTBOX_MAX_ATTEMPTS; i += 1) {
      advance(3_600_000);
      await eng.processDue();
    }
    [poison] = await store.listOutbox("tenant-poison");
    expect(poison).toMatchObject({
      status: "dead_letter", attempts: OUTBOX_MAX_ATTEMPTS,
    });
    const dead = await eng.listDeadLetters(
      { tenantId: "tenant-poison", actorId: "o", actorKind: "human" });
    expect(dead.outbox.map((r) => r.id)).toEqual([poison.id]);
    expect(dead.runs).toEqual([]);
    const audit = await store.listAudit("tenant-poison");
    expect(audit.map((a) => a.action)).toContain("event_dispatch_failed");
    expect(audit.map((a) => a.action)).toContain("event_dead_letter");
  });

  it("stale dispatching claim recovers and dispatches exactly once", async () => {
    const store = new DbAutomationStore();
    const { calls, port } = countingPort();
    const eng = engine(store, port);
    const { record } = await eng.ingest(system, event({
      idempotencyKey: "evt-stale-1", payload: { guestId: "guest-14" },
    }));
    // Simulate a worker that claimed then died.
    expect(await store.transitionOutbox({
      ...record, status: "dispatching", attempts: 1,
      updatedAt: now().toISOString(),
    }, ["pending"])).toBe(true);
    expect(await eng.recoverStale(60_000)).toBe(0); // lease not passed
    advance(61_000);
    const summary = await runAutomationWorkerOnce(
      { env: ON, store, port, now, leaseMs: 60_000 });
    expect(summary.recovered).toBe(1);
    expect(summary.dispatched).toBe(1);
    expect(calls).toHaveLength(1); // organizer task; draft held
    const audit = await store.listAudit("tenant-a", record.id);
    expect(audit.map((a) => a.action)).toContain("event_recovered");
  });

  it("batch limit bounds one sweep", async () => {
    const store = new DbAutomationStore();
    const { port } = countingPort();
    const eng = engine(store, port);
    for (const n of [21, 22, 23]) {
      await eng.ingest(system, event({
        idempotencyKey: `evt-batch-${n}`,
        payload: { guestId: `guest-${n}` },
      }));
    }
    expect((await eng.processDue(2)).dispatched).toBe(2);
    expect((await eng.processDue(2)).dispatched).toBe(1);
  });
});

describe("durable store on Postgres dialect (pg-mem)", () => {
  beforeAll(async () => {
    await closeDb();
    await __setDbForTests(await createPgMemAdapter());
  });

  it("migration 045 + emit/worker/replay/approval hold", async () => {
    const store = new DbAutomationStore();
    const { calls, port } = countingPort();
    const eng = engine(store, port);
    await eng.registerRule(human, rule({
      capabilities: ["send"],
      action: { kind: "draft_message", templateId: "gentle-reminder", channel: "email" },
    }));
    const emitted = await emitDomainEvent(system, event(),
      { env: ON, store, now });
    expect(emitted).toMatchObject({ emitted: true, replayed: false });
    const replay = await emitDomainEvent(system, event(),
      { env: ON, store, now });
    expect(replay).toMatchObject({ emitted: true, replayed: true });
    expect(await store.getOutbox("tenant-b",
      (emitted as { record: { id: string } }).record.id)).toBeUndefined();
    expect(await runAutomationWorkerOnce({ env: ON, store, port, now }))
      .toMatchObject({ dispatched: 1, executed: 0, held: 1 });
    const [held] = await store.listRuns("tenant-a");
    await eng.decideRun(human, held.id, true, held.bindingHash);
    expect(await runAutomationWorkerOnce({ env: ON, store, port, now }))
      .toMatchObject({ executed: 1, deadLetters: 0 });
    expect(calls.map((c) => c.action.kind)).toEqual(["draft_message"]);
    expect((await store.listAudit("tenant-a")).map((a) => a.action))
      .toEqual([
        "rule_registered", "event_ingested", "event_replayed",
        "run_created", "approval_requested", "event_dispatched",
        "approval_approved", "execution_started", "execution_succeeded",
      ]);
  });
});
